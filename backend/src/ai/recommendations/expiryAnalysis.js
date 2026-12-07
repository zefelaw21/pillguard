const prisma = require('../../config/database');
const { movingAverage, buildDailyArray } = require('../forecasting/statisticalEngine');
const { findSuppliers } = require('../redistribution/redistributionEngine');
const { buildExpiryReasoning } = require('../forecasting/reasoningEngine');

/**
 * Analyze expiry risk for a pharmacy (or all pharmacies if pharmacyId is null).
 *
 * FIX 5: Before flagging a batch as waste risk, the analysis now checks whether
 * redistribution to another pharmacy is feasible within the remaining shelf life.
 * Only if redistribution is NOT feasible does it escalate to a full waste alert.
 */
const analyzeExpiryRisk = async (pharmacyId = null, withinDays = 90) => {
  const today = new Date();
  const threshold = new Date();
  threshold.setDate(threshold.getDate() + withinDays);

  const batches = await prisma.medicineBatch.findMany({
    where: {
      ...(pharmacyId && { pharmacyId }),
      quantity: { gt: 0 },
      expiryDate: { lte: threshold },
    },
    include: {
      medicine: { select: { id: true, name: true, unit: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: { expiryDate: 'asc' },
  });

  const results = [];

  for (const batch of batches) {
    const daysUntilExpiry = Math.max(0, Math.ceil((batch.expiryDate - today) / (1000 * 60 * 60 * 24)));
    const isExpired = daysUntilExpiry === 0;

    // ── 30-day sales history for avg daily consumption ────────
    const thirtyAgo = new Date();
    thirtyAgo.setDate(thirtyAgo.getDate() - 30);

    const salesRecords = await prisma.dailySale.findMany({
      where: { pharmacyId: batch.pharmacyId, medicineId: batch.medicineId, saleDate: { gte: thirtyAgo } },
      select: { saleDate: true, quantity: true },
    });

    const dailyValues = buildDailyArray(salesRecords, 30);
    const avgDailySales = movingAverage(dailyValues, 30);

    const expectedSalesBeforeExpiry = Math.min(batch.quantity, Math.floor(avgDailySales * daysUntilExpiry));
    const expectedUnsold = Math.max(0, batch.quantity - expectedSalesBeforeExpiry);
    const wasteRisk = batch.quantity > 0 ? expectedUnsold / batch.quantity : 0;

    // ── Initial risk classification ───────────────────────────
    let riskLevel;
    if (isExpired) riskLevel = 'EXPIRED';
    else if (wasteRisk > 0.7) riskLevel = 'CRITICAL';
    else if (wasteRisk > 0.4) riskLevel = 'HIGH';
    else if (wasteRisk > 0.1) riskLevel = 'MEDIUM';
    else riskLevel = 'LOW';

    const suggestedDailyRate = daysUntilExpiry > 0 && expectedUnsold > 0
      ? Math.ceil(batch.quantity / daysUntilExpiry)
      : null;

    // ── FIX 5: Redistribution feasibility cross-check ─────────
    // Only run for HIGH/CRITICAL batches where redistribution could help
    let redistributionFeasible = false;
    let suggestedRecipients = [];
    let redistributionNote = null;

    if (!isExpired && (riskLevel === 'HIGH' || riskLevel === 'CRITICAL') && expectedUnsold > 0) {
      try {
        // Look for pharmacies that need this medicine and can receive it
        // before the batch expires (we pass daysUntilExpiry as the viability filter)
        const potentialRecipients = await findSuppliers(
          batch.pharmacyId,   // the SUPPLYING pharmacy (has the surplus)
          batch.medicineId,
          expectedUnsold,
          { maxDaysUntilExpiry: daysUntilExpiry } // only suggest if recipient can use it in time
        );

        // Filter: recipient's stockout must be sooner than expiry, so they'll actually use it
        const viable = potentialRecipients.filter(
          (r) => r.daysOfSupplyRemaining !== null && r.daysOfSupplyRemaining < daysUntilExpiry
        );

        if (viable.length > 0) {
          redistributionFeasible = true;
          suggestedRecipients = viable.slice(0, 3).map((r) => ({
            pharmacyId: r.pharmacyId,
            pharmacyName: r.pharmacyName,
            daysOfSupply: r.daysOfSupplyRemaining,
            suggestedQty: Math.min(r.suggestedTransferQty, expectedUnsold),
          }));

          redistributionNote = `Redistribution is feasible. ${viable[0].pharmacyName} is running low ` +
            `(~${viable[0].daysOfSupplyRemaining} days left) and could use up to ` +
            `${suggestedRecipients[0].suggestedQty} units before expiry.`;

          // Downgrade the risk level since redistribution can resolve it
          if (riskLevel === 'CRITICAL') riskLevel = 'HIGH';
          else if (riskLevel === 'HIGH') riskLevel = 'MEDIUM';
        } else {
          redistributionNote = `No pharmacies found that could use this stock before expiry. ` +
            `Consider reviewing sales strategies or contacting the distributor.`;
        }
      } catch {
        // Cross-check failed — still show original risk
        redistributionNote = 'Could not check redistribution feasibility.';
      }
    }

    // Build structured reasoning
    const reasoning = buildExpiryReasoning({
      medicineName: batch.medicine.name,
      pharmacyName: batch.pharmacy.name,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      daysUntilExpiry,
      avgDailySales,
      expectedSalesBeforeExpiry,
      expectedUnsold,
      wasteRisk: parseFloat((wasteRisk * 100).toFixed(1)),
      riskLevel,
      suggestedDailyRate,
      redistributionFeasible,
      suggestedRecipients,
    });

    results.push({
      batchId: batch.id,
      medicineId: batch.medicineId,
      medicineName: batch.medicine.name,
      unit: batch.medicine.unit,
      pharmacyId: batch.pharmacyId,
      pharmacyName: batch.pharmacy.name,
      batchNumber: batch.batchNumber,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      daysUntilExpiry,
      isExpired,
      avgDailySales: parseFloat(avgDailySales.toFixed(2)),
      expectedSalesBeforeExpiry,
      expectedUnsold,
      wasteRisk: parseFloat((wasteRisk * 100).toFixed(1)),
      riskLevel,
      suggestedDailyRate,
      redistributionFeasible,
      suggestedRecipients,
      redistributionNote,
      reasoning,
      recommendation: reasoning.summary,
    });
  }

  return results;
};

const buildExpiryRecommendation = ({
  medicineName, pharmacyName, daysUntilExpiry, expectedUnsold,
  wasteRisk, suggestedDailyRate, isExpired,
  redistributionFeasible, redistributionNote,
}) => {
  if (isExpired) {
    return `${medicineName} at ${pharmacyName} has expired and must be removed from inventory immediately.`;
  }
  if (expectedUnsold === 0) {
    return `${medicineName} at ${pharmacyName} is expected to be fully sold before expiry. No action needed.`;
  }

  const pct = Math.round(wasteRisk * 100);
  let msg = `Approximately ${expectedUnsold} units (${pct}% of batch) of ${medicineName} at ${pharmacyName} ` +
    `may remain unsold before expiry in ${daysUntilExpiry} day(s).`;

  if (redistributionFeasible && redistributionNote) {
    msg += ` ✅ ${redistributionNote}`;
  } else if (suggestedDailyRate) {
    msg += ` Consider increasing daily sales to approximately ${suggestedDailyRate} units/day to clear stock before expiry.`;
    if (redistributionNote) msg += ` ${redistributionNote}`;
  }

  return msg;
};

module.exports = { analyzeExpiryRisk };
