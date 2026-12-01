import mongoose from 'mongoose';
import { AdminLog } from '../models/AdminLog.js';
import { AuditLog } from '../models/AuditLog.js';

export const createAuditService = ({
  AuditLogModel = AuditLog,
  AdminLogModel = AdminLog,
} = {}) => {
  const recordAudit = async (
    {
      actorId,
      actorRole,
      action,
      resourceType,
      resourceId,
      companyId,
      outcome = 'success',
      metadata,
      ipAddress,
    },
    dbSession = null,
  ) => {
    if (mongoose.connection.readyState !== 1 && AuditLogModel === AuditLog) {
      return null;
    }
    const opts = dbSession ? { session: dbSession } : {};
    const [created] = await AuditLogModel.create(
      [
        {
          actorId,
          actorRole,
          action,
          resourceType,
          resourceId,
          companyId,
          outcome,
          metadata,
          ipAddress,
        },
      ],
      opts,
    );
    return created;
  };

  const recordAdminAction = async (
    {
      adminId,
      action,
      targetType,
      targetId,
      reason,
      previousState,
      newState,
      ipAddress,
      userAgent,
      companyId,
    },
    dbSession = null,
  ) => {
    const opts = dbSession ? { session: dbSession } : {};
    let adminLog = null;
    if (mongoose.connection.readyState === 1 || AdminLogModel !== AdminLog) {
      const [created] = await AdminLogModel.create(
        [
          {
            adminId,
            action,
            targetType,
            targetId,
            reason,
            previousState,
            newState,
            ipAddress,
            userAgent,
          },
        ],
        opts,
      );
      adminLog = created;
    }

    await recordAudit(
      {
        actorId: adminId,
        actorRole: 'admin',
        action,
        resourceType: targetType,
        resourceId: targetId,
        companyId,
        outcome: 'success',
        metadata: { reason, previousState, newState },
        ipAddress,
      },
      dbSession,
    );

    return adminLog;
  };

  return {
    recordAudit,
    recordAdminAction,
  };
};

export const auditService = createAuditService();
