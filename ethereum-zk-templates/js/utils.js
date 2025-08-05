/**
 * @fileoverview Circuit Utilities
 * @description Helper functions for ZK circuit operations
 */

const { poseidon } = require('circomlib');
const { BigNumber } = require('ethers');
const crypto = require('crypto');

/**
 * @class CircuitUtils
 * @description Utility functions for circuit operations
 */
class CircuitUtils {
  /**
   * Calculate Poseidon hash
   * @param {Array} inputs - Array of inputs to hash
   * @returns {string} Poseidon hash
   */
  static poseidonHash(inputs) {
    if (!Array.isArray(inputs)) {
      throw new Error('Inputs must be an array');
    }
    
    // Convert inputs to BigNumber if needed
    const processedInputs = inputs.map(input => {
      if (typeof input === 'string') {
        return BigNumber.from(input);
      } else if (typeof input === 'number') {
        return BigNumber.from(input);
      } else if (BigNumber.isBigNumber(input)) {
        return input;
      } else {
        return BigNumber.from(input.toString());
      }
    });

    return poseidon(processedInputs).toString();
  }

  /**
   * Generate random field element
   * @returns {string} Random field element
   */
  static randomFieldElement() {
    const randomBytes = crypto.randomBytes(32);
    const randomBig = BigNumber.from(randomBytes);
    const fieldSize = BigNumber.from('21888242871839275222246405745257275088548364400416034343698204186575808495617');
    return randomBig.mod(fieldSize).toString();
  }

  /**
   * Generate random salt
   * @returns {string} Random salt
   */
  static randomSalt() {
    return this.randomFieldElement();
  }

  /**
   * Convert string to field element
   * @param {string} str - String to convert
   * @returns {string} Field element
   */
  static stringToFieldElement(str) {
    const hash = crypto.createHash('sha256').update(str).digest('hex');
    const fieldSize = BigNumber.from('21888242871839275222246405745257275088548364400416034343698204186575808495617');
    return BigNumber.from('0x' + hash).mod(fieldSize).toString();
  }

  /**
   * Pad array to specified length with zeros
   * @param {Array} arr - Array to pad
   * @param {number} length - Target length
   * @returns {Array} Padded array
   */
  static padArray(arr, length) {
    if (arr.length >= length) {
      return arr.slice(0, length);
    }
    
    const padded = [...arr];
    while (padded.length < length) {
      padded.push('0');
    }
    return padded;
  }

  /**
   * Convert proof to Solidity format
   * @param {Object} proof - Proof object
   * @param {string} provingSystem - 'groth16' or 'plonk'
   * @returns {Array} Solidity formatted proof
   */
  static formatProofForSolidity(proof, provingSystem = 'groth16') {
    if (provingSystem === 'groth16') {
      return [
        proof.pi_a[0], proof.pi_a[1],
        proof.pi_b[0][1], proof.pi_b[0][0],
        proof.pi_b[1][1], proof.pi_b[1][0], 
        proof.pi_c[0], proof.pi_c[1]
      ];
    } else if (provingSystem === 'plonk') {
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
    throw new Error(`Unsupported proving system: ${provingSystem}`);
  }

  /**
   * Validate field element
   * @param {string|number} element - Element to validate
   * @returns {boolean} True if valid field element
   */
  static isValidFieldElement(element) {
    try {
      const fieldSize = BigNumber.from('21888242871839275222246405745257275088548364400416034343698204186575808495617');
      const num = BigNumber.from(element);
      return num.gte(0) && num.lt(fieldSize);
    } catch {
      return false;
    }
  }

  /**
   * Generate nullifier
   * @param {string} secret - Secret value
   * @param {string} externalNullifier - External nullifier (e.g., poll ID)
   * @returns {string} Nullifier hash
   */
  static generateNullifier(secret, externalNullifier) {
    return this.poseidonHash([secret, externalNullifier]);
  }

  /**
   * Generate commitment
   * @param {string} value - Value to commit to
   * @param {string} salt - Salt for commitment
   * @returns {string} Commitment
   */
  static generateCommitment(value, salt) {
    return this.poseidonHash([value, salt]);
  }

  /**
   * Calculate integer square root
   * @param {number} n - Number to find square root of
   * @returns {number} Integer square root
   */
  static integerSquareRoot(n) {
    if (n < 0) throw new Error('Cannot calculate square root of negative number');
    if (n === 0) return 0;
    
    let x = n;
    let y = Math.floor((x + 1) / 2);
    
    while (y < x) {
      x = y;
      y = Math.floor((x + Math.floor(n / x)) / 2);
    }
    
    return x;
  }

  /**
   * Verify quadratic relationship
   * @param {Array<number>} votes - Vote array
   * @param {Array<number>} credits - Credit array
   * @returns {boolean} True if credits = votes^2
   */
  static verifyQuadraticRelationship(votes, credits) {
    if (votes.length !== credits.length) return false;
    
    for (let i = 0; i < votes.length; i++) {
      if (credits[i] !== votes[i] * votes[i]) {
        return false;
      }
    }
    return true;
  }

  /**
   * Calculate total from array
   * @param {Array<number>} arr - Array of numbers
   * @returns {number} Sum of array elements
   */
  static sum(arr) {
    return arr.reduce((total, value) => total + value, 0);
  }

  /**
   * Normalize array values to field elements
   * @param {Array} arr - Array to normalize
   * @returns {Array<string>} Array of field elements
   */
  static normalizeToFieldElements(arr) {
    return arr.map(value => {
      if (typeof value === 'string' && value.startsWith('0x')) {
        return BigNumber.from(value).toString();
      } else if (typeof value === 'number') {
        return value.toString();
      } else {
        return value.toString();
      }
    });
  }

  /**
   * Generate merkle tree leaves from values
   * @param {Array} values - Values to hash into leaves
   * @returns {Array<string>} Array of leaf hashes
   */
  static generateMerkleLeaves(values) {
    return values.map(value => this.poseidonHash([value]));
  }

  /**
   * Validate merkle proof format
   * @param {Object} proof - Merkle proof object
   * @param {number} depth - Expected tree depth
   * @returns {boolean} True if proof format is valid
   */
  static validateMerkleProofFormat(proof, depth) {
    if (!proof || typeof proof !== 'object') return false;
    if (!Array.isArray(proof.pathElements) || !Array.isArray(proof.pathIndices)) return false;
    if (proof.pathElements.length !== depth || proof.pathIndices.length !== depth) return false;
    
    // Validate path indices are binary
    for (const index of proof.pathIndices) {
      if (index !== 0 && index !== 1) return false;
    }
    
    // Validate path elements are valid field elements
    for (const element of proof.pathElements) {
      if (!this.isValidFieldElement(element)) return false;
    }
    
    return true;
  }

  /**
   * Create zero array
   * @param {number} length - Length of array
   * @returns {Array<string>} Array of zeros
   */
  static createZeroArray(length) {
    return new Array(length).fill('0');
  }

  /**
   * Get circuit constraint count estimate
   * @param {string} circuitName - Name of the circuit
   * @returns {number} Estimated constraint count
   */
  static getConstraintEstimate(circuitName) {
    const estimates = {
      'merkle_proof': 50000,
      'range_proof': 30000,
      'anonymous_voting': 100000,
      'weighted_voting': 150000,
      'quadratic_voting': 200000,
      'age_verification': 80000,
      'membership_proof': 100000,
      'reputation_proof': 120000,
      'private_transfer': 250000,
      'anonymous_auction': 200000,
      'private_balance': 100000,
      'private_state': 180000,
      'fair_randomness': 150000
    };
    
    return estimates[circuitName] || 100000; // Default estimate
  }

  /**
   * Format time duration
   * @param {number} ms - Duration in milliseconds
   * @returns {string} Formatted duration
   */
  static formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
    return `${(ms / 60000).toFixed(2)}m`;
  }

  /**
   * Validate circuit input types
   * @param {Object} inputs - Circuit inputs
   * @param {Object} schema - Expected input schema
   * @returns {boolean} True if inputs match schema
   */
  static validateInputTypes(inputs, schema) {
    for (const [key, expectedType] of Object.entries(schema)) {
      if (!(key in inputs)) return false;
      
      const value = inputs[key];
      
      if (expectedType === 'field' && !this.isValidFieldElement(value)) {
        return false;
      } else if (expectedType === 'array' && !Array.isArray(value)) {
        return false;
      } else if (expectedType === 'number' && typeof value !== 'number') {
        return false;
      } else if (expectedType === 'string' && typeof value !== 'string') {
        return false;
      }
    }
    return true;
  }
}

module.exports = { CircuitUtils };