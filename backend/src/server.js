require('dotenv').config();
const http = require('http');
const { Server: SocketIOServer } = require('socket.io');

const app = require('./app');
const logger = require('./utils/logger');
const prisma = require('./config/database');
const { initSocketIO } = require('./services/socket.service');
const { startCronJobs } = require('./jobs/scheduler');

const PORT = process.env.PORT || 5000;

const httpServer = http.createServer(app);

// ── Socket.IO ──────────────────────────────────────────────────
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

initSocketIO(io);

// ── Start server ───────────────────────────────────────────────
const start = async () => {
  try {
    await prisma.$connect();
    logger.info('✅ Database connected');

    startCronJobs();
    logger.info('✅ Cron jobs started');

    httpServer.listen(PORT, () => {
      logger.info(`✅ Server running on http://localhost:${PORT}`);
      logger.info(`   Environment: ${process.env.NODE_ENV}`);
    });
  } catch (err) {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  }
};

start();

// Graceful shutdown
const shutdown = async (signal) => {
  logger.info(`${signal} received. Shutting down gracefully...`);
  await prisma.$disconnect();
  httpServer.close(() => {
    logger.info('HTTP server closed.');
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
