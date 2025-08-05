/**
 * @fileoverview Ethereum ZK Templates - Node.js Integration Library
 * @description Production-ready ZK circuit templates for common use cases
 * @version 1.0.0
 * @author Ethereum ZK Templates Contributors
 */

// Main circuit provers
export { VotingProver } from './voting.js';
export { IdentityProver } from './identity.js';
export { FinanceProver } from './finance.js';
export { GamesProver } from './games.js';

// Core utilities
export { CircuitCompiler } from './compiler.js';
export { ProofGenerator } from './generator.js';
export { KeyManager } from './keys.js';
export { MerkleTreeManager } from './merkle.js';

// Contract interaction
export { ContractManager } from './contracts.js';
export { VerifierManager } from './verifiers.js';

// Utilities and helpers
export { CircuitUtils } from './utils.js';
export { ZKMath } from './math.js';
export { Validators } from './validators.js';

// Configuration and constants
export { Config } from './config.js';
export { Constants } from './constants.js';

// Types and interfaces (for TypeScript support)
export * from './types/index.js';

/**
 * Default export - Main ZK Templates class
 * Provides a unified interface to all functionality
 */
export { default as ZKTemplates } from './templates.js';

/**
 * Version information
 */
export const VERSION = '1.0.0';

/**
 * Library information
 */
export const LIB_INFO = {
  name: 'ethereum-zk-templates',
  version: VERSION,
  description: 'Production-ready ZK circuit templates for Ethereum',
  author: 'Ethereum ZK Templates Contributors',
  license: 'MIT',
  repository: 'https://github.com/ethereum/ethereum-zk-templates',
  documentation: 'https://zk-templates.ethereum.org',
  bugs: 'https://github.com/ethereum/ethereum-zk-templates/issues'
};

/**
 * Supported proving systems
 */
export const PROVING_SYSTEMS = {
  GROTH16: 'groth16',
  PLONK: 'plonk'
};

/**
 * Supported hash functions
 */
export const HASH_FUNCTIONS = {
  POSEIDON: 'poseidon',
  SHA256: 'sha256',
  KECCAK: 'keccak'
};

/**
 * Circuit categories
 */
export const CIRCUIT_CATEGORIES = {
  VOTING: 'voting',
  IDENTITY: 'identity', 
  FINANCE: 'finance',
  GAMES: 'games',
  UTILS: 'utils'
};

/**
 * Quick start helper function
 * @param {string} category - Circuit category
 * @param {string} circuit - Circuit name
 * @param {Object} options - Configuration options
 * @returns {Object} Configured prover instance
 */
export async function createProver(category, circuit, options = {}) {
  const { default: ZKTemplates } = await import('./templates.js');
  const zkTemplates = new ZKTemplates(options);
  return zkTemplates.createProver(category, circuit);
}

/**
 * Utility function to validate circuit inputs
 * @param {string} circuit - Circuit name
 * @param {Object} inputs - Circuit inputs
 * @returns {boolean} True if inputs are valid
 */
export async function validateInputs(circuit, inputs) {
  const { Validators } = await import('./validators.js');
  return Validators.validateCircuitInputs(circuit, inputs);
}

/**
 * Utility function to compile circuit
 * @param {string} circuitPath - Path to circuit file
 * @param {Object} options - Compilation options
 * @returns {Object} Compiled circuit artifacts
 */
export async function compileCircuit(circuitPath, options = {}) {
  const { CircuitCompiler } = await import('./compiler.js');
  const compiler = new CircuitCompiler(options);
  return compiler.compile(circuitPath);
}

/**
 * Utility function to generate proving keys
 * @param {string} circuitName - Name of the circuit
 * @param {Object} options - Key generation options
 * @returns {Object} Generated keys
 */
export async function generateKeys(circuitName, options = {}) {
  const { KeyManager } = await import('./keys.js');
  const keyManager = new KeyManager(options);
  return keyManager.generateKeys(circuitName);
}