import mongoose from 'mongoose';
import { validateDatabaseEnv } from './env.js';

const READY_STATE_LABELS = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

let listenersRegistered = false;

export const sanitizeMongoError = (error) => {
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown error');
  return rawMessage.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, 'mongodb://<redacted>');
};

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log('MongoDB connection established.');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });

  mongoose.connection.on('error', (error) => {
    console.error(`MongoDB connection error: ${sanitizeMongoError(error)}`);
  });
};

export const getDatabaseStatus = () => {
  const readyState = mongoose.connection.readyState;
  const status = READY_STATE_LABELS[readyState] || 'disconnected';
  return {
    status,
    connected: readyState === 1,
  };
};

export const connectDatabase = async ({
  uri,
  dbName,
  connector = (targetUri, options) => mongoose.connect(targetUri, options),
} = {}) => {
  const validated = validateDatabaseEnv({ uri, dbName });
  registerConnectionListeners();

  try {
    await connector(validated.uri, {
      dbName: validated.dbName,
      serverSelectionTimeoutMS: 5000,
    });
    return mongoose.connection;
  } catch (error) {
    const safeMessage = sanitizeMongoError(error);
    console.error(`Failed to connect to MongoDB: ${safeMessage}`);
    throw new Error(`Database connection failed: ${safeMessage}`);
  }
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
};
