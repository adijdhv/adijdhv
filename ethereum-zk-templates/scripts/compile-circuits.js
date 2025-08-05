#!/usr/bin/env node

/**
 * @fileoverview Circuit Compilation Script
 * @description Compiles all Circom circuits to WASM and R1CS files
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const glob = require('glob');

// Configuration
const CIRCUITS_DIR = path.join(__dirname, '../circuits');
const BUILD_DIR = path.join(__dirname, '../build');
const CIRCOM_BINARY = 'circom';

// Colors for console output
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

class CircuitCompiler {
  constructor() {
    this.totalCircuits = 0;
    this.compiledCircuits = 0;
    this.failedCircuits = 0;
    this.startTime = Date.now();
  }

  log(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
  }

  async compile() {
    this.log('\n🔧 Ethereum ZK Templates - Circuit Compilation', 'cyan');
    this.log('=' * 50, 'cyan');

    // Create build directory structure
    await this.createBuildDirectories();

    // Find all circuit files
    const circuitFiles = await this.findCircuitFiles();
    this.totalCircuits = circuitFiles.length;

    this.log(`\n📁 Found ${this.totalCircuits} circuit files to compile`, 'blue');

    // Compile each circuit
    for (const circuitFile of circuitFiles) {
      await this.compileCircuit(circuitFile);
    }

    // Print summary
    this.printSummary();
  }

  async createBuildDirectories() {
    const dirs = [
      BUILD_DIR,
      path.join(BUILD_DIR, 'voting'),
      path.join(BUILD_DIR, 'identity'),
      path.join(BUILD_DIR, 'finance'),
      path.join(BUILD_DIR, 'games'),
      path.join(BUILD_DIR, 'utils')
    ];

    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        this.log(`📁 Created directory: ${dir}`, 'green');
      }
    }
  }

  async findCircuitFiles() {
    const pattern = path.join(CIRCUITS_DIR, '**/*.circom');
    return new Promise((resolve, reject) => {
      glob(pattern, (err, files) => {
        if (err) reject(err);
        else resolve(files);
      });
    });
  }

  async compileCircuit(circuitFile) {
    const relativePath = path.relative(CIRCUITS_DIR, circuitFile);
    const category = path.dirname(relativePath);
    const filename = path.basename(circuitFile, '.circom');
    
    this.log(`\n⚙️  Compiling: ${relativePath}`, 'yellow');

    const outputDir = path.join(BUILD_DIR, category);
    const outputPath = path.join(outputDir, filename);

    try {
      // Compile to WASM and R1CS
      await this.runCircom(circuitFile, outputPath);
      
      // Verify output files exist
      const wasmFile = `${outputPath}.wasm`;
      const r1csFile = `${outputPath}.r1cs`;
      
      if (fs.existsSync(wasmFile) && fs.existsSync(r1csFile)) {
        this.log(`✅ Successfully compiled: ${relativePath}`, 'green');
        this.compiledCircuits++;
        
        // Print file sizes
        const wasmSize = this.formatFileSize(fs.statSync(wasmFile).size);
        const r1csSize = this.formatFileSize(fs.statSync(r1csFile).size);
        this.log(`   📦 WASM: ${wasmSize}, R1CS: ${r1csSize}`, 'blue');
      } else {
        throw new Error('Output files not generated');
      }
    } catch (error) {
      this.log(`❌ Failed to compile: ${relativePath}`, 'red');
      this.log(`   Error: ${error.message}`, 'red');
      this.failedCircuits++;
    }
  }

  async runCircom(inputFile, outputPath) {
    return new Promise((resolve, reject) => {
      const args = [
        inputFile,
        '--r1cs',
        '--wasm',
        '--sym',
        '--output', path.dirname(outputPath)
      ];

      const circom = spawn(CIRCOM_BINARY, args, {
        stdio: ['ignore', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';

      circom.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      circom.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      circom.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          reject(new Error(`Circom exited with code ${code}: ${stderr}`));
        }
      });

      circom.on('error', (error) => {
        reject(new Error(`Failed to spawn circom: ${error.message}`));
      });
    });
  }

  formatFileSize(bytes) {
    const sizes = ['B', 'KB', 'MB', 'GB'];
    if (bytes === 0) return '0 B';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${Math.round(bytes / Math.pow(1024, i) * 100) / 100} ${sizes[i]}`;
  }

  printSummary() {
    const duration = Date.now() - this.startTime;
    const durationStr = this.formatDuration(duration);

    this.log('\n📊 Compilation Summary', 'cyan');
    this.log('=' * 30, 'cyan');
    this.log(`Total circuits: ${this.totalCircuits}`, 'blue');
    this.log(`✅ Compiled: ${this.compiledCircuits}`, 'green');
    this.log(`❌ Failed: ${this.failedCircuits}`, this.failedCircuits > 0 ? 'red' : 'blue');
    this.log(`⏱️  Duration: ${durationStr}`, 'blue');

    if (this.failedCircuits > 0) {
      this.log(`\n⚠️  ${this.failedCircuits} circuits failed to compile. Check the errors above.`, 'yellow');
      process.exit(1);
    } else {
      this.log('\n🎉 All circuits compiled successfully!', 'green');
    }
  }

  formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
    return `${(ms / 60000).toFixed(2)}m`;
  }
}

// Error handling
process.on('unhandledRejection', (error) => {
  console.error('❌ Unhandled promise rejection:', error);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught exception:', error);
  process.exit(1);
});

// Main execution
async function main() {
  // Check if circom is installed
  try {
    await new Promise((resolve, reject) => {
      const circom = spawn(CIRCOM_BINARY, ['--version'], { stdio: 'pipe' });
      circom.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error('Circom not found'));
      });
      circom.on('error', reject);
    });
  } catch (error) {
    console.error('❌ Circom not found. Please install Circom first:');
    console.error('   npm install -g circom');
    console.error('   or visit: https://docs.circom.io/getting-started/installation/');
    process.exit(1);
  }

  const compiler = new CircuitCompiler();
  await compiler.compile();
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('❌ Compilation failed:', error);
    process.exit(1);
  });
}

module.exports = { CircuitCompiler };