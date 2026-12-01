import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';
import { AuthSession } from '../models/AuthSession.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/jwt.js';

export const parseHandshakeCookies = (cookieHeader = '') => {
  const jar = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return jar;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    try {
      jar[key] = decodeURIComponent(rawVal);
    } catch {
      jar[key] = rawVal;
    }
  }
  return jar;
};

export const createRealtimeService = ({
  UserModel = User,
  SessionModel = AuthSession,
  allowedOrigins = env.allowedOrigins,
  accessCookieName = env.accessCookieName,
} = {}) => {
  let io = null;

  const authenticateSocket = async (socket, next) => {
    try {
      const cookies = parseHandshakeCookies(socket.handshake.headers?.cookie || '');
      const token = cookies[accessCookieName];
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const payload = verifyAccessToken(token);
      const [user, session] = await Promise.all([
        UserModel.findById(payload.sub).select('name email role accountStatus isEmailVerified'),
        SessionModel.findById(payload.sid).select('userId revokedAt expiresAt'),
      ]);

      if (!user || user.accountStatus === 'suspended' || !user.isEmailVerified) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      if (
        !session ||
        String(session.userId) !== String(user._id) ||
        session.revokedAt ||
        session.expiresAt <= new Date()
      ) {
        next(new Error('SESSION_REVOKED'));
        return;
      }

      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      socket.data.sessionId = String(session._id);
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  };

  const attachToServer = (httpServer) => {
    io = new SocketIOServer(httpServer, {
      cors: {
        origin: allowedOrigins,
        credentials: true,
      },
      path: '/socket.io',
    });

    io.use(authenticateSocket);

    io.on('connection', (socket) => {
      const ownRoom = `user:${socket.data.userId}`;
      socket.join(ownRoom);

      // Never allow clients to join other users' rooms
      socket.on('room:join', (_requestedRoom, ack) => {
        if (typeof ack === 'function') {
          ack({ ok: false, code: 'FORBIDDEN' });
        }
      });
    });

    return io;
  };

  const emitToUser = (userId, eventName, payload) => {
    if (!io || !userId) return false;
    try {
      io.to(`user:${String(userId)}`).emit(eventName, payload);
      return true;
    } catch {
      return false;
    }
  };

  const getIo = () => io;

  const close = () =>
    new Promise((resolve) => {
      if (!io) {
        resolve();
        return;
      }
      io.close(() => {
        io = null;
        resolve();
      });
    });

  return {
    attachToServer,
    authenticateSocket,
    emitToUser,
    getIo,
    close,
  };
};

export const realtimeService = createRealtimeService();
