#!/usr/bin/env node

/**
 * @fileoverview ZK Templates CLI
 * @description Command line interface for Ethereum ZK Templates
 */

const { Command } = require('commander');
const fs = require('fs');
const path = require('path');
const inquirer = require('inquirer');
const { VotingProver } = require('./voting.js');
const { CircuitCompiler } = require('./compiler.js');
const { KeyManager } = require('./keys.js');
const { VERSION } = require('./index.js');

const program = new Command();

// Configure CLI
program
  .name('zk-templates')
  .description('Ethereum ZK Templates - Production-ready ZK circuit library')
  .version(VERSION);

// Colors for output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

function colorize(text, color) {
  return `${colors[color] || colors.reset}${text}${colors.reset}`;
}

function log(message, color = 'reset') {
  console.log(colorize(message, color));
}

// Initialize command
program
  .command('init')
  .description('Initialize a new ZK Templates project')
  .option('-d, --directory <dir>', 'Project directory', '.')
  .option('-t, --template <template>', 'Project template (basic, voting, identity)', 'basic')
  .action(async (options) => {
    log('\n🚀 Initializing ZK Templates project...', 'cyan');
    
    const projectDir = path.resolve(options.directory);
    
    // Create project structure
    const dirs = [
      'circuits',
      'contracts', 
      'scripts',
      'test',
      'build'
    ];
    
    for (const dir of dirs) {
      const dirPath = path.join(projectDir, dir);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
        log(`📁 Created ${dir}/`, 'green');
      }
    }
    
    // Create basic package.json if it doesn't exist
    const packagePath = path.join(projectDir, 'package.json');
    if (!fs.existsSync(packagePath)) {
      const packageContent = {
        name: path.basename(projectDir),
        version: '1.0.0',
        description: 'ZK Templates project',
        scripts: {
          'compile-circuits': 'zk-templates compile',
          'generate-keys': 'zk-templates keys',
          'test': 'zk-templates test'
        },
        dependencies: {
          'ethereum-zk-templates': `^${VERSION}`
        }
      };
      
      fs.writeFileSync(packagePath, JSON.stringify(packageContent, null, 2));
      log('📄 Created package.json', 'green');
    }
    
    log('\n✅ Project initialized successfully!', 'green');
    log(`\nNext steps:`, 'blue');
    log(`  cd ${path.relative(process.cwd(), projectDir)}`, 'yellow');
    log(`  npm install`, 'yellow');
    log(`  zk-templates compile`, 'yellow');
  });

// Compile command
program
  .command('compile')
  .description('Compile all circuits')
  .option('-c, --circuit <circuit>', 'Compile specific circuit')
  .option('-o, --output <dir>', 'Output directory', './build')
  .action(async (options) => {
    log('\n🔧 Compiling circuits...', 'cyan');
    
    try {
      const { CircuitCompiler } = require('../scripts/compile-circuits.js');
      const compiler = new CircuitCompiler();
      await compiler.compile();
    } catch (error) {
      log(`❌ Compilation failed: ${error.message}`, 'red');
      process.exit(1);
    }
  });

// Generate keys command
program
  .command('keys')
  .description('Generate proving and verification keys')
  .option('-c, --circuit <circuit>', 'Generate keys for specific circuit')
  .option('-s, --system <system>', 'Proving system (groth16, plonk)', 'groth16')
  .action(async (options) => {
    log('\n🔑 Generating cryptographic keys...', 'cyan');
    
    try {
      const keyManager = new KeyManager({
        provingSystem: options.system
      });
      
      if (options.circuit) {
        await keyManager.generateKeys(options.circuit);
        log(`✅ Generated keys for ${options.circuit}`, 'green');
      } else {
        // Generate keys for all compiled circuits
        const buildDir = './build';
        const circuits = await findCompiledCircuits(buildDir);
        
        for (const circuit of circuits) {
          log(`⚙️  Generating keys for ${circuit}...`, 'yellow');
          await keyManager.generateKeys(circuit);
          log(`✅ Generated keys for ${circuit}`, 'green');
        }
      }
    } catch (error) {
      log(`❌ Key generation failed: ${error.message}`, 'red');
      process.exit(1);
    }
  });

// Generate proof command  
program
  .command('prove')
  .description('Generate a zero-knowledge proof')
  .requiredOption('-c, --circuit <circuit>', 'Circuit name')
  .requiredOption('-i, --input <file>', 'Input JSON file')
  .option('-o, --output <file>', 'Output proof file')
  .option('-s, --system <system>', 'Proving system (groth16, plonk)', 'groth16')
  .action(async (options) => {
    log('\n🔐 Generating zero-knowledge proof...', 'cyan');
    
    try {
      // Read input file
      if (!fs.existsSync(options.input)) {
        throw new Error(`Input file not found: ${options.input}`);
      }
      
      const inputData = JSON.parse(fs.readFileSync(options.input, 'utf8'));
      log(`📄 Loaded inputs from ${options.input}`, 'blue');
      
      // Generate proof based on circuit category
      let prover;
      let proof;
      
      if (options.circuit.includes('voting')) {
        prover = new VotingProver({
          provingSystem: options.system
        });
        await prover.initialize([options.circuit.replace(/^voting_/, '')]);
        
        if (options.circuit === 'voting_anonymous') {
          proof = await prover.generateAnonymousVoteProof(inputData);
        } else if (options.circuit === 'voting_weighted') {
          proof = await prover.generateWeightedVoteProof(inputData);
        } else if (options.circuit === 'voting_quadratic') {
          proof = await prover.generateQuadraticVoteProof(inputData);
        }
      } else {
        throw new Error(`Unsupported circuit: ${options.circuit}`);
      }
      
      log('✅ Proof generated successfully!', 'green');
      
      // Save proof
      const outputFile = options.output || `${options.circuit}_proof.json`;
      fs.writeFileSync(outputFile, JSON.stringify(proof, null, 2));
      log(`💾 Proof saved to ${outputFile}`, 'blue');
      
      // Print proof info
      log('\n📊 Proof Information:', 'cyan');
      log(`Circuit: ${proof.metadata.circuit}`, 'blue');
      log(`Proving System: ${proof.metadata.provingSystem}`, 'blue');
      log(`Timestamp: ${new Date(proof.metadata.timestamp)}`, 'blue');
      
    } catch (error) {
      log(`❌ Proof generation failed: ${error.message}`, 'red');
      process.exit(1);
    }
  });

// Verify proof command
program
  .command('verify')
  .description('Verify a zero-knowledge proof')
  .requiredOption('-p, --proof <file>', 'Proof JSON file')
  .requiredOption('-c, --circuit <circuit>', 'Circuit name')
  .option('-s, --system <system>', 'Proving system (groth16, plonk)', 'groth16')
  .action(async (options) => {
    log('\n🔍 Verifying zero-knowledge proof...', 'cyan');
    
    try {
      // Read proof file
      if (!fs.existsSync(options.proof)) {
        throw new Error(`Proof file not found: ${options.proof}`);
      }
      
      const proofData = JSON.parse(fs.readFileSync(options.proof, 'utf8'));
      log(`📄 Loaded proof from ${options.proof}`, 'blue');
      
      // Verify proof based on circuit category
      let prover;
      let isValid;
      
      if (options.circuit.includes('voting')) {
        prover = new VotingProver({
          provingSystem: options.system
        });
        await prover.initialize([options.circuit.replace(/^voting_/, '')]);
        
        isValid = await prover.verifyProof(
          proofData.proof,
          proofData.publicSignals,
          options.circuit.replace(/^voting_/, '')
        );
      } else {
        throw new Error(`Unsupported circuit: ${options.circuit}`);
      }
      
      if (isValid) {
        log('✅ Proof is VALID', 'green');
      } else {
        log('❌ Proof is INVALID', 'red');
        process.exit(1);
      }
      
    } catch (error) {
      log(`❌ Verification failed: ${error.message}`, 'red');
      process.exit(1);
    }
  });

// Interactive setup command
program
  .command('setup')
  .description('Interactive project setup wizard')
  .action(async () => {
    log('\n🧙‍♂️ ZK Templates Setup Wizard', 'cyan');
    
    const answers = await inquirer.prompt([
      {
        type: 'list',
        name: 'projectType',
        message: 'What type of project are you building?',
        choices: [
          'Voting System',
          'Identity Verification',
          'Private Finance',
          'Gaming Application',
          'Custom'
        ]
      },
      {
        type: 'checkbox',
        name: 'circuits',
        message: 'Which circuits do you need?',
        choices: [
          'Anonymous Voting',
          'Weighted Voting', 
          'Quadratic Voting',
          'Age Verification',
          'Membership Proof',
          'Private Transfer',
          'Range Proof'
        ]
      },
      {
        type: 'list',
        name: 'provingSystem',
        message: 'Which proving system?',
        choices: ['Groth16 (faster verification)', 'PLONK (universal setup)'],
        default: 'Groth16 (faster verification)'
      },
      {
        type: 'confirm',
        name: 'includeExamples',
        message: 'Include example implementations?',
        default: true
      }
    ]);
    
    log('\n⚙️  Setting up your project...', 'yellow');
    
    // Process answers and setup project
    const provingSystem = answers.provingSystem.includes('Groth16') ? 'groth16' : 'plonk';
    
    // Create configuration file
    const config = {
      projectType: answers.projectType,
      circuits: answers.circuits,
      provingSystem,
      includeExamples: answers.includeExamples,
      createdAt: new Date().toISOString()
    };
    
    fs.writeFileSync('zk-templates.config.json', JSON.stringify(config, null, 2));
    log('📄 Created zk-templates.config.json', 'green');
    
    log('\n✅ Setup completed!', 'green');
    log('\nNext steps:', 'blue');
    log('  zk-templates compile', 'yellow');
    log('  zk-templates keys', 'yellow');
  });

// Info command
program
  .command('info')
  .description('Display project and library information')
  .action(() => {
    log('\n📋 Ethereum ZK Templates Information', 'cyan');
    log('=' * 40, 'cyan');
    log(`Version: ${VERSION}`, 'blue');
    log(`Node.js: ${process.version}`, 'blue');
    log(`Platform: ${process.platform} ${process.arch}`, 'blue');
    
    // Check for project config
    if (fs.existsSync('zk-templates.config.json')) {
      const config = JSON.parse(fs.readFileSync('zk-templates.config.json', 'utf8'));
      log('\n📁 Project Configuration:', 'cyan');
      log(`Type: ${config.projectType}`, 'blue');
      log(`Proving System: ${config.provingSystem}`, 'blue');
      log(`Circuits: ${config.circuits.length}`, 'blue');
    }
    
    // Check for built circuits
    if (fs.existsSync('build')) {
      const buildFiles = fs.readdirSync('build', { recursive: true })
        .filter(file => file.endsWith('.wasm'));
      log(`\n🏗️  Built Circuits: ${buildFiles.length}`, 'blue');
    }
  });

// Utility functions
async function findCompiledCircuits(buildDir) {
  const circuits = [];
  
  if (!fs.existsSync(buildDir)) return circuits;
  
  const categories = fs.readdirSync(buildDir);
  for (const category of categories) {
    const categoryPath = path.join(buildDir, category);
    if (fs.statSync(categoryPath).isDirectory()) {
      const files = fs.readdirSync(categoryPath);
      for (const file of files) {
        if (file.endsWith('.wasm')) {
          circuits.push(path.join(category, path.basename(file, '.wasm')));
        }
      }
    }
  }
  
  return circuits;
}

// Error handling
process.on('unhandledRejection', (error) => {
  log(`❌ Unhandled promise rejection: ${error.message}`, 'red');
  process.exit(1);
});

// Parse CLI arguments
program.parse();

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}