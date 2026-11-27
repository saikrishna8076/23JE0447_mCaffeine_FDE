import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { AppError } from '../utils/errors.js';

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'Authentication required. Please log in.', 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError(401, 'Authentication token is missing.', 'UNAUTHORIZED');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch {
      throw new AppError(401, 'Invalid or expired authentication token.', 'INVALID_TOKEN');
    }

    if (!decoded?.sub) {
      throw new AppError(401, 'Invalid authentication token payload.', 'INVALID_TOKEN');
    }

    // Always resolve roles and user identity from PostgreSQL, never trust client/JWT role claims alone
    const { rows } = await query(
      `SELECT id, email, username, roles, created_at
       FROM users
       WHERE id = $1`,
      [decoded.sub]
    );

    if (rows.length === 0) {
      throw new AppError(401, 'Authenticated user no longer exists.', 'USER_NOT_FOUND');
    }

    const user = rows[0];
    req.user = {
      id: user.id,
      email: user.email,
      username: user.username,
      roles: Array.isArray(user.roles) ? user.roles.map((r) => String(r).toLowerCase()) : [],
      created_at: user.created_at
    };

    next();
  } catch (err) {
    next(err);
  }
}
