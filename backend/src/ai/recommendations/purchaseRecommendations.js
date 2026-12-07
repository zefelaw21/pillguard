const prisma = require('../../config/database');
const { forecast, analyzeTrend } = require('../forecasting/statisticalEngine');
const { getTotalStock } = require('../../services/inventory.service');
const { getParLevel } = require('../../services/parLevel.service');
const { buildPurchaseReasoning } = require('../forecasting/reasoningEngine');
const { getExternalContext } = require('./externalContext');

/**
 * Generate purchase recommendations for a pharmacy or the distributor.
 *
 * FIX 1: Now par-level aware.
 * - Uses minQuantity as the safety stock floor when calculating how much to order.
 * - Uses leadTimeDays to calculate the reorder point.
 * - Uses reorderQuantity as the starting suggestion when configured.
 *
 * FIX 3: Cold-start capable via forecast() which falls back to network average.
 */
const getPurchaseRecommendations = async (pharmacyId, horizonDays = 30) => {
  const medicines = await prisma.medicine.findMany({ where: { isActive: true } });
  const recommendations = [];

  // ── Fetch external context ONCE for all medicines ─────────
  // This pulls real weather + seasonal disease pressure so each
  // recommendation reflects what's actually happening outside.
  let externalCtx = null;
  try {
    externalCtx = await getExternalContext();
  } catch (e) {
    // External context is best-effort — never block recommendations
  }

  const ninetyAgo = new Date();
  ninetyAgo.setDate(ninetyAgo.getDate() - 90);
  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);

  for (const medicine of medicines) {
    const [currentStock, parLevel, salesLong, salesRecent] = await Promise.all([
      getTotalStock(pharmacyId, medicine.id),
      getParLevel(pharmacyId, medicine.id),
      prisma.dailySale.findMany({
        where: { pharmacyId, medicineId: medicine.id, saleDate: { gte: ninetyAgo } },
        select: { saleDate: true, quantity: true },
      }),
      prisma.dailySale.findMany({
        where: { pharmacyId, medicineId: medicine.id, saleDate: { gte: thirtyAgo } },
        select: { saleDate: true, quantity: true },
      }),
    ]);

    if (salesLong.length === 0 && currentStock === 0 && !parLevel) continue;

    const result = await forecast({
      salesRecords: salesLong,
      currentStock,
      historyDays: 90,
      horizonDays,
      medicineName: medicine.name,
      medicineId: medicine.id,
      pharmacyId,
      parLevel,
    });

    if (result.insufficientData && currentStock > 0) {
      recommendations.push({
        medicineId: medicine.id,
        medicineName: medicine.name,
        currentStock,
        avgDailySales: null,
        forecastDemand: null,
        suggestedPurchaseMin: null,
        suggestedPurchaseMax: null,
        daysUntilStockout: null,
        trend: 'UNKNOWN',
        percentChange: null,
        confidenceLevel: 0,
        insufficientData: true,
        usedNetworkFallback: false,
        parLevelConfigured: !!parLevel,
        reorderStatus: null,
        reason: result.notes,
      });
      continue;
    }

    if (result.insufficientData) continue;

    // ── Trend analysis ────────────────────────────────────────
    const recentTotal = salesRecent.reduce((s, r) => s + r.quantity, 0);
    const recentAvg = recentTotal / 30;
    const baselineTotal = salesLong.reduce((s, r) => s + r.quantity, 0) - recentTotal;
    const baselineAvg = baselineTotal / 60;
    const { trend, percentChange } = analyzeTrend(recentAvg, baselineAvg);

    // Apply trend buffer
    let multiplier = 1;
    if (trend === 'FAST_MOVING') multiplier = 1.2;
    else if (trend === 'SLOW_MOVING') multiplier = 0.9;

    const adjustedDemand = Math.ceil(result.forecastDemand * multiplier);

    // ── FIX 1: Par-level aware purchase quantity ───────────────
    // Min to buy = what's needed to reach (forecastDemand + safety stock), minus current stock
    const safetyStock = parLevel?.minQuantity ?? 0;
    const targetStock = adjustedDemand + safetyStock;
    const suggestedMin = Math.max(0, targetStock - currentStock);

    // If par level has a configured reorder quantity, use that as a floor
    const parSuggested = parLevel?.reorderQuantity;
    const finalMin = parSuggested ? Math.max(suggestedMin, parSuggested) : suggestedMin;
    const finalMax = Math.ceil(finalMin * 1.15); // 15% upper buffer

    // Skip if stock is already well above what's needed and no reorder triggered
    if (finalMin === 0 && !result.reorderStatus?.needsReorder && (result.daysUntilStockout ?? 999) > horizonDays) continue;

    // Build structured reasoning
    const reasoning = buildPurchaseReasoning({
      medicineName: medicine.name,
      currentStock,
      avgDailySales: result.avgDailySales,
      forecastDemand: adjustedDemand,
      suggestedPurchaseMin: finalMin,
      suggestedPurchaseMax: finalMax,
      horizonDays,
      trend,
      percentChange,
      safetyStock,
      parLevel,
      reorderStatus: result.reorderStatus,
      confidenceLevel: result.confidenceLevel,
      dataPointsUsed: result.dataPointsUsed,
      method: result.method,
      usedNetworkFallback: result.usedNetworkFallback,
      daysUntilStockout: result.daysUntilStockout,
      externalCtx,  // ← real-world weather + disease context
    });

    recommendations.push({
      medicineId: medicine.id,
      medicineName: medicine.name,
      currentStock,
      avgDailySales: result.avgDailySales,
      forecastDemand: adjustedDemand,
      suggestedPurchaseMin: finalMin,
      suggestedPurchaseMax: finalMax,
      daysUntilStockout: result.daysUntilStockout,
      trend,
      percentChange,
      confidenceLevel: result.confidenceLevel,
      insufficientData: false,
      usedNetworkFallback: result.usedNetworkFallback ?? false,
      parLevelConfigured: !!parLevel,
      reorderStatus: result.reorderStatus,
      safetyStock,
      reasoning,
      reason: reasoning.summary,  // kept for backward compatibility
    });
  }

  // Sort by urgency: reorder-triggered items first, then by days until stockout
  recommendations.sort((a, b) => {
    const aUrgent = a.reorderStatus?.needsReorder ? 0 : 1;
    const bUrgent = b.reorderStatus?.needsReorder ? 0 : 1;
    if (aUrgent !== bUrgent) return aUrgent - bUrgent;
    return (a.daysUntilStockout ?? 999) - (b.daysUntilStockout ?? 999);
  });

  return recommendations;
};

const buildPurchaseReason = ({
  medicine, result, trend, percentChange,
  currentStock, adjustedDemand, horizonDays,
  parLevel, safetyStock, finalMin,
}) => {
  let reason = `${medicine}: ${currentStock} units in stock, avg daily sales of ${result.avgDailySales}.`;

  if (result.reorderStatus?.needsReorder) {
    reason += ` ⚠️ Reorder point reached — stock is below the safe level accounting for ` +
      `${result.reorderStatus.leadTimeDays}-day delivery lead time.`;
  } else if (result.daysUntilStockout !== null) {
    reason += ` Estimated stockout in ${result.daysUntilStockout} days.`;
  }

  if (trend === 'FAST_MOVING') {
    reason += ` Demand is trending ${percentChange}% higher than the previous period — a purchase buffer has been added.`;
  } else if (trend === 'SLOW_MOVING') {
    reason += ` Demand is ${Math.abs(percentChange)}% lower than the previous period — recommendation adjusted downward.`;
  }

  if (safetyStock > 0) {
    reason += ` Safety stock of ${safetyStock} units included in the calculation.`;
  }

  if (result.usedNetworkFallback) {
    reason += ` ⚠️ Network average used (insufficient local history) — treat this estimate as provisional.`;
  }

  reason += ` Forecast demand for next ${horizonDays} days: ${adjustedDemand} units. Suggested order: ${finalMin} units.`;
  return reason;
};

module.exports = { getPurchaseRecommendations };
