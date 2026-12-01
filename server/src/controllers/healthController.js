import { getDatabaseStatus } from '../config/database.js';
import { env } from '../config/env.js';

export const getHealth = (req, res) => {
  const resolveDbStatus = req.app.get('getDatabaseStatus') || getDatabaseStatus;
  const database = resolveDbStatus();

  res.status(200).json({
    success: true,
    status: database.connected ? 'ok' : 'degraded',
    api: 'available',
    service: 'JobConnect API',
    environment: env.nodeEnv,
    database: {
      status: database.status,
      connected: Boolean(database.connected),
    },
    timestamp: new Date().toISOString(),
  });
};
