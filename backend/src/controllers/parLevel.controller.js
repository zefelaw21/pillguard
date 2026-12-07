const prisma = require('../config/database');
const { success, created, notFound, forbidden, badRequest } = require('../utils/apiResponse');
const { getParLevelsForPharmacy, upsertParLevel } = require('../services/parLevel.service');
const { auditLog } = require('../services/audit.service');

/**
 * GET /api/par-levels?pharmacyId=
 * Returns all par level configs for a pharmacy.
 */
const getAll = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  if (!pharmacyId) {
    // Admin without a pharmacyId selected — return empty list, not an error
    return success(res, []);
  }
  const levels = await getParLevelsForPharmacy(pharmacyId);
  return success(res, levels);
};

/**
 * PUT /api/par-levels
 * Create or update a par level for a pharmacy+medicine combination.
 * Body: { pharmacyId, medicineId, minQuantity, reorderQuantity, leadTimeDays, autoApproveTransferUnder }
 */
const upsert = async (req, res) => {
  const {
    pharmacyId: bodyPharmacyId,
    medicineId,
    minQuantity,
    reorderQuantity,
    leadTimeDays = 3,
    autoApproveTransferUnder,
  } = req.body;

  const pharmacyId = req.user.role === 'ADMIN' ? bodyPharmacyId : req.user.pharmacyId;

  // Managers can only set par levels for their own pharmacy
  if (req.user.role === 'PHARMACY_MANAGER' && bodyPharmacyId && bodyPharmacyId !== req.user.pharmacyId) {
    return forbidden(res, 'Cannot set par levels for another pharmacy');
  }

  if (!pharmacyId) return badRequest(res, 'pharmacyId is required');
  if (minQuantity < 0) return badRequest(res, 'minQuantity cannot be negative');
  if (reorderQuantity <= 0) return badRequest(res, 'reorderQuantity must be greater than 0');
  if (leadTimeDays < 0) return badRequest(res, 'leadTimeDays cannot be negative');

  // Verify pharmacy and medicine exist
  const [pharmacy, medicine] = await Promise.all([
    prisma.pharmacy.findUnique({ where: { id: pharmacyId } }),
    prisma.medicine.findUnique({ where: { id: medicineId } }),
  ]);
  if (!pharmacy) return notFound(res, 'Pharmacy not found');
  if (!medicine) return notFound(res, 'Medicine not found');

  const parLevel = await upsertParLevel(pharmacyId, medicineId, {
    minQuantity,
    reorderQuantity,
    leadTimeDays,
    autoApproveTransferUnder: autoApproveTransferUnder ?? null,
  });

  await auditLog(req.user.id, 'UPSERT_PAR_LEVEL', 'ParLevel', parLevel.id, null, {
    pharmacyId, medicineId, minQuantity, reorderQuantity, leadTimeDays,
  });

  return success(res, parLevel, 'Par level saved successfully');
};

/**
 * DELETE /api/par-levels/:id
 */
const remove = async (req, res) => {
  const parLevel = await prisma.parLevel.findUnique({ where: { id: req.params.id } });
  if (!parLevel) return notFound(res, 'Par level not found');

  if (req.user.role === 'PHARMACY_MANAGER' && parLevel.pharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }

  await prisma.parLevel.delete({ where: { id: req.params.id } });
  return success(res, null, 'Par level removed');
};

/**
 * GET /api/par-levels/status?pharmacyId=
 * Returns all medicines with their current stock vs reorder point status.
 * This is the "reorder dashboard" — shows which medicines need attention NOW.
 */
const getReorderStatus = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  if (!pharmacyId) {
    // Admin without a specific pharmacy selected — return empty list
    return success(res, []);
  }

  const parLevels = await getParLevelsForPharmacy(pharmacyId);

  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);

  const statusList = await Promise.all(
    parLevels.map(async (pl) => {
      // Get current stock
      const batches = await prisma.medicineBatch.aggregate({
        where: {
          pharmacyId,
          medicineId: pl.medicineId,
          quantity: { gt: 0 },
          expiryDate: { gt: new Date() },
        },
        _sum: { quantity: true },
      });
      const currentStock = batches._sum.quantity || 0;

      // Get avg daily sales
      const salesRecords = await prisma.dailySale.findMany({
        where: { pharmacyId, medicineId: pl.medicineId, saleDate: { gte: thirtyAgo } },
        select: { quantity: true },
      });
      const totalSold = salesRecords.reduce((s, r) => s + r.quantity, 0);
      const avgDailySales = parseFloat((totalSold / 30).toFixed(2));

      // Calculate reorder point using this pharmacy's lead time
      const reorderPoint = pl.minQuantity + Math.ceil(avgDailySales * pl.leadTimeDays);

      const needsReorder = currentStock <= reorderPoint;
      const belowSafety = currentStock <= pl.minQuantity;

      // Days until reorder point is breached
      const daysUntilReorder = avgDailySales > 0
        ? Math.max(0, Math.floor((currentStock - reorderPoint) / avgDailySales))
        : null;

      let status;
      if (belowSafety) status = 'BELOW_SAFETY_STOCK';
      else if (needsReorder) status = 'REORDER_NOW';
      else if (daysUntilReorder !== null && daysUntilReorder <= 7) status = 'REORDER_SOON';
      else status = 'OK';

      return {
        medicineId: pl.medicineId,
        medicineName: pl.medicine?.name,
        unit: pl.medicine?.unit,
        currentStock,
        minQuantity: pl.minQuantity,
        reorderQuantity: pl.reorderQuantity,
        leadTimeDays: pl.leadTimeDays,
        reorderPoint,
        avgDailySales,
        needsReorder,
        belowSafety,
        daysUntilReorder,
        status,
        // Human-readable explanation of why this status was assigned
        explanation: buildStatusExplanation({
          medicineName: pl.medicine?.name,
          currentStock,
          reorderPoint,
          minQuantity: pl.minQuantity,
          leadTimeDays: pl.leadTimeDays,
          avgDailySales,
          daysUntilReorder,
          status,
        }),
      };
    })
  );

  // Sort: most urgent first
  const statusOrder = { BELOW_SAFETY_STOCK: 0, REORDER_NOW: 1, REORDER_SOON: 2, OK: 3 };
  statusList.sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));

  return success(res, statusList);
};

const buildStatusExplanation = ({
  medicineName, currentStock, reorderPoint, minQuantity,
  leadTimeDays, avgDailySales, daysUntilReorder, status,
}) => {
  if (status === 'BELOW_SAFETY_STOCK') {
    return `🚨 ${medicineName} is below its safety stock level of ${minQuantity} units. ` +
      `Order immediately — stock is critically low.`;
  }
  if (status === 'REORDER_NOW') {
    return `⚠️ ${medicineName} has reached its reorder point (${reorderPoint} units). ` +
      `With a ${leadTimeDays}-day delivery lead time and avg daily sales of ${avgDailySales}, ` +
      `a new order must be placed now to avoid falling below safety stock.`;
  }
  if (status === 'REORDER_SOON') {
    return `📋 ${medicineName} will reach its reorder point in approximately ${daysUntilReorder} day(s). ` +
      `Plan your next order soon.`;
  }
  return `✅ ${medicineName} stock is adequate. Next reorder in approximately ${daysUntilReorder ?? '—'} day(s).`;
};

module.exports = { getAll, upsert, remove, getReorderStatus };
