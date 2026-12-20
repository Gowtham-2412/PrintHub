import AuditLog from '../models/auditLog.js';

export const recordAudit = async ({
  shopId = null,
  actorUserId = null,
  action,
  targetType = '',
  targetId = '',
  metadata = {},
  ip = '',
}) => {
  try {
    if (!action) return;
    await AuditLog.create({
      shopId,
      actorUserId,
      action,
      targetType,
      targetId: targetId ? String(targetId) : '',
      metadata,
      ip: ip ? String(ip).slice(0, 80) : '',
    });
  } catch (error) {
    // Audit failure must never break core workflow; avoid logging PII
    console.error('AuditLog write error:', error?.message || 'unknown');
  }
};
