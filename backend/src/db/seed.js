import bcrypt from 'bcryptjs';
import { closePool, withTransaction } from './pool.js';
import { logger } from '../utils/logger.js';

export const DEMO_USERS = [
  {
    username: 'creator1',
    email: 'creator1@pepbrands.in',
    password: process.env.SEED_CREATOR1_PASSWORD || 'Mcaffeine@Creator1',
    roles: ['creator']
  },
  {
    username: 'creator2',
    email: 'creator2@pepbrands.in',
    password: process.env.SEED_CREATOR2_PASSWORD || 'Mcaffeine@Creator2',
    roles: ['creator']
  },
  {
    username: 'approver1',
    email: 'approver1@pepbrands.in',
    password: process.env.SEED_APPROVER1_PASSWORD || 'Mcaffeine@Approver1',
    roles: ['approver']
  },
  {
    username: 'lead1',
    email: 'lead1@pepbrands.in',
    password: process.env.SEED_LEAD1_PASSWORD || 'Mcaffeine@Lead1',
    roles: ['creator', 'approver']
  }
];

export async function seedUsers(dbClient) {
  for (const user of DEMO_USERS) {
    const passwordHash = await bcrypt.hash(user.password, 10);
    await dbClient.query(
      `INSERT INTO users (email, username, password_hash, roles)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE
         SET email = EXCLUDED.email,
             password_hash = EXCLUDED.password_hash,
             roles = EXCLUDED.roles`,
      [user.email, user.username, passwordHash, user.roles]
    );
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectRun) {
  withTransaction(async (client) => {
    await seedUsers(client);
  })
    .then(() => {
      logger.info('Demo users seeded successfully', {
        users: DEMO_USERS.map((u) => ({ username: u.username, roles: u.roles }))
      });
    })
    .catch((err) => {
      logger.error('Failed to seed demo users', { error: err.message });
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
