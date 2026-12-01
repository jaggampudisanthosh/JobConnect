import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env, validateProductionEnv } from './config/env.js';
import { backgroundSchedulerService } from './services/backgroundSchedulerService.js';
import { jobDeadlineService } from './services/jobDeadlineService.js';
import { realtimeService } from './services/realtimeService.js';

const startServer = async () => {
  if (env.isProduction) {
    validateProductionEnv();
  }

  let stopScheduler = null;

  if (env.mongodbUri) {
    await connectDatabase();
    await jobDeadlineService.closeExpiredJobs().catch((err) => {
      console.warn('Initial deadline sweep skipped:', err.message);
    });
    if (env.enableBackgroundScheduler) {
      stopScheduler = backgroundSchedulerService.startScheduler({
        intervalMs: env.schedulerIntervalMs,
      });
    }
  } else {
    console.warn('MONGODB_URI is not configured. Starting API in database-disconnected mode.');
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`JobConnect API listening on port ${env.port} (${env.nodeEnv})`);
  });
  realtimeService.attachToServer(server);

  const shutdown = (signal) => {
    console.log(`${signal} received. Closing HTTP server...`);
    stopScheduler?.();
    void realtimeService.close().finally(() => {
      server.close(async () => {
        try {
          await disconnectDatabase();
          console.log('HTTP server and database connections closed.');
          process.exit(0);
        } catch (error) {
          console.error('Error during shutdown:', error.message);
          process.exit(1);
        }
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
