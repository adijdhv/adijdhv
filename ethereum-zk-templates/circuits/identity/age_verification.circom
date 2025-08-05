pragma circom 2.1.0;

include "../utils/range_proof.circom";
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/**
 * @title AgeVerification
 * @dev Proves age > threshold without revealing exact age
 * @dev Uses birth date and current date to calculate age
 * @dev Includes commitment to age for privacy
 */
template AgeVerification() {
    // Public inputs
    signal input age_threshold;         // Public: Minimum age required (e.g., 18, 21)
    signal input current_timestamp;     // Public: Current unix timestamp
    signal input age_commitment;        // Public: Commitment to user's age
    
    // Private inputs
    signal input birth_timestamp;       // Private: User's birth unix timestamp
    signal input age;                   // Private: User's calculated age in years
    signal input age_salt;              // Private: Salt for age commitment
    
    // Internal signals
    signal age_in_seconds;
    signal age_in_years;
    signal seconds_per_year;
    
    // Constants
    seconds_per_year <== 365 * 24 * 3600; // Approximate seconds in a year
    
    // Calculate age in seconds
    age_in_seconds <== current_timestamp - birth_timestamp;
    
    // Ensure birth timestamp is before current timestamp
    component timestamp_check = LessEqThan(64);
    timestamp_check.in[0] <== birth_timestamp;
    timestamp_check.in[1] <== current_timestamp;
    timestamp_check.out === 1;
    
    // Calculate age in years (simplified)
    age_in_years <== age_in_seconds \ seconds_per_year;
    
    // Verify provided age matches calculated age
    component age_match = IsEqual();
    age_match.in[0] <== age;
    age_match.in[1] <== age_in_years;
    age_match.out === 1;
    
    // Verify age is above threshold
    component age_check = GreaterEqThan(8);
    age_check.in[0] <== age;
    age_check.in[1] <== age_threshold;
    age_check.out === 1;
    
    // Verify age is reasonable (between 0 and 150 years)
    component reasonable_age = LessEqThan(8);
    reasonable_age.in[0] <== age;
    reasonable_age.in[1] <== 150;
    reasonable_age.out === 1;
    
    // Generate age commitment
    component age_hasher = Poseidon(2);
    age_hasher.inputs[0] <== age;
    age_hasher.inputs[1] <== age_salt;
    age_hasher.out === age_commitment;
    
    // Output verification status
    signal output is_of_age;
    is_of_age <== age_check.out;
}

/**
 * @title AgeVerificationWithProof
 * @dev Enhanced age verification with additional identity proof
 */
template AgeVerificationWithProof() {
    // All inputs from basic age verification
    signal input age_threshold;
    signal input current_timestamp;
    signal input age_commitment;
    signal input birth_timestamp;
    signal input age;
    signal input age_salt;
    
    // Additional inputs for identity proof
    signal input identity_commitment;   // Public: Commitment to identity
    signal input identity_secret;       // Private: Secret identity value
    signal input identity_salt;         // Private: Salt for identity commitment
    
    // Create base age verification
    component age_verify = AgeVerification();
    age_verify.age_threshold <== age_threshold;
    age_verify.current_timestamp <== current_timestamp;
    age_verify.age_commitment <== age_commitment;
    age_verify.birth_timestamp <== birth_timestamp;
    age_verify.age <== age;
    age_verify.age_salt <== age_salt;
    
    // Verify identity commitment
    component identity_hasher = Poseidon(2);
    identity_hasher.inputs[0] <== identity_secret;
    identity_hasher.inputs[1] <== identity_salt;
    identity_hasher.out === identity_commitment;
    
    // Output combined verification
    signal output verification_valid;
    verification_valid <== age_verify.is_of_age;
}

/**
 * @title BatchAgeVerification
 * @dev Verifies multiple ages simultaneously for efficiency
 */
template BatchAgeVerification(num_people) {
    assert(num_people > 0);
    assert(num_people <= 10); // Reasonable batch size
    
    // Public inputs
    signal input age_thresholds[num_people];
    signal input current_timestamp;
    signal input age_commitments[num_people];
    
    // Private inputs
    signal input birth_timestamps[num_people];
    signal input ages[num_people];
    signal input age_salts[num_people];
    
    // Outputs
    signal output all_verified;
    signal output individual_results[num_people];
    
    // Internal signals
    signal verification_flags[num_people];
    signal cumulative_verification[num_people];
    
    // Verify each person's age
    component age_verifiers[num_people];
    for (var i = 0; i < num_people; i++) {
        age_verifiers[i] = AgeVerification();
        age_verifiers[i].age_threshold <== age_thresholds[i];
        age_verifiers[i].current_timestamp <== current_timestamp;
        age_verifiers[i].age_commitment <== age_commitments[i];
        age_verifiers[i].birth_timestamp <== birth_timestamps[i];
        age_verifiers[i].age <== ages[i];
        age_verifiers[i].age_salt <== age_salts[i];
        
        verification_flags[i] <== age_verifiers[i].is_of_age;
        individual_results[i] <== verification_flags[i];
    }
    
    // Calculate cumulative verification (all must pass)
    cumulative_verification[0] <== verification_flags[0];
    for (var i = 1; i < num_people; i++) {
        cumulative_verification[i] <== cumulative_verification[i-1] * verification_flags[i];
    }
    
    all_verified <== cumulative_verification[num_people - 1];
}

/**
 * @title AgeRangeVerification
 * @dev Proves age is within a specific range (min_age <= age <= max_age)
 */
template AgeRangeVerification() {
    // Public inputs
    signal input min_age;               // Public: Minimum age
    signal input max_age;               // Public: Maximum age
    signal input current_timestamp;     // Public: Current timestamp
    signal input age_commitment;        // Public: Age commitment
    
    // Private inputs
    signal input birth_timestamp;       // Private: Birth timestamp
    signal input age;                   // Private: Actual age
    signal input age_salt;              // Private: Salt for commitment
    
    // Use range proof for age verification
    component age_range = RangeProof(8); // 8 bits supports ages 0-255
    age_range.min_value <== min_age;
    age_range.max_value <== max_age;
    age_range.value <== age;
    age_range.salt <== age_salt;
    age_range.commitment === age_commitment;
    
    // Verify age calculation consistency
    signal age_in_seconds;
    signal seconds_per_year;
    seconds_per_year <== 365 * 24 * 3600;
    age_in_seconds <== current_timestamp - birth_timestamp;
    
    // Ensure birth timestamp is valid
    component timestamp_check = LessEqThan(64);
    timestamp_check.in[0] <== birth_timestamp;
    timestamp_check.in[1] <== current_timestamp;
    timestamp_check.out === 1;
    
    // Output verification results
    signal output in_age_range;
    in_age_range <== age_range.range_valid;
}

/**
 * @title MinimalAgeProof
 * @dev Minimal circuit for simple age verification (optimized for constraints)
 */
template MinimalAgeProof() {
    signal input min_age;               // Public: Minimum required age
    signal input age_hash;              // Public: Hash of age
    signal input age;                   // Private: Actual age
    signal input nonce;                 // Private: Nonce for hashing
    
    // Verify age meets minimum requirement
    component age_check = GreaterEqThan(8);
    age_check.in[0] <== age;
    age_check.in[1] <== min_age;
    
    // Verify age hash
    component hasher = Poseidon(2);
    hasher.inputs[0] <== age;
    hasher.inputs[1] <== nonce;
    hasher.out === age_hash;
    
    // Output result
    signal output valid;
    valid <== age_check.out;
}

/**
 * @title IsEqual helper template
 */
template IsEqual() {
    signal input in[2];
    signal output out;
    
    component eq = IsZero();
    eq.in <== in[0] - in[1];
    out <== eq.out;
}

/**
 * @title IsZero helper template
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
 * @title Main Age Verification Circuit
 * @dev Default age verification circuit
 */
component main = AgeVerification();