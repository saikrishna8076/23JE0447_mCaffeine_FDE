import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import pdfRoutes from './routes/pdfRoutes.js';
import poRoutes from './routes/poRoutes.js';
import { AppError } from './utils/errors.js';
import { logger } from './utils/logger.js';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (curl, health probes, Supertest) with no Origin header
      if (!origin) return callback(null, true);
      if (env.CORS_ORIGINS.includes('*') || env.CORS_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError(403, 'Origin not allowed by CORS policy.', 'CORS_FORBIDDEN'));
    },
    credentials: true
  })
);

app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('HTTP request completed', {
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - start
    });
  });
  next();
});

app.use('/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/pos', poRoutes);
app.use('/api/pdf', pdfRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
