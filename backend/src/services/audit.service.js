const prisma = require('../config/database');

const auditLog = async (userId, action, entity, entityId, oldValues = null, newValues = null) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId: userId || null,
        action,
        entity,
        entityId: entityId || null,
        oldValues: oldValues ? oldValues : undefined,
        newValues: newValues ? newValues : undefined,
      },
    });
  } catch (err) {
    // Audit failures must NOT crash the main operation
    console.error('Audit log failed:', err.message);
  }
};

module.exports = { auditLog };
