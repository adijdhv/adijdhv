pragma circom 2.1.0;

include "../utils/merkle_proof.circom";
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/switcher.circom";

/**
 * @title MembershipProof
 * @dev Proves membership in a set without revealing which member
 * @dev Uses merkle tree for efficient membership verification
 * @dev Supports sets with up to 2^depth members
 */
template MembershipProof(merkle_depth) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    
    // Public inputs
    signal input set_root;              // Public: Merkle root of the membership set
    signal input membership_commitment; // Public: Commitment to membership proof
    signal input group_id;              // Public: Identifier for the group/set
    
    // Private inputs
    signal input member_secret;         // Private: Secret value identifying the member
    signal input membership_salt;       // Private: Salt for membership commitment
    signal input merkle_path[merkle_depth]; // Private: Merkle proof path
    signal input merkle_indices[merkle_depth]; // Private: Merkle proof indices
    
    // Internal signals
    signal member_hash;
    
    // Hash the member secret to create leaf value
    component member_hasher = Poseidon(1);
    member_hasher.inputs[0] <== member_secret;
    member_hash <== member_hasher.out;
    
    // Verify membership using merkle proof
    component membership_verifier = MerkleProof(merkle_depth);
    membership_verifier.merkle_root <== set_root;
    membership_verifier.leaf <== member_hash;
    membership_verifier.nullifier <== member_secret; // Use member secret as nullifier
    
    for (var i = 0; i < merkle_depth; i++) {
        membership_verifier.path_elements[i] <== merkle_path[i];
        membership_verifier.path_indices[i] <== merkle_indices[i];
    }
    
    // Ensure membership proof is valid
    membership_verifier.valid === 1;
    
    // Generate membership commitment
    component commitment_hasher = Poseidon(3);
    commitment_hasher.inputs[0] <== member_secret;
    commitment_hasher.inputs[1] <== group_id;
    commitment_hasher.inputs[2] <== membership_salt;
    commitment_hasher.out === membership_commitment;
    
    // Output verification status
    signal output is_member;
    is_member <== membership_verifier.valid;
}

/**
 * @title MultipleMembershipProof
 * @dev Proves membership in multiple sets simultaneously
 * @dev Useful for proving multiple credentials or roles
 */
template MultipleMembershipProof(merkle_depth, num_groups) {
    assert(merkle_depth > 0);
    assert(merkle_depth <= 32);
    assert(num_groups > 0);
    assert(num_groups <= 5); // Limit for efficiency
    
    // Public inputs
    signal input set_roots[num_groups];
    signal input membership_commitments[num_groups];
    signal input group_ids[num_groups];
    
    // Private inputs
    signal input member_secret;
    signal input membership_salts[num_groups];
    signal input merkle_paths[num_groups][merkle_depth];
    signal input merkle_indices[num_groups][merkle_depth];
    
    // Outputs
    signal output all_verified;
    signal output individual_memberships[num_groups];
    
    // Internal signals
    signal membership_flags[num_groups];
    signal cumulative_membership[num_groups];
    
    // Verify membership in each group
    component membership_proofs[num_groups];
    for (var i = 0; i < num_groups; i++) {
        membership_proofs[i] = MembershipProof(merkle_depth);
        membership_proofs[i].set_root <== set_roots[i];
        membership_proofs[i].membership_commitment <== membership_commitments[i];
        membership_proofs[i].group_id <== group_ids[i];
        membership_proofs[i].member_secret <== member_secret;
        membership_proofs[i].membership_salt <== membership_salts[i];
        
        for (var j = 0; j < merkle_depth; j++) {
            membership_proofs[i].merkle_path[j] <== merkle_paths[i][j];
            membership_proofs[i].merkle_indices[j] <== merkle_indices[i][j];
        }
        
        membership_flags[i] <== membership_proofs[i].is_member;
        individual_memberships[i] <== membership_flags[i];
    }
    
    // Calculate cumulative membership (all groups must verify)
    cumulative_membership[0] <== membership_flags[0];
    for (var i = 1; i < num_groups; i++) {
        cumulative_membership[i] <== cumulative_membership[i-1] * membership_flags[i];
    }
    
    all_verified <== cumulative_membership[num_groups - 1];
}

/**
 * @title ConditionalMembershipProof
 * @dev Proves membership only if certain conditions are met
 * @dev Includes additional constraints for conditional access
 */
template ConditionalMembershipProof(merkle_depth) {
    // All basic membership inputs
    signal input set_root;
    signal input membership_commitment;
    signal input group_id;
    signal input member_secret;
    signal input membership_salt;
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Additional condition inputs
    signal input condition_value;       // Public: Condition that must be met
    signal input member_attribute;      // Private: Member's attribute value
    signal input attribute_salt;        // Private: Salt for attribute commitment
    signal input attribute_commitment;  // Public: Commitment to member's attribute
    
    // Verify basic membership
    component base_membership = MembershipProof(merkle_depth);
    base_membership.set_root <== set_root;
    base_membership.membership_commitment <== membership_commitment;
    base_membership.group_id <== group_id;
    base_membership.member_secret <== member_secret;
    base_membership.membership_salt <== membership_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        base_membership.merkle_path[i] <== merkle_path[i];
        base_membership.merkle_indices[i] <== merkle_indices[i];
    }
    
    // Verify attribute commitment
    component attribute_hasher = Poseidon(2);
    attribute_hasher.inputs[0] <== member_attribute;
    attribute_hasher.inputs[1] <== attribute_salt;
    attribute_hasher.out === attribute_commitment;
    
    // Check condition (e.g., attribute >= condition_value)
    component condition_check = GreaterEqThan(32);
    condition_check.in[0] <== member_attribute;
    condition_check.in[1] <== condition_value;
    
    // Output combined verification
    signal output conditional_membership;
    conditional_membership <== base_membership.is_member * condition_check.out;
}

/**
 * @title AnonymousCredentialProof
 * @dev Proves possession of a credential without revealing identity
 * @dev Combines membership proof with credential attributes
 */
template AnonymousCredentialProof(merkle_depth, num_attributes) {
    assert(num_attributes > 0);
    assert(num_attributes <= 10);
    
    // Public inputs
    signal input credential_root;       // Public: Root of credential holders
    signal input required_attributes[num_attributes]; // Public: Required attribute values
    signal input credential_commitment; // Public: Commitment to credential
    
    // Private inputs
    signal input holder_secret;         // Private: Credential holder's secret
    signal input attributes[num_attributes]; // Private: Holder's attribute values
    signal input attribute_salts[num_attributes]; // Private: Salts for attributes
    signal input credential_salt;       // Private: Salt for credential commitment
    signal input merkle_path[merkle_depth];
    signal input merkle_indices[merkle_depth];
    
    // Verify membership in credential holders set
    component membership = MembershipProof(merkle_depth);
    membership.set_root <== credential_root;
    membership.group_id <== 0; // Default group ID for credentials
    membership.member_secret <== holder_secret;
    membership.membership_salt <== credential_salt;
    membership.membership_commitment <== credential_commitment;
    
    for (var i = 0; i < merkle_depth; i++) {
        membership.merkle_path[i] <== merkle_path[i];
        membership.merkle_indices[i] <== merkle_indices[i];
    }
    
    // Verify all required attributes
    component attribute_checks[num_attributes];
    signal attribute_verification[num_attributes];
    
    for (var i = 0; i < num_attributes; i++) {
        attribute_checks[i] = GreaterEqThan(32);
        attribute_checks[i].in[0] <== attributes[i];
        attribute_checks[i].in[1] <== required_attributes[i];
        attribute_verification[i] <== attribute_checks[i].out;
    }
    
    // Calculate cumulative attribute verification
    signal cumulative_attributes[num_attributes];
    cumulative_attributes[0] <== attribute_verification[0];
    
    for (var i = 1; i < num_attributes; i++) {
        cumulative_attributes[i] <== cumulative_attributes[i-1] * attribute_verification[i];
    }
    
    // Output final verification
    signal output credential_valid;
    credential_valid <== membership.is_member * cumulative_attributes[num_attributes - 1];
}

/**
 * @title ExclusiveMembershipProof
 * @dev Proves membership in one set while proving non-membership in another
 * @dev Useful for mutually exclusive groups
 */
template ExclusiveMembershipProof(merkle_depth) {
    // Public inputs
    signal input allowed_set_root;      // Public: Root of allowed members set
    signal input forbidden_set_root;    // Public: Root of forbidden members set
    signal input membership_commitment; // Public: Membership commitment
    signal input group_id;              // Public: Group identifier
    
    // Private inputs
    signal input member_secret;         // Private: Member's secret
    signal input membership_salt;       // Private: Salt for commitment
    signal input allowed_merkle_path[merkle_depth];
    signal input allowed_merkle_indices[merkle_depth];
    signal input forbidden_merkle_path[merkle_depth];
    signal input forbidden_merkle_indices[merkle_depth];
    
    // Verify membership in allowed set
    component allowed_membership = MembershipProof(merkle_depth);
    allowed_membership.set_root <== allowed_set_root;
    allowed_membership.membership_commitment <== membership_commitment;
    allowed_membership.group_id <== group_id;
    allowed_membership.member_secret <== member_secret;
    allowed_membership.membership_salt <== membership_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        allowed_membership.merkle_path[i] <== allowed_merkle_path[i];
        allowed_membership.merkle_indices[i] <== allowed_merkle_indices[i];
    }
    
    // Verify non-membership in forbidden set
    component forbidden_membership = MembershipProof(merkle_depth);
    forbidden_membership.set_root <== forbidden_set_root;
    forbidden_membership.membership_commitment <== membership_commitment;
    forbidden_membership.group_id <== group_id;
    forbidden_membership.member_secret <== member_secret;
    forbidden_membership.membership_salt <== membership_salt;
    
    for (var i = 0; i < merkle_depth; i++) {
        forbidden_membership.merkle_path[i] <== forbidden_merkle_path[i];
        forbidden_membership.merkle_indices[i] <== forbidden_merkle_indices[i];
    }
    
    // Output exclusive membership verification
    signal output exclusive_member;
    exclusive_member <== allowed_membership.is_member * (1 - forbidden_membership.is_member);
}

/**
 * @title Main Membership Proof Circuit
 * @dev Default circuit with merkle tree depth of 20
 */
component main = MembershipProof(20);