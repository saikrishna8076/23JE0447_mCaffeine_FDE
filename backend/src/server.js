import app from './app.js';
import { env } from './config/env.js';
import { closePool } from './db/pool.js';
import { logger } from './utils/logger.js';

const server = app.listen(env.PORT, () => {
  logger.info('PO Management Backend started', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    corsOrigins: env.CORS_ORIGINS
  });
});

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
