/**
 * Statistical Forecasting Engine
 * Implements: Moving Average, Weighted Moving Average, Linear Regression
 * + Cold-Start Network Average for medicines with insufficient local history
 *
 * All numerical calculations are pure JavaScript — no external AI needed.
 */

const prisma = require('../../config/database');

// ─────────────────────────────────────────────────────────────
// Core math functions
// ─────────────────────────────────────────────────────────────

/**
 * Simple Moving Average over the last N data points.
 */
const movingAverage = (values, window = 7) => {
  if (!values || values.length === 0) return 0;
  const slice = values.slice(-window);
  return slice.reduce((s, v) => s + v, 0) / slice.length;
};

/**
 * Weighted Moving Average — more recent values have higher weight.
 */
const weightedMovingAverage = (values, window = 7) => {
  if (!values || values.length === 0) return 0;
  const slice = values.slice(-window);
  const n = slice.length;
  let weightSum = 0;
  let valueSum = 0;
  for (let i = 0; i < n; i++) {
    const weight = i + 1;
    weightSum += weight;
    valueSum += slice[i] * weight;
  }
  return valueSum / weightSum;
};

/**
 * Linear Regression — fits y = a + bx.
 * Returns { slope, intercept, predict(x) }
 */
const linearRegression = (values) => {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] || 0, predict: () => values[0] || 0 };

  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += i; sumY += values[i];
    sumXY += i * values[i]; sumX2 += i * i;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, predict: () => sumY / n };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  return { slope, intercept, predict: (x) => Math.max(0, intercept + slope * x) };
};

/**
 * Builds a daily sales array from raw DailySale records.
 * Days with no sales are filled with 0.
 */
const buildDailyArray = (salesRecords, days = 30) => {
  const result = Array(days).fill(0);
  const now = new Date();
  for (const record of salesRecords) {
    const diff = Math.floor((now - new Date(record.saleDate)) / (1000 * 60 * 60 * 24));
    const index = days - 1 - diff;
    if (index >= 0 && index < days) result[index] += record.quantity;
  }
  return result;
};

// ─────────────────────────────────────────────────────────────
// FIX 3: Cold-Start — Network Average
// When a pharmacy has insufficient local sales history,
// use the average daily sales of the same medicine across
// all other pharmacies as a provisional estimate.
// ─────────────────────────────────────────────────────────────

/**
 * Calculate the network-wide average daily sales for a medicine,
 * excluding the requesting pharmacy so it doesn't skew its own estimate.
 *
 * Returns null if no network data exists either.
 */
const getNetworkAverageDailySales = async (medicineId, excludePharmacyId = null) => {
  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);

  const where = {
    medicineId,
    saleDate: { gte: thirtyAgo },
    ...(excludePharmacyId && { pharmacyId: { not: excludePharmacyId } }),
  };

  const result = await prisma.dailySale.aggregate({
    where,
    _sum: { quantity: true },
    _count: { id: true },
  });

  const totalSold = result._sum.quantity || 0;
  if (totalSold === 0) return null;

  // Count distinct pharmacies that have sales
  const pharmaciesWithSales = await prisma.dailySale.groupBy({
    by: ['pharmacyId'],
    where,
    _count: { id: true },
  });

  const pharmacyCount = pharmaciesWithSales.length;
  if (pharmacyCount === 0) return null;

  // Average daily sales per pharmacy across the network
  const avgPerPharmacyPerDay = totalSold / (pharmacyCount * 30);
  return parseFloat(avgPerPharmacyPerDay.toFixed(2));
};

// ─────────────────────────────────────────────────────────────
// Core forecast function
// ─────────────────────────────────────────────────────────────

/**
 * Generate a demand forecast with lead-time and par-level awareness.
 *
 * @param {Object} params
 * @param {Array}  params.salesRecords   - Raw DailySale rows [{saleDate, quantity}]
 * @param {number} params.currentStock   - Current available units
 * @param {number} params.historyDays    - How many days of history to analyse (default 30)
 * @param {number} params.horizonDays    - Planning period ahead (default 30)
 * @param {string} params.medicineName   - For logging/notes
 * @param {string} params.medicineId     - For cold-start network lookup
 * @param {string} params.pharmacyId     - For cold-start network lookup
 * @param {Object} params.parLevel       - ParLevel record (can be null)
 *   parLevel.minQuantity     - Safety stock floor
 *   parLevel.leadTimeDays    - Supplier lead time
 *   parLevel.reorderQuantity - Configured order size
 */
const forecast = async ({
  salesRecords,
  currentStock,
  historyDays = 30,
  horizonDays = 30,
  medicineName = '',
  medicineId = null,
  pharmacyId = null,
  parLevel = null,
}) => {
  const MIN_DATA_DAYS = parseInt(process.env.MIN_SALES_HISTORY_DAYS) || 7;

  // ── Step 1: Build daily values array ──────────────────────
  const dailyValues = buildDailyArray(salesRecords || [], historyDays);
  const nonZeroDays = dailyValues.filter((v) => v > 0).length;

  let avgDailySales = 0;
  let method;
  let confidenceLevel;
  let insufficientData = false;
  let notes = null;
  let usedNetworkFallback = false;

  // ── Step 2: Choose forecasting method ─────────────────────
  if (nonZeroDays >= 30) {
    const lr = linearRegression(dailyValues);
    avgDailySales = lr.predict(historyDays);
    method = 'LINEAR_REGRESSION';
    confidenceLevel = Math.min(0.95, nonZeroDays / historyDays);

  } else if (nonZeroDays >= 14) {
    avgDailySales = weightedMovingAverage(dailyValues, 14);
    method = 'WEIGHTED_MOVING_AVG';
    confidenceLevel = Math.min(0.80, nonZeroDays / historyDays);

  } else if (nonZeroDays >= MIN_DATA_DAYS) {
    avgDailySales = movingAverage(dailyValues, 7);
    method = 'MOVING_AVG_7';
    confidenceLevel = Math.min(0.60, nonZeroDays / historyDays);

  } else {
    // ── FIX 3: Cold-Start — try network average ────────────
    if (medicineId) {
      const networkAvg = await getNetworkAverageDailySales(medicineId, pharmacyId);
      if (networkAvg !== null && networkAvg > 0) {
        avgDailySales = networkAvg;
        method = 'NETWORK_AVERAGE';
        confidenceLevel = 0.30; // clearly low confidence
        insufficientData = false;
        usedNetworkFallback = true;
        notes = `Provisional estimate based on network average across other pharmacies. ` +
          `Only ${nonZeroDays} day(s) of local sales data exist. ` +
          `This estimate will improve automatically as local sales are recorded.`;
      } else {
        // No network data either — truly unknown
        insufficientData = true;
        method = 'INSUFFICIENT_DATA';
        confidenceLevel = 0;
        notes = `No sales history available for ${medicineName} at this location or across the network. ` +
          `Record at least ${MIN_DATA_DAYS} days of sales to enable forecasting.`;
      }
    } else {
      insufficientData = true;
      method = 'INSUFFICIENT_DATA';
      confidenceLevel = 0;
      notes = `Only ${nonZeroDays} day(s) of sales data for ${medicineName}. ` +
        `At least ${MIN_DATA_DAYS} required for local forecasting.`;
    }
  }

  avgDailySales = Math.max(0, avgDailySales);

  if (insufficientData) {
    return {
      avgDailySales: 0, method, daysUntilStockout: null, stockoutDate: null,
      forecastDemand: 0, suggestedPurchase: 0, confidenceLevel: 0,
      insufficientData: true, dataPointsUsed: nonZeroDays,
      usedNetworkFallback: false, reorderStatus: null, notes,
    };
  }

  // ── Step 3: Stockout timing ────────────────────────────────
  const daysUntilStockout = avgDailySales > 0 ? Math.floor(currentStock / avgDailySales) : Infinity;
  const stockoutDate = avgDailySales > 0
    ? new Date(Date.now() + daysUntilStockout * 24 * 60 * 60 * 1000)
    : null;

  // ── Step 4: Demand forecast & purchase suggestion ──────────
  const forecastDemand = Math.ceil(avgDailySales * horizonDays);
  const suggestedPurchase = Math.max(0, forecastDemand - currentStock);

  // ── FIX 1: Lead-time aware reorder status ─────────────────
  const leadTimeDays = parLevel?.leadTimeDays ?? (parseInt(process.env.DEFAULT_LEAD_TIME_DAYS) || 3);
  const minQuantity = parLevel?.minQuantity ?? 0;

  // Reorder point: order NOW if stock will drop below safety stock before delivery arrives
  const reorderPoint = minQuantity + Math.ceil(avgDailySales * leadTimeDays);
  const needsReorder = currentStock <= reorderPoint;

  // Days until stock hits the reorder point (above safety stock only)
  const usableAboveReorder = Math.max(0, currentStock - reorderPoint);
  const daysUntilReorderPoint = avgDailySales > 0
    ? Math.floor(usableAboveReorder / avgDailySales)
    : null;

  // Days until safety stock is breached
  const usableAboveSafety = Math.max(0, currentStock - minQuantity);
  const daysUntilSafetyBreach = avgDailySales > 0
    ? Math.floor(usableAboveSafety / avgDailySales)
    : null;

  const reorderStatus = {
    reorderPoint,
    minQuantity,
    leadTimeDays,
    needsReorder,
    daysUntilReorderPoint: isFinite(daysUntilReorderPoint) ? daysUntilReorderPoint : null,
    daysUntilSafetyBreach: isFinite(daysUntilSafetyBreach) ? daysUntilSafetyBreach : null,
    suggestedOrderQty: parLevel?.reorderQuantity ?? Math.ceil(avgDailySales * horizonDays),
    // Human-readable explanation
    explanation: buildReorderExplanation({
      medicineName, currentStock, avgDailySales, reorderPoint,
      minQuantity, leadTimeDays, needsReorder, daysUntilReorderPoint,
    }),
  };

  return {
    avgDailySales: parseFloat(avgDailySales.toFixed(2)),
    method,
    daysUntilStockout: isFinite(daysUntilStockout) ? daysUntilStockout : null,
    stockoutDate,
    forecastDemand,
    suggestedPurchase,
    confidenceLevel: parseFloat(confidenceLevel.toFixed(2)),
    insufficientData: false,
    dataPointsUsed: nonZeroDays,
    usedNetworkFallback,
    reorderStatus,
    notes,
  };
};

const buildReorderExplanation = ({
  medicineName, currentStock, avgDailySales, reorderPoint,
  minQuantity, leadTimeDays, needsReorder, daysUntilReorderPoint,
}) => {
  if (needsReorder) {
    return `⚠️ Reorder needed now. Stock (${currentStock}) is at or below the reorder point (${reorderPoint}). ` +
      `With ${leadTimeDays} day(s) delivery lead time and a ${minQuantity}-unit safety stock, ` +
      `a new order must be placed immediately to avoid a shortage.`;
  }
  return `Stock is adequate. A reorder will be needed in approximately ${daysUntilReorderPoint} day(s) ` +
    `(when stock reaches the reorder point of ${reorderPoint} units).`;
};

// ─────────────────────────────────────────────────────────────
// Risk classification
// Now uses lead-time aware reorder status when available
// ─────────────────────────────────────────────────────────────

/**
 * Determine shortage risk level.
 * If a parLevel is provided, uses the reorder point as the CRITICAL threshold
 * instead of the fixed 7-day default — this means alerts fire early enough
 * to place an order before stock runs out.
 */
const getRiskLevel = (daysUntilStockout, reorderStatus = null) => {
  if (daysUntilStockout === null || daysUntilStockout === undefined) return 'UNKNOWN';
  if (daysUntilStockout <= 0) return 'OUT_OF_STOCK';

  // If we have reorder status, elevate risk when reorder is overdue
  if (reorderStatus?.needsReorder) return 'CRITICAL';

  // Days until safety stock breach is a stronger signal than raw stockout
  const daysToUse = reorderStatus?.daysUntilSafetyBreach ?? daysUntilStockout;

  if (daysToUse <= 7) return 'CRITICAL';
  if (daysToUse <= 14) return 'HIGH';
  if (daysToUse <= 30) return 'MEDIUM';
  return 'LOW';
};

/**
 * Trend analysis: compare recent vs baseline sales rate.
 */
const analyzeTrend = (recentSales, baselineSales) => {
  if (!baselineSales || baselineSales === 0) return { trend: 'UNKNOWN', percentChange: null };
  const change = ((recentSales - baselineSales) / baselineSales) * 100;
  let trend;
  if (change > 20) trend = 'FAST_MOVING';
  else if (change < -20) trend = 'SLOW_MOVING';
  else trend = 'STABLE';
  return { trend, percentChange: parseFloat(change.toFixed(1)) };
};

module.exports = {
  movingAverage, weightedMovingAverage, linearRegression,
  buildDailyArray, forecast, getRiskLevel, analyzeTrend,
  getNetworkAverageDailySales,
};
