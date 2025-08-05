pragma circom 2.1.0;

include "../utils/merkle_proof.circom";
include "../utils/range_proof.circom";
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/**
 * @title WeightedVoting
 * @dev Weighted voting circuit based on token balance
 * @dev Vote weight is proportional to token holdings
 * @dev Includes balance proof and minimum balance requirements
 */
template WeightedVoting(merkle_depth) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    
    // Public inputs
    signal input merkle_root;           // Public: Root of eligible voters merkle tree
    signal input nullifier_hash;        // Public: Nullifier hash (prevents double voting)
    signal input weighted_vote_commitment; // Public: Commitment to weighted vote
    signal input poll_id;               // Public: Unique identifier for this poll
    signal input min_balance_required;  // Public: Minimum token balance to vote
    signal input balance_commitment;    // Public: Commitment to voter's balance
    
    // Private inputs
    signal input identity_secret;       // Private: Voter's identity secret
    signal input nullifier_secret;      // Private: Secret for nullifier generation
    signal input vote_choice;           // Private: Vote choice (0, 1, 2, etc.)
    signal input token_balance;         // Private: Voter's token balance
    signal input balance_salt;          // Private: Salt for balance commitment
    signal input vote_salt;             // Private: Salt for vote commitment
    signal input merkle_path[merkle_depth]; // Private: Merkle proof path
    signal input merkle_indices[merkle_depth]; // Private: Merkle proof indices
    
    // Internal signals
    signal vote_weight;
    signal weighted_vote;
    
    // Maximum values for range checking
    var MAX_VOTE_OPTIONS = 10;
    var MAX_BALANCE_BITS = 64; // Supports up to 2^64 - 1 tokens
    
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
    
    // Validate vote choice is within allowed range
    component vote_range_check = LessEqThan(8);
    vote_range_check.in[0] <== vote_choice;
    vote_range_check.in[1] <== MAX_VOTE_OPTIONS - 1;
    vote_range_check.out === 1;
    
    // Ensure vote choice is non-negative
    component vote_positive_check = Num2Bits(8);
    vote_positive_check.in <== vote_choice;
    
    // Verify minimum balance requirement
    component balance_check = GreaterEqThan(MAX_BALANCE_BITS);
    balance_check.in[0] <== token_balance;
    balance_check.in[1] <== min_balance_required;
    balance_check.out === 1;
    
    // Prove token balance using range proof
    component balance_range = RangeProof(MAX_BALANCE_BITS);
    balance_range.min_value <== 0;
    balance_range.max_value <== (1 << MAX_BALANCE_BITS) - 1; // 2^64 - 1
    balance_range.value <== token_balance;
    balance_range.salt <== balance_salt;
    balance_range.commitment === balance_commitment;
    balance_range.range_valid === 1;
    
    // Calculate vote weight (simplified: weight = balance)
    // In practice, this could be more sophisticated (sqrt, log, etc.)
    vote_weight <== token_balance;
    
    // Calculate weighted vote
    weighted_vote <== vote_choice * vote_weight;
    
    // Generate weighted vote commitment
    component vote_hasher = Poseidon(4);
    vote_hasher.inputs[0] <== vote_choice;
    vote_hasher.inputs[1] <== vote_weight;
    vote_hasher.inputs[2] <== vote_salt;
    vote_hasher.inputs[3] <== poll_id;
    vote_hasher.out === weighted_vote_commitment;
    
    // Generate unique nullifier for this poll
    component poll_nullifier = Poseidon(3);
    poll_nullifier.inputs[0] <== nullifier_secret;
    poll_nullifier.inputs[1] <== poll_id;
    poll_nullifier.inputs[2] <== identity_secret;
    poll_nullifier.out === nullifier_hash;
}

/**
 * @title WeightedVotingWithCap
 * @dev Weighted voting with maximum vote weight cap to prevent whale domination
 */
template WeightedVotingWithCap(merkle_depth) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    
    // Additional public input
    signal input max_vote_weight;       // Public: Maximum allowed vote weight
    
    // All other inputs same as WeightedVoting
    signal input merkle_root;
    signal input nullifier_hash;
    signal input weighted_vote_commitment;
    signal input poll_id;
    signal input min_balance_required;
    signal input balance_commitment;
    signal input identity_secret;
    signal input nullifier_secret;
    signal input vote_choice;
    signal input token_balance;
    signal input balance_salt;
    signal input vote_salt;
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Internal signals
    signal capped_weight;
    signal is_over_cap;
    
    // Create base weighted voting circuit
    component base_vote = WeightedVoting(merkle_depth);
    
    // Connect all inputs
    base_vote.merkle_root <== merkle_root;
    base_vote.nullifier_hash <== nullifier_hash;
    base_vote.poll_id <== poll_id;
    base_vote.min_balance_required <== min_balance_required;
    base_vote.balance_commitment <== balance_commitment;
    base_vote.identity_secret <== identity_secret;
    base_vote.nullifier_secret <== nullifier_secret;
    base_vote.vote_choice <== vote_choice;
    base_vote.token_balance <== token_balance;
    base_vote.balance_salt <== balance_salt;
    base_vote.vote_salt <== vote_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        base_vote.merkle_path[i] <== merkle_path[i];
        base_vote.merkle_indices[i] <== merkle_indices[i];
    }
    
    // Check if balance exceeds maximum weight
    component weight_check = GreaterThan(64);
    weight_check.in[0] <== token_balance;
    weight_check.in[1] <== max_vote_weight;
    is_over_cap <== weight_check.out;
    
    // Apply cap: if balance > max_weight, use max_weight, else use balance
    component weight_mux = Mux1();
    weight_mux.c[0] <== token_balance;
    weight_mux.c[1] <== max_vote_weight;
    weight_mux.s <== is_over_cap;
    capped_weight <== weight_mux.out;
    
    // Generate capped weighted vote commitment
    component capped_vote_hasher = Poseidon(4);
    capped_vote_hasher.inputs[0] <== vote_choice;
    capped_vote_hasher.inputs[1] <== capped_weight;
    capped_vote_hasher.inputs[2] <== vote_salt;
    capped_vote_hasher.inputs[3] <== poll_id;
    capped_vote_hasher.out === weighted_vote_commitment;
}

/**
 * @title DelegatedWeightedVoting
 * @dev Allows delegation of voting power to another address
 */
template DelegatedWeightedVoting(merkle_depth) {
    // Delegation inputs
    signal input delegate_address;      // Public: Address voting power is delegated to
    signal input delegation_proof;      // Private: Proof of delegation authorization
    signal input original_voter_secret; // Private: Original voter's secret
    
    // All other inputs same as WeightedVoting
    signal input merkle_root;
    signal input nullifier_hash;
    signal input weighted_vote_commitment;
    signal input poll_id;
    signal input min_balance_required;
    signal input balance_commitment;
    signal input identity_secret;
    signal input nullifier_secret;
    signal input vote_choice;
    signal input token_balance;
    signal input balance_salt;
    signal input vote_salt;
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Verify delegation is valid
    component delegation_hasher = Poseidon(3);
    delegation_hasher.inputs[0] <== original_voter_secret;
    delegation_hasher.inputs[1] <== delegate_address;
    delegation_hasher.inputs[2] <== poll_id;
    delegation_hasher.out === delegation_proof;
    
    // Create base weighted voting circuit with delegate's identity
    component base_vote = WeightedVoting(merkle_depth);
    
    // Connect inputs (delegate votes with original voter's balance)
    base_vote.merkle_root <== merkle_root;
    base_vote.nullifier_hash <== nullifier_hash;
    base_vote.weighted_vote_commitment <== weighted_vote_commitment;
    base_vote.poll_id <== poll_id;
    base_vote.min_balance_required <== min_balance_required;
    base_vote.balance_commitment <== balance_commitment;
    base_vote.identity_secret <== identity_secret; // Delegate's identity
    base_vote.nullifier_secret <== nullifier_secret;
    base_vote.vote_choice <== vote_choice;
    base_vote.token_balance <== token_balance; // Original voter's balance
    base_vote.balance_salt <== balance_salt;
    base_vote.vote_salt <== vote_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        base_vote.merkle_path[i] <== merkle_path[i];
        base_vote.merkle_indices[i] <== merkle_indices[i];
    }
}

// Include multiplexer for capped voting
include "circomlib/circuits/mux1.circom";

/**
 * @title Main Weighted Voting Circuit
 * @dev Default circuit with merkle tree depth of 20
 */
component main = WeightedVoting(20);