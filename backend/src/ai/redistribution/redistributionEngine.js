const prisma = require('../../config/database');
const { getTotalStock } = require('../../services/inventory.service');
const { forecast, getRiskLevel } = require('../forecasting/statisticalEngine');
const { getParLevel } = require('../../services/parLevel.service');
const { buildRedistributionReasoning } = require('../forecasting/reasoningEngine');

const MIN_RESERVE_DAYS = parseInt(process.env.MIN_RESERVE_DAYS) || 14;

/**
 * Find pharmacies that can supply `neededQuantity` of `medicineId`.
 * Now par-level aware: each supplying pharmacy's safe transferable quantity
 * is calculated using its configured minimum stock and lead time, not just
 * a global constant.
 *
 * @param {string} requestingPharmacyId
 * @param {string} medicineId
 * @param {number} neededQuantity
 * @param {Object} options
 * @param {number} options.maxDaysUntilExpiry  When set, only include pharmacies
 *   whose stockout is SOONER than maxDaysUntilExpiry — meaning they will actually
 *   consume the near-expiry stock before it expires (used by expiry cross-check).
 */
const findSuppliers = async (requestingPharmacyId, medicineId, neededQuantity, options = {}) => {
  const { maxDaysUntilExpiry } = options;
  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);

  const pharmacies = await prisma.pharmacy.findMany({
    where: { isActive: true, id: { not: requestingPharmacyId } },
    select: { id: true, name: true },
  });

  const suppliers = [];

  for (const pharmacy of pharmacies) {
    const [totalStock, parLevel] = await Promise.all([
      getTotalStock(pharmacy.id, medicineId),
      getParLevel(pharmacy.id, medicineId),
    ]);

    if (totalStock === 0) continue;

    const salesRecords = await prisma.dailySale.findMany({
      where: { pharmacyId: pharmacy.id, medicineId, saleDate: { gte: thirtyAgo } },
      select: { saleDate: true, quantity: true },
    });

    // Use par-level aware forecast so the reserve calculation respects
    // the supplying pharmacy's own safety stock configuration
    const result = await forecast({
      salesRecords,
      currentStock: totalStock,
      historyDays: 30,
      medicineId,
      pharmacyId: pharmacy.id,
      parLevel,
    });

    // Safe-to-transfer = stock above (safety stock + lead-time buffer)
    const minQuantity = parLevel?.minQuantity ?? 0;
    const leadTimeDays = parLevel?.leadTimeDays ?? MIN_RESERVE_DAYS;
    const reserveStock = minQuantity + Math.ceil(result.avgDailySales * leadTimeDays);
    const safeTransferable = Math.max(0, totalStock - reserveStock);

    if (safeTransferable === 0) continue;

    const today = new Date();

    // For expiry cross-check: only include pharmacies that will
    // actually use the stock before it expires
    if (maxDaysUntilExpiry !== undefined) {
      const stockoutDays = result.daysUntilStockout;
      // If this pharmacy won't run out before expiry, the stock won't help them
      if (stockoutDays === null || stockoutDays >= maxDaysUntilExpiry) continue;
    }

    // Identify usable batches — min 60 days shelf life for a standard transfer,
    // but relaxed to any non-expired batch for expiry-driven redistribution
    const minDaysRequired = maxDaysUntilExpiry ? 1 : 60;
    const batches = await prisma.medicineBatch.findMany({
      where: { pharmacyId: pharmacy.id, medicineId, quantity: { gt: 0 }, expiryDate: { gt: today } },
      orderBy: { expiryDate: 'desc' },
    });

    const usableBatches = batches.filter((b) => {
      const daysLeft = Math.ceil((b.expiryDate - today) / (1000 * 60 * 60 * 24));
      return daysLeft >= minDaysRequired;
    });

    const usableQty = usableBatches.reduce((s, b) => s + b.quantity, 0);
    const transferable = Math.min(safeTransferable, usableQty, neededQuantity);
    if (transferable <= 0) continue;

    // Calculate risk level AFTER the transfer to ensure we don't
    // push the supplying pharmacy into shortage
    const stockAfterTransfer = totalStock - transferable;
    const daysAfterTransfer = result.avgDailySales > 0
      ? Math.floor((stockAfterTransfer - minQuantity) / result.avgDailySales)
      : null;

    suppliers.push({
      pharmacyId: pharmacy.id,
      pharmacyName: pharmacy.name,
      totalStock,
      safeTransferable,
      suggestedTransferQty: transferable,
      avgDailySales: result.avgDailySales,
      daysOfSupplyRemaining: result.daysUntilStockout,
      riskAfterTransfer: getRiskLevel(daysAfterTransfer, result.reorderStatus),
      parLevelConfigured: !!parLevel,
      usableBatches: usableBatches.map((b) => ({
        batchId: b.id,
        quantity: b.quantity,
        expiryDate: b.expiryDate,
        daysLeft: Math.ceil((b.expiryDate - today) / (1000 * 60 * 60 * 24)),
      })),
      insufficientData: result.insufficientData,
      usedNetworkFallback: result.usedNetworkFallback,
      reserveStock,
      daysAfterTransfer,
    });
  }

  // Rank: safest after-transfer risk first, then most transferable
  const riskOrder = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3, OUT_OF_STOCK: 4, UNKNOWN: 5 };
  suppliers.sort((a, b) => {
    const rDiff = (riskOrder[a.riskAfterTransfer] ?? 5) - (riskOrder[b.riskAfterTransfer] ?? 5);
    if (rDiff !== 0) return rDiff;
    return b.suggestedTransferQty - a.suggestedTransferQty;
  });

  return suppliers;
};

/**
 * Network-wide redistribution opportunities.
 * Uses par-level reserve calculations per pharmacy for accurate excess detection.
 * Also flags medicines where redistribution could resolve imminent expiry waste.
 */
const getRedistributionOpportunities = async () => {
  const pharmacies = await prisma.pharmacy.findMany({ where: { isActive: true } });
  const medicines = await prisma.medicine.findMany({ where: { isActive: true } });

  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);

  const opportunities = [];

  for (const medicine of medicines) {
    const stockByPharmacy = [];

    for (const pharmacy of pharmacies) {
      const [stock, parLevel] = await Promise.all([
        getTotalStock(pharmacy.id, medicine.id),
        getParLevel(pharmacy.id, medicine.id),
      ]);
      if (stock === 0) continue;

      const salesRecords = await prisma.dailySale.findMany({
        where: { pharmacyId: pharmacy.id, medicineId: medicine.id, saleDate: { gte: thirtyAgo } },
        select: { saleDate: true, quantity: true },
      });

      const result = await forecast({
        salesRecords, currentStock: stock, historyDays: 30,
        medicineId: medicine.id, pharmacyId: pharmacy.id, parLevel,
      });

      // Par-level aware reserve
      const minQuantity = parLevel?.minQuantity ?? 0;
      const leadTimeDays = parLevel?.leadTimeDays ?? MIN_RESERVE_DAYS;
      const reserveStock = minQuantity + Math.ceil(result.avgDailySales * leadTimeDays);
      const excess = Math.max(0, stock - reserveStock);
      const riskLevel = getRiskLevel(result.daysUntilStockout, result.reorderStatus);

      stockByPharmacy.push({
        pharmacyId: pharmacy.id,
        pharmacyName: pharmacy.name,
        stock,
        avgDailySales: result.avgDailySales,
        daysUntilStockout: result.daysUntilStockout,
        riskLevel,
        excessStock: excess,
        insufficientData: result.insufficientData,
        parLevelConfigured: !!parLevel,
        reorderStatus: result.reorderStatus,
      });
    }

    const shortages = stockByPharmacy.filter(
      (p) => p.riskLevel === 'CRITICAL' || p.riskLevel === 'HIGH' || p.reorderStatus?.needsReorder
    );
    const donors = stockByPharmacy.filter((p) => p.excessStock > 0 && p.riskLevel === 'LOW');

    if (shortages.length > 0 && donors.length > 0) {
      // Find most urgent shortage
      const mostUrgent = shortages.sort((a, b) => (a.daysUntilStockout ?? 999) - (b.daysUntilStockout ?? 999))[0];

      opportunities.push({
        medicineId: medicine.id,
        medicineName: medicine.name,
        shortagePharmacies: shortages,
        donorPharmacies: donors,
        mostUrgent: {
          pharmacyName: mostUrgent.pharmacyName,
          daysUntilStockout: mostUrgent.daysUntilStockout,
          riskLevel: mostUrgent.riskLevel,
          needsReorder: mostUrgent.reorderStatus?.needsReorder ?? false,
        },
        summary: `${medicine.name}: ${shortages.length} pharmacy(s) need stock urgently, ` +
          `${donors.length} pharmacy(s) have transferable surplus. ` +
          `Most urgent: ${mostUrgent.pharmacyName} (~${mostUrgent.daysUntilStockout ?? '?'} days left).`,
      });
    }
  }

  // Sort by most urgent shortage first
  opportunities.sort((a, b) => (a.mostUrgent?.daysUntilStockout ?? 999) - (b.mostUrgent?.daysUntilStockout ?? 999));

  return opportunities;
};

module.exports = { findSuppliers, getRedistributionOpportunities };
