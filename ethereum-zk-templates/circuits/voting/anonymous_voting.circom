pragma circom 2.1.0;

include "../utils/merkle_proof.circom";
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";

/**
 * @title AnonymousVoting
 * @dev Anonymous voting circuit with nullifier to prevent double voting
 * @dev Voters prove membership in eligible voter set without revealing identity
 * @dev Nullifier prevents double voting while maintaining anonymity
 */
template AnonymousVoting(merkle_depth) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    
    // Public inputs
    signal input merkle_root;           // Public: Root of eligible voters merkle tree
    signal input nullifier_hash;        // Public: Nullifier hash (prevents double voting)
    signal input vote_commitment;       // Public: Commitment to the vote
    signal input poll_id;               // Public: Unique identifier for this poll
    
    // Private inputs
    signal input identity_secret;       // Private: Voter's identity secret
    signal input nullifier_secret;      // Private: Secret for nullifier generation
    signal input vote_choice;           // Private: Vote choice (0, 1, 2, etc.)
    signal input vote_salt;             // Private: Salt for vote commitment
    signal input merkle_path[merkle_depth]; // Private: Merkle proof path
    signal input merkle_indices[merkle_depth]; // Private: Merkle proof indices
    
    // Maximum number of vote choices (e.g., 10 options)
    var MAX_VOTE_OPTIONS = 10;
    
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
    
    // Generate vote commitment
    component vote_hasher = Poseidon(3);
    vote_hasher.inputs[0] <== vote_choice;
    vote_hasher.inputs[1] <== vote_salt;
    vote_hasher.inputs[2] <== poll_id;
    vote_hasher.out === vote_commitment;
    
    // Generate unique nullifier for this poll
    component poll_nullifier = Poseidon(3);
    poll_nullifier.inputs[0] <== nullifier_secret;
    poll_nullifier.inputs[1] <== poll_id;
    poll_nullifier.inputs[2] <== identity_secret;
    poll_nullifier.out === nullifier_hash;
}

/**
 * @title BatchAnonymousVoting
 * @dev Allows casting multiple votes in different polls simultaneously
 * @dev More efficient than individual vote submissions
 */
template BatchAnonymousVoting(merkle_depth, num_polls) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    assert(num_polls > 0);
    assert(num_polls <= 5); // Limit batch size for efficiency
    
    // Public inputs
    signal input merkle_root;
    signal input nullifier_hashes[num_polls];
    signal input vote_commitments[num_polls];
    signal input poll_ids[num_polls];
    
    // Private inputs
    signal input identity_secret;
    signal input nullifier_secret;
    signal input vote_choices[num_polls];
    signal input vote_salts[num_polls];
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Create individual voting circuits
    component votes[num_polls];
    
    for (var i = 0; i < num_polls; i++) {
        votes[i] = AnonymousVoting(merkle_depth);
        votes[i].merkle_root <== merkle_root;
        votes[i].nullifier_hash <== nullifier_hashes[i];
        votes[i].vote_commitment <== vote_commitments[i];
        votes[i].poll_id <== poll_ids[i];
        votes[i].identity_secret <== identity_secret;
        votes[i].nullifier_secret <== nullifier_secret;
        votes[i].vote_choice <== vote_choices[i];
        votes[i].vote_salt <== vote_salts[i];
        
        for (var j = 0; j < merkle_depth; j++) {
            votes[i].merkle_path[j] <== merkle_path[j];
            votes[i].merkle_indices[j] <== merkle_indices[j];
        }
    }
}

/**
 * @title VoteWithProof
 * @dev Extended voting circuit that includes additional proof of stake or reputation
 */
template VoteWithProof(merkle_depth) {
    // Inherit from AnonymousVoting
    component base_vote = AnonymousVoting(merkle_depth);
    
    // Additional inputs for proof of stake/reputation
    signal input stake_amount;          // Private: Voter's stake amount
    signal input min_stake_required;    // Public: Minimum stake required to vote
    signal input reputation_score;      // Private: Voter's reputation score
    signal input min_reputation;        // Public: Minimum reputation required
    
    // Verify minimum stake requirement
    component stake_check = GreaterEqThan(64);
    stake_check.in[0] <== stake_amount;
    stake_check.in[1] <== min_stake_required;
    stake_check.out === 1;
    
    // Verify minimum reputation requirement
    component reputation_check = GreaterEqThan(32);
    reputation_check.in[0] <== reputation_score;
    reputation_check.in[1] <== min_reputation;
    reputation_check.out === 1;
    
    // Connect all base voting inputs/outputs
    base_vote.merkle_root <== merkle_root;
    base_vote.nullifier_hash <== nullifier_hash;
    base_vote.vote_commitment <== vote_commitment;
    base_vote.poll_id <== poll_id;
    base_vote.identity_secret <== identity_secret;
    base_vote.nullifier_secret <== nullifier_secret;
    base_vote.vote_choice <== vote_choice;
    base_vote.vote_salt <== vote_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        base_vote.merkle_path[i] <== merkle_path[i];
        base_vote.merkle_indices[i] <== merkle_indices[i];
    }
    
    // Expose public inputs
    signal input merkle_root;
    signal input nullifier_hash;
    signal input vote_commitment;
    signal input poll_id;
    signal input identity_secret;
    signal input nullifier_secret;
    signal input vote_choice;
    signal input vote_salt;
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
}

// Include required circomlib circuits
include "circomlib/circuits/bitify.circom";

/**
 * @title Main Anonymous Voting Circuit
 * @dev Default circuit with merkle tree depth of 20 (supports ~1M voters)
 */
component main = AnonymousVoting(20);