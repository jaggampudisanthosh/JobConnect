import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import {
  connectDatabase,
  getDatabaseStatus,
  sanitizeMongoError,
} from '../src/config/database.js';
import { validateDatabaseEnv } from '../src/config/env.js';

describe('Database Configuration & Health Endpoint', () => {
  it('validates MONGODB_URI and MONGODB_DB_NAME without exposing secrets', () => {
    assert.throws(
      () => validateDatabaseEnv({ uri: '', dbName: 'jobconnect' }),
      /MONGODB_URI environment variable is missing/,
    );
    assert.throws(
      () => validateDatabaseEnv({ uri: 'http://invalid-host', dbName: 'jobconnect' }),
      /must start with mongodb:\/\//,
    );
    assert.throws(
      () => validateDatabaseEnv({ uri: 'mongodb+srv://cluster.example.net', dbName: '' }),
      /MONGODB_DB_NAME environment variable is missing/,
    );

    const valid = validateDatabaseEnv({
      uri: 'mongodb+srv://user:secret@cluster.example.net',
      dbName: 'jobconnect',
    });
    assert.equal(valid.dbName, 'jobconnect');
  });

  it('redacts connection strings and credentials when database connection fails', async () => {
    const rawError = new Error(
      'Authentication failed for mongodb+srv://adminUser:superSecretPass@cluster0.mongodb.net/jobconnect',
    );

    const sanitized = sanitizeMongoError(rawError);
    assert.equal(sanitized.includes('superSecretPass'), false);
    assert.equal(sanitized.includes('adminUser'), false);
    assert.ok(sanitized.includes('mongodb://<redacted>'));

    await assert.rejects(
      () =>
        connectDatabase({
          uri: 'mongodb+srv://adminUser:superSecretPass@cluster0.mongodb.net',
          dbName: 'jobconnect',
          connector: async () => {
            throw rawError;
          },
        }),
      (err) => {
        assert.equal(err.message.includes('superSecretPass'), false);
        assert.match(err.message, /Database connection failed/);
        return true;
      },
    );
  });

  it('reports disconnected database status before live connection', () => {
    const dbStatus = getDatabaseStatus();
    assert.equal(dbStatus.status, 'disconnected');
    assert.equal(dbStatus.connected, false);
  });

  it('GET /api/health distinguishes API availability and database connected vs disconnected states', async () => {
    const app = createApp();
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;

      // 1. Disconnected state (default)
      const disconnectedRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(disconnectedRes.status, 200);
      const disconnectedBody = await disconnectedRes.json();
      assert.equal(disconnectedBody.success, true);
      assert.equal(disconnectedBody.api, 'available');
      assert.equal(disconnectedBody.status, 'degraded');
      assert.deepEqual(disconnectedBody.database, { status: 'disconnected', connected: false });
      assert.equal('mongodbUri' in disconnectedBody, false);
      assert.equal('mongodbDbName' in disconnectedBody, false);

      // 2. Simulated connected state
      app.set('getDatabaseStatus', () => ({ status: 'connected', connected: true }));
      const connectedRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(connectedRes.status, 200);
      const connectedBody = await connectedRes.json();
      assert.equal(connectedBody.api, 'available');
      assert.equal(connectedBody.status, 'ok');
      assert.deepEqual(connectedBody.database, { status: 'connected', connected: true });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
