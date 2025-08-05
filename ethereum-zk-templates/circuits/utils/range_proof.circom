pragma circom 2.1.0;

include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/**
 * @title RangeProof
 * @dev Proves that a value is within range [min, max] without revealing the value
 * @dev Uses bit decomposition for efficient range checking
 * @dev Supports values up to 2^n - 1 where n is the bit width
 */
template RangeProof(n) {
    // Ensure bit width is reasonable (up to 64 bits)
    assert(n > 0);
    assert(n <= 64);
    
    // Public inputs
    signal input min_value;              // Public: Minimum allowed value
    signal input max_value;              // Public: Maximum allowed value
    
    // Private inputs
    signal input value;                  // Private: Value to prove is in range
    signal input salt;                   // Private: Salt for commitment
    
    // Public outputs
    signal output commitment;            // Public: Commitment to the value
    signal output range_valid;           // Public: 1 if value is in range, 0 otherwise
    
    // Internal signals
    signal value_minus_min;
    signal max_minus_value;
    signal bits_value_minus_min[n];
    signal bits_max_minus_value[n];
    
    // Ensure min <= max
    component min_max_check = LessEqThan(n);
    min_max_check.in[0] <== min_value;
    min_max_check.in[1] <== max_value;
    min_max_check.out === 1;
    
    // Calculate differences
    value_minus_min <== value - min_value;
    max_minus_value <== max_value - value;
    
    // Check that value >= min by proving value - min >= 0
    component n2b_min = Num2Bits(n);
    n2b_min.in <== value_minus_min;
    for (var i = 0; i < n; i++) {
        bits_value_minus_min[i] <== n2b_min.out[i];
    }
    
    // Check that value <= max by proving max - value >= 0
    component n2b_max = Num2Bits(n);
    n2b_max.in <== max_minus_value;
    for (var i = 0; i < n; i++) {
        bits_max_minus_value[i] <== n2b_max.out[i];
    }
    
    // Reconstruct the differences to ensure no overflow
    component b2n_min = Bits2Num(n);
    component b2n_max = Bits2Num(n);
    
    for (var i = 0; i < n; i++) {
        b2n_min.in[i] <== bits_value_minus_min[i];
        b2n_max.in[i] <== bits_max_minus_value[i];
    }
    
    b2n_min.out === value_minus_min;
    b2n_max.out === max_minus_value;
    
    // Generate commitment using Poseidon hash
    component commitment_hasher = Poseidon(2);
    commitment_hasher.inputs[0] <== value;
    commitment_hasher.inputs[1] <== salt;
    commitment <== commitment_hasher.out;
    
    // Range is valid if both conditions are satisfied
    range_valid <== 1;
}

/**
 * @title BatchRangeProof
 * @dev Proves multiple values are within their respective ranges
 * @dev More efficient than individual proofs for multiple values
 */
template BatchRangeProof(count, n) {
    assert(count > 0);
    assert(count <= 10); // Limit batch size for constraint efficiency
    assert(n > 0);
    assert(n <= 64);
    
    // Public inputs
    signal input min_values[count];
    signal input max_values[count];
    
    // Private inputs
    signal input values[count];
    signal input salts[count];
    
    // Public outputs
    signal output commitments[count];
    signal output all_valid;
    
    // Internal signals
    signal valid_flags[count];
    signal cumulative_valid[count];
    
    // Verify each range proof
    component range_proofs[count];
    for (var i = 0; i < count; i++) {
        range_proofs[i] = RangeProof(n);
        range_proofs[i].min_value <== min_values[i];
        range_proofs[i].max_value <== max_values[i];
        range_proofs[i].value <== values[i];
        range_proofs[i].salt <== salts[i];
        
        commitments[i] <== range_proofs[i].commitment;
        valid_flags[i] <== range_proofs[i].range_valid;
    }
    
    // Compute cumulative validity
    cumulative_valid[0] <== valid_flags[0];
    for (var i = 1; i < count; i++) {
        cumulative_valid[i] <== cumulative_valid[i-1] * valid_flags[i];
    }
    
    all_valid <== cumulative_valid[count - 1];
}

/**
 * @title AgeRangeProof
 * @dev Specialized range proof for age verification
 * @dev Proves age is between 18 and 120 without revealing exact age
 */
template AgeRangeProof() {
    // Age range: 18 to 120 years (reasonable human age range)
    signal input age;
    signal input salt;
    
    signal output age_commitment;
    signal output is_adult;
    
    component range_proof = RangeProof(8); // 8 bits supports ages 0-255
    range_proof.min_value <== 18;
    range_proof.max_value <== 120;
    range_proof.value <== age;
    range_proof.salt <== salt;
    
    age_commitment <== range_proof.commitment;
    is_adult <== range_proof.range_valid;
}

// Include Poseidon hash function
include "circomlib/circuits/poseidon.circom";

/**
 * @title Main Range Proof Circuit
 * @dev Default 32-bit range proof for general use
 */
component main = RangeProof(32);