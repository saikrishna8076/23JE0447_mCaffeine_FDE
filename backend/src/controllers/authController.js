import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { loginSchema } from '../validators/poValidator.js';

export async function login(req, res, next) {
  try {
    const parsed = loginSchema.parse(req.body);
    const identifier = (parsed.identifier || parsed.username || parsed.email || '').trim().toLowerCase();

    const { rows } = await query(
      `SELECT id, email, username, password_hash, roles, created_at
       FROM users
       WHERE LOWER(username) = $1 OR LOWER(email) = $1
       LIMIT 1`,
      [identifier]
    );

    if (rows.length === 0) {
      logger.warn('Failed login attempt for unknown identifier', { identifier });
      throw new AppError(401, 'Invalid username/email or password.', 'INVALID_CREDENTIALS');
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(parsed.password, user.password_hash);
    if (!passwordMatches) {
      logger.warn('Failed login attempt with invalid password', { username: user.username });
      throw new AppError(401, 'Invalid username/email or password.', 'INVALID_CREDENTIALS');
    }

    const token = jwt.sign(
      {
        sub: user.id,
        username: user.username
      },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    logger.info('User logged in', { userId: user.id, username: user.username });

    res.status(200).json({
      token,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        roles: Array.isArray(user.roles) ? user.roles.map((r) => r.toLowerCase()) : []
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res) {
  logger.info('User logged out', { userId: req.user?.id, username: req.user?.username });
  res.status(200).json({ message: 'Logged out successfully.' });
}

export async function me(req, res) {
  res.status(200).json({ user: req.user });
}
