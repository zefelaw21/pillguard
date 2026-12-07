const prisma = require('../config/database');

/**
 * Get the par level config for a specific pharmacy+medicine.
 * Returns null if not configured — callers must handle gracefully.
 */
const getParLevel = async (pharmacyId, medicineId) => {
  if (!pharmacyId || !medicineId) return null;
  return prisma.parLevel.findUnique({
    where: { pharmacyId_medicineId: { pharmacyId, medicineId } },
  });
};

/**
 * Get all par levels for a pharmacy, with medicine names.
 */
const getParLevelsForPharmacy = async (pharmacyId) => {
  return prisma.parLevel.findMany({
    where: { pharmacyId },
    include: { medicine: { select: { id: true, name: true, unit: true } } },
    orderBy: { medicine: { name: 'asc' } },
  });
};

/**
 * Upsert (create or update) a par level entry.
 */
const upsertParLevel = async (pharmacyId, medicineId, data) => {
  return prisma.parLevel.upsert({
    where: { pharmacyId_medicineId: { pharmacyId, medicineId } },
    update: data,
    create: { pharmacyId, medicineId, ...data },
  });
};

/**
 * Calculate the reorder point for a medicine at a pharmacy.
 *
 * Reorder point = safety stock (minQuantity) + (avgDailySales × leadTimeDays)
 *
 * This is the stock level at which a new order MUST be placed so it
 * arrives before the safety stock is consumed.
 *
 * Example:
 *   avgDailySales = 20 units/day
 *   leadTimeDays  = 5 days
 *   minQuantity   = 50 units (safety stock)
 *   → reorderPoint = 50 + (20 × 5) = 150 units
 *   → Place an order when stock drops to 150, not when it hits 0.
 */
const calculateReorderPoint = (avgDailySales, parLevel) => {
  if (!parLevel) {
    // No par level configured — fall back to system default
    const defaultLeadTime = parseInt(process.env.DEFAULT_LEAD_TIME_DAYS) || 3;
    const defaultSafetyDays = parseInt(process.env.MIN_RESERVE_DAYS) || 14;
    return Math.ceil(avgDailySales * (defaultLeadTime + defaultSafetyDays));
  }

  const reorderPoint = parLevel.minQuantity + Math.ceil(avgDailySales * parLevel.leadTimeDays);
  return reorderPoint;
};

/**
 * Check if current stock has crossed the reorder point.
 * Returns an object describing the situation.
 */
const checkReorderStatus = (currentStock, avgDailySales, parLevel) => {
  const reorderPoint = calculateReorderPoint(avgDailySales, parLevel);
  const minQuantity = parLevel?.minQuantity ?? 0;
  const leadTimeDays = parLevel?.leadTimeDays ?? (parseInt(process.env.DEFAULT_LEAD_TIME_DAYS) || 3);

  // Days of stock remaining above the safety stock level
  const usableStock = Math.max(0, currentStock - minQuantity);
  const daysUntilReorder = avgDailySales > 0
    ? Math.floor(usableStock / avgDailySales)
    : Infinity;

  return {
    reorderPoint,
    minQuantity,
    leadTimeDays,
    currentStock,
    needsReorder: currentStock <= reorderPoint,
    belowSafetyStock: currentStock <= minQuantity,
    daysUntilReorder: isFinite(daysUntilReorder) ? daysUntilReorder : null,
    suggestedOrderQty: parLevel?.reorderQuantity ?? null,
    // How urgent: how many days until we breach safety stock
    urgencyDays: avgDailySales > 0
      ? Math.floor((currentStock - minQuantity) / avgDailySales)
      : null,
  };
};

module.exports = { getParLevel, getParLevelsForPharmacy, upsertParLevel, calculateReorderPoint, checkReorderStatus };
