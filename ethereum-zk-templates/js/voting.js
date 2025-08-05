/**
 * @fileoverview Voting Prover - ZK Templates for Voting Systems
 * @description Provides high-level interfaces for voting circuit operations
 */

const snarkjs = require('snarkjs');
const fs = require('fs');
const path = require('path');
const { CircuitUtils } = require('./utils.js');
const { MerkleTreeManager } = require('./merkle.js');
const { Validators } = require('./validators.js');

/**
 * @class VotingProver
 * @description High-level interface for voting circuit operations
 */
class VotingProver {
  /**
   * @param {Object} options - Configuration options
   * @param {string} options.buildPath - Path to compiled circuits
   * @param {string} options.provingSystem - 'groth16' or 'plonk'
   * @param {Object} options.logger - Logger instance
   */
  constructor(options = {}) {
    this.buildPath = options.buildPath || path.join(__dirname, '../build');
    this.provingSystem = options.provingSystem || 'groth16';
    this.logger = options.logger || console;
    this.circuits = new Map();
    this.merkleManager = new MerkleTreeManager();
  }

  /**
   * Initialize voting circuits
   * @param {Array<string>} circuitNames - Names of circuits to load
   */
  async initialize(circuitNames = ['anonymous_voting', 'weighted_voting', 'quadratic_voting']) {
    for (const name of circuitNames) {
      try {
        await this.loadCircuit(name);
        this.logger.info(`Loaded voting circuit: ${name}`);
      } catch (error) {
        this.logger.error(`Failed to load circuit ${name}:`, error);
        throw error;
      }
    }
  }

  /**
   * Load a specific circuit
   * @param {string} circuitName - Name of the circuit
   */
  async loadCircuit(circuitName) {
    const circuitPath = path.join(this.buildPath, 'voting', circuitName);
    
    const wasmPath = `${circuitPath}.wasm`;
    const zkeyPath = `${circuitPath}.zkey`;
    const vkeyPath = `${circuitPath}.vkey.json`;

    if (!fs.existsSync(wasmPath) || !fs.existsSync(zkeyPath)) {
      throw new Error(`Circuit files not found for ${circuitName}. Run compilation first.`);
    }

    const vkey = JSON.parse(fs.readFileSync(vkeyPath, 'utf8'));

    this.circuits.set(circuitName, {
      wasm: wasmPath,
      zkey: zkeyPath,
      vkey: vkey
    });
  }

  /**
   * Generate anonymous voting proof
   * @param {Object} inputs - Voting inputs
   * @param {number} inputs.voteChoice - Vote choice (0, 1, 2, etc.)
   * @param {string} inputs.identitySecret - Voter's identity secret
   * @param {string} inputs.nullifierSecret - Nullifier secret
   * @param {string} inputs.voteSalt - Salt for vote commitment
   * @param {Array} inputs.merklePath - Merkle proof path
   * @param {Array} inputs.merkleIndices - Merkle proof indices
   * @param {string} inputs.merkleRoot - Merkle tree root
   * @param {string} inputs.pollId - Poll identifier
   * @returns {Object} Generated proof and public signals
   */
  async generateAnonymousVoteProof(inputs) {
    const circuitName = 'anonymous_voting';
    
    // Validate inputs
    if (!Validators.validateAnonymousVotingInputs(inputs)) {
      throw new Error('Invalid anonymous voting inputs');
    }

    const circuit = this.circuits.get(circuitName);
    if (!circuit) {
      throw new Error(`Circuit ${circuitName} not loaded`);
    }

    // Prepare circuit inputs
    const circuitInputs = {
      vote_choice: inputs.voteChoice,
      identity_secret: inputs.identitySecret,
      nullifier_secret: inputs.nullifierSecret,
      vote_salt: inputs.voteSalt,
      merkle_path: inputs.merklePath,
      merkle_indices: inputs.merkleIndices,
      merkle_root: inputs.merkleRoot,
      poll_id: inputs.pollId
    };

    // Generate nullifier hash and vote commitment
    const nullifierHash = CircuitUtils.poseidonHash([
      inputs.nullifierSecret,
      inputs.pollId,
      inputs.identitySecret
    ]);

    const voteCommitment = CircuitUtils.poseidonHash([
      inputs.voteChoice,
      inputs.voteSalt,
      inputs.pollId
    ]);

    circuitInputs.nullifier_hash = nullifierHash;
    circuitInputs.vote_commitment = voteCommitment;

    try {
      const { proof, publicSignals } = await snarkjs[this.provingSystem].fullProve(
        circuitInputs,
        circuit.wasm,
        circuit.zkey
      );

      return {
        proof: this.formatProof(proof),
        publicSignals,
        nullifierHash,
        voteCommitment,
        metadata: {
          circuit: circuitName,
          provingSystem: this.provingSystem,
          timestamp: Date.now()
        }
      };
    } catch (error) {
      this.logger.error('Failed to generate anonymous voting proof:', error);
      throw error;
    }
  }

  /**
   * Generate weighted voting proof
   * @param {Object} inputs - Weighted voting inputs
   * @param {number} inputs.voteChoice - Vote choice
   * @param {string} inputs.identitySecret - Voter's identity secret
   * @param {string} inputs.nullifierSecret - Nullifier secret
   * @param {string} inputs.tokenBalance - Voter's token balance
   * @param {string} inputs.balanceSalt - Salt for balance commitment
   * @param {string} inputs.voteSalt - Salt for vote commitment
   * @param {Array} inputs.merklePath - Merkle proof path
   * @param {Array} inputs.merkleIndices - Merkle proof indices
   * @param {string} inputs.merkleRoot - Merkle tree root
   * @param {string} inputs.pollId - Poll identifier
   * @param {string} inputs.minBalanceRequired - Minimum balance required
   * @returns {Object} Generated proof and public signals
   */
  async generateWeightedVoteProof(inputs) {
    const circuitName = 'weighted_voting';
    
    // Validate inputs
    if (!Validators.validateWeightedVotingInputs(inputs)) {
      throw new Error('Invalid weighted voting inputs');
    }

    const circuit = this.circuits.get(circuitName);
    if (!circuit) {
      throw new Error(`Circuit ${circuitName} not loaded`);
    }

    // Generate commitments
    const balanceCommitment = CircuitUtils.poseidonHash([
      inputs.tokenBalance,
      inputs.balanceSalt
    ]);

    const weightedVoteCommitment = CircuitUtils.poseidonHash([
      inputs.voteChoice,
      inputs.tokenBalance, // weight = balance
      inputs.voteSalt,
      inputs.pollId
    ]);

    const nullifierHash = CircuitUtils.poseidonHash([
      inputs.nullifierSecret,
      inputs.pollId,
      inputs.identitySecret
    ]);

    // Prepare circuit inputs
    const circuitInputs = {
      vote_choice: inputs.voteChoice,
      identity_secret: inputs.identitySecret,
      nullifier_secret: inputs.nullifierSecret,
      token_balance: inputs.tokenBalance,
      balance_salt: inputs.balanceSalt,
      vote_salt: inputs.voteSalt,
      merkle_path: inputs.merklePath,
      merkle_indices: inputs.merkleIndices,
      merkle_root: inputs.merkleRoot,
      poll_id: inputs.pollId,
      min_balance_required: inputs.minBalanceRequired,
      nullifier_hash: nullifierHash,
      weighted_vote_commitment: weightedVoteCommitment,
      balance_commitment: balanceCommitment
    };

    try {
      const { proof, publicSignals } = await snarkjs[this.provingSystem].fullProve(
        circuitInputs,
        circuit.wasm,
        circuit.zkey
      );

      return {
        proof: this.formatProof(proof),
        publicSignals,
        nullifierHash,
        weightedVoteCommitment,
        balanceCommitment,
        voteWeight: inputs.tokenBalance,
        metadata: {
          circuit: circuitName,
          provingSystem: this.provingSystem,
          timestamp: Date.now()
        }
      };
    } catch (error) {
      this.logger.error('Failed to generate weighted voting proof:', error);
      throw error;
    }
  }

  /**
   * Generate quadratic voting proof
   * @param {Object} inputs - Quadratic voting inputs
   * @param {string} inputs.identitySecret - Voter's identity secret
   * @param {string} inputs.nullifierSecret - Nullifier secret
   * @param {Array<number>} inputs.voteAllocations - Credits allocated to each option
   * @param {number} inputs.totalCredits - Total credits available
   * @param {string} inputs.creditsSalt - Salt for credits proof
   * @param {string} inputs.voteSalt - Salt for vote commitment
   * @param {Array} inputs.merklePath - Merkle proof path
   * @param {Array} inputs.merkleIndices - Merkle proof indices
   * @param {string} inputs.merkleRoot - Merkle tree root
   * @param {string} inputs.pollId - Poll identifier
   * @returns {Object} Generated proof and public signals
   */
  async generateQuadraticVoteProof(inputs) {
    const circuitName = 'quadratic_voting';
    
    // Validate inputs
    if (!Validators.validateQuadraticVotingInputs(inputs)) {
      throw new Error('Invalid quadratic voting inputs');
    }

    const circuit = this.circuits.get(circuitName);
    if (!circuit) {
      throw new Error(`Circuit ${circuitName} not loaded`);
    }

    // Validate quadratic constraint: sum of allocations = total credits
    const totalAllocated = inputs.voteAllocations.reduce((sum, allocation) => sum + allocation, 0);
    if (totalAllocated !== inputs.totalCredits) {
      throw new Error('Vote allocations do not sum to total credits');
    }

    // Calculate actual votes (square root of allocations)
    const votes = inputs.voteAllocations.map(allocation => Math.floor(Math.sqrt(allocation)));
    
    // Calculate quadratic votes
    const quadraticVotes = votes.map(vote => vote * vote);

    // Generate commitments
    const quadraticVoteCommitment = CircuitUtils.poseidonHash([
      ...quadraticVotes,
      inputs.totalCredits,
      inputs.voteSalt,
      inputs.pollId
    ]);

    const nullifierHash = CircuitUtils.poseidonHash([
      inputs.nullifierSecret,
      inputs.pollId,
      inputs.identitySecret
    ]);

    // Prepare circuit inputs
    const circuitInputs = {
      identity_secret: inputs.identitySecret,
      nullifier_secret: inputs.nullifierSecret,
      vote_allocations: inputs.voteAllocations,
      total_credits: inputs.totalCredits,
      credits_salt: inputs.creditsSalt,
      vote_salt: inputs.voteSalt,
      merkle_path: inputs.merklePath,
      merkle_indices: inputs.merkleIndices,
      merkle_root: inputs.merkleRoot,
      poll_id: inputs.pollId,
      nullifier_hash: nullifierHash,
      quadratic_vote_commitment: quadraticVoteCommitment,
      total_credits_public: inputs.totalCredits
    };

    try {
      const { proof, publicSignals } = await snarkjs[this.provingSystem].fullProve(
        circuitInputs,
        circuit.wasm,
        circuit.zkey
      );

      return {
        proof: this.formatProof(proof),
        publicSignals,
        nullifierHash,
        quadraticVoteCommitment,
        votes,
        quadraticVotes,
        totalCreditsUsed: totalAllocated,
        metadata: {
          circuit: circuitName,
          provingSystem: this.provingSystem,
          timestamp: Date.now()
        }
      };
    } catch (error) {
      this.logger.error('Failed to generate quadratic voting proof:', error);
      throw error;
    }
  }

  /**
   * Verify any voting proof
   * @param {Object} proof - Proof object
   * @param {Array} publicSignals - Public signals
   * @param {string} circuitName - Name of the circuit
   * @returns {boolean} True if proof is valid
   */
  async verifyProof(proof, publicSignals, circuitName) {
    const circuit = this.circuits.get(circuitName);
    if (!circuit) {
      throw new Error(`Circuit ${circuitName} not loaded`);
    }

    try {
      const isValid = await snarkjs[this.provingSystem].verify(
        circuit.vkey,
        publicSignals,
        proof
      );
      
      this.logger.info(`Proof verification for ${circuitName}: ${isValid ? 'VALID' : 'INVALID'}`);
      return isValid;
    } catch (error) {
      this.logger.error('Failed to verify proof:', error);
      return false;
    }
  }

  /**
   * Create voter eligibility merkle tree
   * @param {Array<string>} voterSecrets - Array of voter identity secrets
   * @param {number} treeDepth - Depth of the merkle tree
   * @returns {Object} Merkle tree and root
   */
  async createVoterEligibilityTree(voterSecrets, treeDepth = 20) {
    // Hash voter secrets to create leaves
    const leaves = voterSecrets.map(secret => CircuitUtils.poseidonHash([secret]));
    
    // Create merkle tree
    const tree = await this.merkleManager.createTree(leaves, treeDepth);
    
    return {
      tree,
      root: tree.root,
      depth: treeDepth,
      leaves: leaves.length
    };
  }

  /**
   * Generate merkle proof for voter
   * @param {Object} tree - Merkle tree
   * @param {string} voterSecret - Voter's identity secret
   * @returns {Object} Merkle proof
   */
  async generateMerkleProof(tree, voterSecret) {
    const leafHash = CircuitUtils.poseidonHash([voterSecret]);
    return this.merkleManager.generateProof(tree, leafHash);
  }

  /**
   * Format proof for contract submission
   * @param {Object} proof - Raw proof object
   * @returns {Array} Formatted proof array
   */
  formatProof(proof) {
    if (this.provingSystem === 'groth16') {
      return [
        proof.pi_a[0], proof.pi_a[1],
        proof.pi_b[0][1], proof.pi_b[0][0],
        proof.pi_b[1][1], proof.pi_b[1][0],
        proof.pi_c[0], proof.pi_c[1]
      ];
    } else if (this.provingSystem === 'plonk') {
      // PLONK proof formatting
      return [
        proof.A[0], proof.A[1],
        proof.B[0], proof.B[1],
        proof.C[0], proof.C[1],
        proof.Z[0], proof.Z[1],
        proof.T1[0], proof.T1[1],
        proof.T2[0], proof.T2[1],
        proof.T3[0], proof.T3[1],
        proof.Wxi[0], proof.Wxi[1],
        proof.Wxiw[0], proof.Wxiw[1],
        proof.eval_a, proof.eval_b, proof.eval_c,
        proof.eval_s1, proof.eval_s2, proof.eval_zw
      ];
    }
    throw new Error(`Unsupported proving system: ${this.provingSystem}`);
  }

  /**
   * Get circuit information
   * @param {string} circuitName - Name of the circuit
   * @returns {Object} Circuit information
   */
  getCircuitInfo(circuitName) {
    const circuit = this.circuits.get(circuitName);
    if (!circuit) {
      throw new Error(`Circuit ${circuitName} not loaded`);
    }

    return {
      name: circuitName,
      category: 'voting',
      provingSystem: this.provingSystem,
      loaded: true,
      files: {
        wasm: circuit.wasm,
        zkey: circuit.zkey,
        vkey: circuit.vkey
      }
    };
  }

  /**
   * List all loaded circuits
   * @returns {Array<string>} List of loaded circuit names
   */
  getLoadedCircuits() {
    return Array.from(this.circuits.keys());
  }
}

module.exports = { VotingProver };