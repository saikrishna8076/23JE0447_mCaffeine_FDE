import { checkDatabaseHealth } from '../db/pool.js';
import { logger } from '../utils/logger.js';

export async function healthCheck(req, res) {
  try {
    await checkDatabaseHealth();
    res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    logger.error('Health check failed: database unreachable', { error: err.message });
    res.status(503).json({
      status: 'error',
      database: 'unreachable',
      timestamp: new Date().toISOString()
    });
  }
}
