/**
 * @fileoverview Voting System Backend Example
 * @description Complete Express.js backend for ZK-based anonymous voting
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const winston = require('winston');
const rateLimit = require('express-rate-limit');
const { VotingProver } = require('../../js/voting.js');
const { MerkleTreeManager } = require('../../js/merkle.js');
const { CircuitUtils } = require('../../js/utils.js');

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Configure logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'voting-system' },
  transports: [
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' }),
    new winston.transports.Console({
      format: winston.format.simple()
    })
  ]
});

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Global state (in production, use proper database)
const votingState = {
  polls: new Map(),
  voters: new Map(),
  nullifiers: new Set(),
  merkleTree: null
};

// Initialize voting prover
let votingProver;

async function initializeServer() {
  try {
    votingProver = new VotingProver({
      buildPath: '../../build',
      provingSystem: 'groth16',
      logger
    });
    
    await votingProver.initialize();
    logger.info('Voting prover initialized successfully');
    
    // Initialize sample voters
    await initializeSampleVoters();
    
  } catch (error) {
    logger.error('Failed to initialize server:', error);
    process.exit(1);
  }
}

async function initializeSampleVoters() {
  // Sample voter secrets (in production, these would be securely generated)
  const voterSecrets = [
    'voter_secret_alice_123',
    'voter_secret_bob_456', 
    'voter_secret_charlie_789',
    'voter_secret_diana_012',
    'voter_secret_eve_345'
  ];
  
  // Create eligible voters merkle tree
  const voterTree = await votingProver.createVoterEligibilityTree(voterSecrets, 20);
  votingState.merkleTree = voterTree.tree;
  
  // Store voter information
  for (let i = 0; i < voterSecrets.length; i++) {
    const secret = voterSecrets[i];
    const proof = await votingProver.generateMerkleProof(voterTree.tree, secret);
    
    votingState.voters.set(secret, {
      id: i + 1,
      secret,
      merkleProof: proof,
      hasVoted: false
    });
  }
  
  logger.info(`Initialized ${voterSecrets.length} eligible voters`);
  logger.info(`Merkle tree root: ${voterTree.root}`);
}

// API Routes

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Get voting information
app.get('/api/voting/info', (req, res) => {
  try {
    const info = {
      merkleRoot: votingState.merkleTree?.root || null,
      totalVoters: votingState.voters.size,
      totalNullifiers: votingState.nullifiers.size,
      availablePolls: Array.from(votingState.polls.keys())
    };
    
    res.json(info);
  } catch (error) {
    logger.error('Error getting voting info:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create a new poll
app.post('/api/polls', async (req, res) => {
  try {
    const { title, description, options, endTime } = req.body;
    
    if (!title || !options || !Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ 
        error: 'Invalid poll data. Title and at least 2 options required.' 
      });
    }
    
    const pollId = `poll_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const poll = {
      id: pollId,
      title,
      description: description || '',
      options,
      votes: new Array(options.length).fill(0),
      createdAt: new Date().toISOString(),
      endTime: endTime || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24h default
      active: true,
      nullifiers: new Set()
    };
    
    votingState.polls.set(pollId, poll);
    
    logger.info(`Created new poll: ${pollId}`);
    res.status(201).json({ pollId, poll });
    
  } catch (error) {
    logger.error('Error creating poll:', error);
    res.status(500).json({ error: 'Failed to create poll' });
  }
});

// Get poll information
app.get('/api/polls/:pollId', (req, res) => {
  try {
    const { pollId } = req.params;
    const poll = votingState.polls.get(pollId);
    
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found' });
    }
    
    // Return poll without sensitive data
    const publicPoll = {
      ...poll,
      nullifiers: undefined // Don't expose nullifiers
    };
    
    res.json(publicPoll);
  } catch (error) {
    logger.error('Error getting poll:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Generate voting proof
app.post('/api/voting/proof', async (req, res) => {
  try {
    const { 
      voterSecret,
      pollId,
      voteChoice,
      nullifierSecret
    } = req.body;
    
    // Validate inputs
    if (!voterSecret || !pollId || voteChoice === undefined || !nullifierSecret) {
      return res.status(400).json({ 
        error: 'Missing required fields: voterSecret, pollId, voteChoice, nullifierSecret' 
      });
    }
    
    // Check if voter exists
    const voter = votingState.voters.get(voterSecret);
    if (!voter) {
      return res.status(403).json({ error: 'Voter not authorized' });
    }
    
    // Check if poll exists and is active
    const poll = votingState.polls.get(pollId);
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found' });
    }
    
    if (!poll.active || new Date() > new Date(poll.endTime)) {
      return res.status(400).json({ error: 'Poll is not active' });
    }
    
    // Validate vote choice
    if (voteChoice < 0 || voteChoice >= poll.options.length) {
      return res.status(400).json({ error: 'Invalid vote choice' });
    }
    
    // Generate proof
    const voteSalt = CircuitUtils.randomSalt();
    
    const proofInputs = {
      voteChoice,
      identitySecret: voterSecret,
      nullifierSecret,
      voteSalt,
      merklePath: voter.merkleProof.pathElements,
      merkleIndices: voter.merkleProof.pathIndices,
      merkleRoot: votingState.merkleTree.root,
      pollId
    };
    
    logger.info(`Generating proof for voter in poll ${pollId}`);
    const startTime = Date.now();
    
    const proof = await votingProver.generateAnonymousVoteProof(proofInputs);
    
    const proofTime = Date.now() - startTime;
    logger.info(`Proof generated in ${proofTime}ms`);
    
    res.json({
      proof,
      proofGenerationTime: proofTime,
      pollId,
      voteChoice
    });
    
  } catch (error) {
    logger.error('Error generating proof:', error);
    res.status(500).json({ error: 'Failed to generate proof' });
  }
});

// Submit vote with proof
app.post('/api/voting/vote', async (req, res) => {
  try {
    const {
      pollId,
      proof,
      publicSignals,
      voteChoice
    } = req.body;
    
    // Validate inputs
    if (!pollId || !proof || !publicSignals || voteChoice === undefined) {
      return res.status(400).json({ 
        error: 'Missing required fields: pollId, proof, publicSignals, voteChoice' 
      });
    }
    
    // Check if poll exists and is active
    const poll = votingState.polls.get(pollId);
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found' });
    }
    
    if (!poll.active || new Date() > new Date(poll.endTime)) {
      return res.status(400).json({ error: 'Poll is not active' });
    }
    
    // Extract nullifier from public signals
    const nullifierHash = publicSignals[0];
    
    // Check for double voting
    if (poll.nullifiers.has(nullifierHash)) {
      return res.status(409).json({ error: 'Vote already cast (nullifier used)' });
    }
    
    // Verify proof
    logger.info(`Verifying proof for poll ${pollId}`);
    const isValid = await votingProver.verifyProof(
      proof, 
      publicSignals, 
      'anonymous_voting'
    );
    
    if (!isValid) {
      return res.status(400).json({ error: 'Invalid proof' });
    }
    
    // Record vote
    poll.votes[voteChoice]++;
    poll.nullifiers.add(nullifierHash);
    
    logger.info(`Vote recorded for poll ${pollId}, choice ${voteChoice}`);
    
    res.json({
      success: true,
      message: 'Vote recorded successfully',
      pollId,
      totalVotes: poll.votes.reduce((sum, count) => sum + count, 0)
    });
    
  } catch (error) {
    logger.error('Error submitting vote:', error);
    res.status(500).json({ error: 'Failed to submit vote' });
  }
});

// Get poll results
app.get('/api/polls/:pollId/results', (req, res) => {
  try {
    const { pollId } = req.params;
    const poll = votingState.polls.get(pollId);
    
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found' });
    }
    
    const totalVotes = poll.votes.reduce((sum, count) => sum + count, 0);
    
    const results = {
      pollId: poll.id,
      title: poll.title,
      options: poll.options.map((option, index) => ({
        text: option,
        votes: poll.votes[index],
        percentage: totalVotes > 0 ? ((poll.votes[index] / totalVotes) * 100).toFixed(2) : 0
      })),
      totalVotes,
      active: poll.active,
      endTime: poll.endTime
    };
    
    res.json(results);
  } catch (error) {
    logger.error('Error getting results:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// End poll
app.post('/api/polls/:pollId/end', (req, res) => {
  try {
    const { pollId } = req.params;
    const poll = votingState.polls.get(pollId);
    
    if (!poll) {
      return res.status(404).json({ error: 'Poll not found' });
    }
    
    poll.active = false;
    poll.endTime = new Date().toISOString();
    
    logger.info(`Poll ${pollId} ended`);
    res.json({ message: 'Poll ended successfully', pollId });
    
  } catch (error) {
    logger.error('Error ending poll:', error);
    res.status(500).json({ error: 'Failed to end poll' });
  }
});

// Get voter information (for testing)
app.get('/api/voters/:voterSecret', (req, res) => {
  try {
    const { voterSecret } = req.params;
    const voter = votingState.voters.get(voterSecret);
    
    if (!voter) {
      return res.status(404).json({ error: 'Voter not found' });
    }
    
    res.json({
      id: voter.id,
      hasVoted: voter.hasVoted,
      merkleProof: voter.merkleProof
    });
  } catch (error) {
    logger.error('Error getting voter info:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  logger.error('Unhandled error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Start server
async function startServer() {
  await initializeServer();
  
  app.listen(PORT, () => {
    logger.info(`🗳️  Voting System Backend running on port ${PORT}`);
    logger.info(`🔗 API endpoints available at http://localhost:${PORT}/api`);
    logger.info('📚 Available endpoints:');
    logger.info('   GET  /api/health');
    logger.info('   GET  /api/voting/info');
    logger.info('   POST /api/polls');
    logger.info('   GET  /api/polls/:pollId');
    logger.info('   POST /api/voting/proof');
    logger.info('   POST /api/voting/vote');
    logger.info('   GET  /api/polls/:pollId/results');
  });
}

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

// Start the server
startServer().catch(error => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});

module.exports = app;