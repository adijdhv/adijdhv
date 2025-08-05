pragma circom 2.1.0;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/mux1.circom";

/**
 * @title MerkleProof
 * @dev Optimized Merkle tree membership proof circuit
 * @dev Supports trees up to depth 32 with Poseidon hash function
 * @dev Uses binary selector to choose between left and right child
 */
template MerkleProof(depth) {
    // Ensure depth is within reasonable bounds
    assert(depth > 0);
    assert(depth <= 32);
    
    // Public inputs
    signal input merkle_root;           // Public: Merkle tree root
    signal input nullifier_hash;        // Public: Nullifier to prevent double spending
    
    // Private inputs
    signal input leaf;                  // Private: Leaf value (secret)
    signal input path_elements[depth];  // Private: Sibling elements in merkle path
    signal input path_indices[depth];   // Private: Path indices (0 = left, 1 = right)
    signal input nullifier;             // Private: Nullifier secret
    
    // Output signals
    signal output valid;                // Output: 1 if proof is valid, 0 otherwise
    
    // Internal signals
    signal computed_hash[depth + 1];
    signal left_hash[depth];
    signal right_hash[depth];
    
    // Hash nullifier to create nullifier_hash
    component nullifier_hasher = Poseidon(1);
    nullifier_hasher.inputs[0] <== nullifier;
    nullifier_hasher.out === nullifier_hash;
    
    // Initialize with leaf
    computed_hash[0] <== leaf;
    
    // Verify merkle path
    for (var i = 0; i < depth; i++) {
        // Ensure path_indices[i] is binary (0 or 1)
        path_indices[i] * (1 - path_indices[i]) === 0;
        
        // Use multiplexer to select left and right inputs
        component mux_left = Mux1();
        component mux_right = Mux1();
        
        mux_left.c[0] <== computed_hash[i];
        mux_left.c[1] <== path_elements[i];
        mux_left.s <== path_indices[i];
        left_hash[i] <== mux_left.out;
        
        mux_right.c[0] <== path_elements[i];
        mux_right.c[1] <== computed_hash[i];
        mux_right.s <== path_indices[i];
        right_hash[i] <== mux_right.out;
        
        // Hash the pair
        component hasher = Poseidon(2);
        hasher.inputs[0] <== left_hash[i];
        hasher.inputs[1] <== right_hash[i];
        computed_hash[i + 1] <== hasher.out;
    }
    
    // Check if computed root matches the expected root
    component root_checker = IsEqual();
    root_checker.in[0] <== computed_hash[depth];
    root_checker.in[1] <== merkle_root;
    valid <== root_checker.out;
}

/**
 * @title IsEqual
 * @dev Helper template to check if two values are equal
 */
template IsEqual() {
    signal input in[2];
    signal output out;
    
    component eq = IsZero();
    eq.in <== in[0] - in[1];
    out <== eq.out;
}

/**
 * @title IsZero
 * @dev Helper template to check if input is zero
 */
template IsZero() {
    signal input in;
    signal output out;
    
    signal inv;
    
    inv <-- in != 0 ? 1 / in : 0;
    
    out <== -in * inv + 1;
    in * out === 0;
}

/**
 * @title MerkleProofWithNullifier
 * @dev Merkle proof with nullifier to prevent double spending
 * @dev Commonly used depth of 20 for most applications
 */
component main = MerkleProof(20);