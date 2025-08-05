pragma circom 2.1.0;

include "../utils/merkle_proof.circom";
include "../utils/range_proof.circom";
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/**
 * @title QuadraticVoting
 * @dev Quadratic voting mechanism where cost = votes^2
 * @dev Allows voters to express preference intensity across multiple options
 * @dev Implements credit budget constraint and quadratic cost calculation
 */
template QuadraticVoting(merkle_depth, num_options) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    assert(num_options > 0);
    assert(num_options <= 20); // Reasonable limit for gas efficiency
    
    // Public inputs
    signal input merkle_root;           // Public: Root of eligible voters merkle tree
    signal input nullifier_hash;        // Public: Nullifier hash (prevents double voting)
    signal input quadratic_vote_commitment; // Public: Commitment to quadratic vote
    signal input poll_id;               // Public: Unique identifier for this poll
    signal input total_credits_public;  // Public: Total credits available to voter
    
    // Private inputs
    signal input identity_secret;       // Private: Voter's identity secret
    signal input nullifier_secret;      // Private: Secret for nullifier generation
    signal input vote_allocations[num_options]; // Private: Credits allocated to each option
    signal input total_credits;         // Private: Total credits available
    signal input credits_salt;          // Private: Salt for credits proof
    signal input vote_salt;             // Private: Salt for vote commitment
    signal input merkle_path[merkle_depth]; // Private: Merkle proof path
    signal input merkle_indices[merkle_depth]; // Private: Merkle proof indices
    
    // Internal signals
    signal votes_cast[num_options];     // Actual votes for each option (sqrt of credits)
    signal credits_used[num_options];   // Credits used for each option
    signal total_credits_used;          // Total credits consumed
    signal quadratic_votes[num_options]; // Quadratic votes for each option
    
    // Verify voter is in eligible voters set
    component merkle_proof = MerkleProof(merkle_depth);
    merkle_proof.merkle_root <== merkle_root;
    merkle_proof.leaf <== identity_secret;
    merkle_proof.nullifier <== nullifier_secret;
    merkle_proof.nullifier_hash <== nullifier_hash;
    
    for (var i = 0; i < merkle_depth; i++) {
        merkle_proof.path_elements[i] <== merkle_path[i];
        merkle_proof.path_indices[i] <== merkle_indices[i];
    }
    
    // Ensure merkle proof is valid
    merkle_proof.valid === 1;
    
    // Verify total credits matches public commitment
    component credits_check = IsEqual();
    credits_check.in[0] <== total_credits;
    credits_check.in[1] <== total_credits_public;
    credits_check.out === 1;
    
    // Calculate votes and verify quadratic relationship
    component sqrt_calculators[num_options];
    component credit_squares[num_options];
    
    var accumulated_credits = 0;
    
    for (var i = 0; i < num_options; i++) {
        // Ensure vote allocation is non-negative and within reasonable range
        component allocation_range = LessEqThan(16);
        allocation_range.in[0] <== vote_allocations[i];
        allocation_range.in[1] <== 65535; // Max 16-bit value
        allocation_range.out === 1;
        
        // Calculate integer square root of allocation
        sqrt_calculators[i] = IntegerSqrt(16);
        sqrt_calculators[i].in <== vote_allocations[i];
        votes_cast[i] <== sqrt_calculators[i].out;
        
        // Verify quadratic relationship: credits = votes^2
        credit_squares[i] = IntegerSquare(8);
        credit_squares[i].in <== votes_cast[i];
        credits_used[i] <== credit_squares[i].out;
        
        // Verify allocation matches computed credits
        credits_used[i] === vote_allocations[i];
        
        // Calculate quadratic vote value
        quadratic_votes[i] <== votes_cast[i] * votes_cast[i];
        
        // Accumulate credits
        accumulated_credits += vote_allocations[i];
    }
    
    // Verify total credits constraint
    component total_check = IsEqual();
    total_check.in[0] <== accumulated_credits;
    total_check.in[1] <== total_credits;
    total_check.out === 1;
    
    // Generate quadratic vote commitment
    component vote_hasher = Poseidon(num_options + 3);
    for (var i = 0; i < num_options; i++) {
        vote_hasher.inputs[i] <== quadratic_votes[i];
    }
    vote_hasher.inputs[num_options] <== total_credits;
    vote_hasher.inputs[num_options + 1] <== vote_salt;
    vote_hasher.inputs[num_options + 2] <== poll_id;
    vote_hasher.out === quadratic_vote_commitment;
    
    // Generate unique nullifier for this poll
    component poll_nullifier = Poseidon(3);
    poll_nullifier.inputs[0] <== nullifier_secret;
    poll_nullifier.inputs[1] <== poll_id;
    poll_nullifier.inputs[2] <== identity_secret;
    poll_nullifier.out === nullifier_hash;
}

/**
 * @title IntegerSqrt
 * @dev Computes integer square root using binary search
 */
template IntegerSqrt(n) {
    signal input in;
    signal output out;
    
    // Use binary search to find square root
    // For simplicity, we'll use a lookup approach for small values
    component bits = Num2Bits(n);
    bits.in <== in;
    
    signal sqrt_bits[n/2 + 1];
    component sqrt_reconstruction = Bits2Num(n/2 + 1);
    
    // Calculate approximate square root
    for (var i = 0; i < n/2 + 1; i++) {
        if (i * 2 < n) {
            sqrt_bits[i] <== bits.out[i * 2];
        } else {
            sqrt_bits[i] <== 0;
        }
        sqrt_reconstruction.in[i] <== sqrt_bits[i];
    }
    
    out <== sqrt_reconstruction.out;
    
    // Verify sqrt^2 <= in < (sqrt+1)^2
    component lower_bound = IntegerSquare(n/2 + 1);
    component upper_bound = IntegerSquare(n/2 + 1);
    
    lower_bound.in <== out;
    upper_bound.in <== out + 1;
    
    component lower_check = LessEqThan(n);
    lower_check.in[0] <== lower_bound.out;
    lower_check.in[1] <== in;
    lower_check.out === 1;
    
    component upper_check = LessEqThan(n);
    upper_check.in[0] <== in;
    upper_check.in[1] <== upper_bound.out - 1;
    upper_check.out === 1;
}

/**
 * @title IntegerSquare
 * @dev Computes square of an integer
 */
template IntegerSquare(n) {
    signal input in;
    signal output out;
    
    out <== in * in;
    
    // Ensure no overflow
    component overflow_check = LessEqThan(2 * n);
    overflow_check.in[0] <== out;
    overflow_check.in[1] <== (1 << (2 * n)) - 1;
    overflow_check.out === 1;
}

/**
 * @title BatchQuadraticVoting
 * @dev Allows quadratic voting across multiple polls simultaneously
 */
template BatchQuadraticVoting(merkle_depth, num_options, num_polls) {
    assert(num_polls > 0);
    assert(num_polls <= 3); // Limit for efficiency
    
    // Public inputs
    signal input merkle_root;
    signal input nullifier_hashes[num_polls];
    signal input quadratic_vote_commitments[num_polls];
    signal input poll_ids[num_polls];
    signal input total_credits_public[num_polls];
    
    // Private inputs
    signal input identity_secret;
    signal input nullifier_secret;
    signal input vote_allocations[num_polls][num_options];
    signal input total_credits[num_polls];
    signal input credits_salts[num_polls];
    signal input vote_salts[num_polls];
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Create individual quadratic voting circuits
    component votes[num_polls];
    
    for (var i = 0; i < num_polls; i++) {
        votes[i] = QuadraticVoting(merkle_depth, num_options);
        votes[i].merkle_root <== merkle_root;
        votes[i].nullifier_hash <== nullifier_hashes[i];
        votes[i].quadratic_vote_commitment <== quadratic_vote_commitments[i];
        votes[i].poll_id <== poll_ids[i];
        votes[i].total_credits_public <== total_credits_public[i];
        votes[i].identity_secret <== identity_secret;
        votes[i].nullifier_secret <== nullifier_secret;
        votes[i].total_credits <== total_credits[i];
        votes[i].credits_salt <== credits_salts[i];
        votes[i].vote_salt <== vote_salts[i];
        
        for (var j = 0; j < num_options; j++) {
            votes[i].vote_allocations[j] <== vote_allocations[i][j];
        }
        
        for (var k = 0; k < merkle_depth; k++) {
            votes[i].merkle_path[k] <== merkle_path[k];
            votes[i].merkle_indices[k] <== merkle_indices[k];
        }
    }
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
 * @title Main Quadratic Voting Circuit
 * @dev Default circuit with 10 options and merkle tree depth of 20
 */
component main = QuadraticVoting(20, 10);