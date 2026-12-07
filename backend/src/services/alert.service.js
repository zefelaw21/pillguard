const prisma = require('../config/database');
const { emitToPharmacy, emitToAdmin } = require('./socket.service');

/**
 * Create an alert and emit it in real-time.
 * Avoids duplicates by checking for unread same-type alerts for the same medicine+pharmacy.
 */
const createAlert = async ({
  userId = null,
  pharmacyId = null,
  medicineId = null,
  type,
  priority,
  title,
  message,
  metadata = null,
}) => {
  // Duplicate check — don't re-create same unread alert
  const existing = await prisma.alert.findFirst({
    where: {
      pharmacyId,
      medicineId,
      type,
      isRead: false,
      isDismissed: false,
      createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) }, // within last 6 hours
    },
  });
  if (existing) return existing;

  const alert = await prisma.alert.create({
    data: { userId, pharmacyId, medicineId, type, priority, title, message, metadata },
  });

  // Real-time push
  if (pharmacyId) {
    emitToPharmacy(pharmacyId, 'alert:new', alert);
  }
  emitToAdmin('alert:new', alert);

  return alert;
};

module.exports = { createAlert };
