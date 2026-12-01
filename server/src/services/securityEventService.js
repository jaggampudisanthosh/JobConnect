import mongoose from 'mongoose';
import { SecurityEvent } from '../models/SecurityEvent.js';

export const logSecurityEvent = async ({
  eventType,
  severity = 'medium',
  userId,
  ipAddress,
  userAgent,
  route,
  details,
  SecurityEventModel = SecurityEvent,
}) => {
  try {
    if (mongoose.connection.readyState !== 1 && SecurityEventModel === SecurityEvent) {
      return null;
    }
    return await SecurityEventModel.create({
      eventType,
      severity,
      userId,
      ipAddress,
      userAgent,
      route,
      details,
    });
  } catch (error) {
    console.warn(`SecurityEvent logging skipped: ${error.message}`);
    return null;
  }
};
