const prisma = require('../../config/database');
const { forecast, getRiskLevel, analyzeTrend } = require('./statisticalEngine');
const { getTotalStock } = require('../../services/inventory.service');
const { getParLevel } = require('../../services/parLevel.service');
const {
  buildStockoutReasoning,
  buildRedistributionReasoning,
} = require('./reasoningEngine');

/**
 * Generate and persist predictions for all medicines at all pharmacies.
 * Called by cron job nightly.
 */
const generateAllPredictions = async () => {
  const pharmacies = await prisma.pharmacy.findMany({ where: { isActive: true } });
  const medicines = await prisma.medicine.findMany({ where: { isActive: true } });

  const results = [];

  for (const pharmacy of pharmacies) {
    for (const medicine of medicines) {
      try {
        const result = await generatePrediction(pharmacy.id, medicine.id);
        if (result) results.push(result);
      } catch (err) {
        console.error(`Prediction failed for ${medicine.name} @ ${pharmacy.name}: ${err.message}`);
      }
    }
  }

  // After generating, resolve any outstanding prediction outcomes
  await resolvePredictionOutcomes();

  return results;
};

/**
 * Generate prediction for a specific pharmacy + medicine.
 * Now par-level aware and cold-start capable.
 */
const generatePrediction = async (pharmacyId, medicineId, horizonDays = 30) => {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

  const [salesRecords, currentStock, parLevel, medicine] = await Promise.all([
    prisma.dailySale.findMany({
      where: { pharmacyId, medicineId, saleDate: { gte: ninetyDaysAgo } },
      select: { saleDate: true, quantity: true },
      orderBy: { saleDate: 'asc' },
    }),
    getTotalStock(pharmacyId, medicineId),
    getParLevel(pharmacyId, medicineId),   // FIX 1: par level awareness
    prisma.medicine.findUnique({ where: { id: medicineId }, select: { name: true } }),
  ]);

  // Skip completely if no history AND no stock AND no par level configured
  if (currentStock === 0 && salesRecords.length === 0 && !parLevel) return null;

  // FIX 3: Pass medicineId and pharmacyId so forecast() can do cold-start lookup
  const result = await forecast({
    salesRecords,
    currentStock,
    historyDays: 30,
    horizonDays,
    medicineName: medicine?.name,
    medicineId,         // enables network average cold-start
    pharmacyId,         // excludes self from network average
    parLevel,           // enables lead-time aware reorder point
  });

  // Persist prediction
  const prediction = await prisma.prediction.create({
    data: {
      pharmacyId,
      medicineId,
      forecastType: 'STOCKOUT',
      predictedValue: result.daysUntilStockout ?? 999,
      unit: 'days',
      forecastDate: result.stockoutDate || new Date(Date.now() + 999 * 24 * 60 * 60 * 1000),
      horizonDays,
      method: result.method,
      avgDailySales: result.avgDailySales,
      currentStock,
      confidenceLevel: result.confidenceLevel,
      dataPointsUsed: result.dataPointsUsed,
      insufficientData: result.insufficientData,
      notes: result.notes,
    },
  });

  // FIX 4: Record prediction outcome stub for later accuracy tracking
  if (!result.insufficientData && result.stockoutDate) {
    await prisma.predictionOutcome.create({
      data: {
        predictionId: prediction.id,
        pharmacyId,
        medicineId,
        predictedDays: result.daysUntilStockout,
        predictedStockoutDate: result.stockoutDate,
        method: result.method,
      },
    }).catch(() => {}); // non-critical
  }

  const riskLevel = getRiskLevel(result.daysUntilStockout, result.reorderStatus);

  // Build plain-language reasoning for every prediction
  const pharmacy = await prisma.pharmacy.findUnique({ where: { id: pharmacyId }, select: { name: true } });
  const reasoning = buildStockoutReasoning({
    medicineName: medicine?.name,
    pharmacyName: pharmacy?.name,
    currentStock,
    avgDailySales: result.avgDailySales,
    daysUntilStockout: result.daysUntilStockout,
    stockoutDate: result.stockoutDate,
    riskLevel,
    method: result.method,
    dataPointsUsed: result.dataPointsUsed,
    historyDays: 30,
    confidenceLevel: result.confidenceLevel,
    insufficientData: result.insufficientData,
    usedNetworkFallback: result.usedNetworkFallback,
    parLevel,
    reorderStatus: result.reorderStatus,
  });

  return { prediction, forecast: result, riskLevel, reasoning };
};

/**
 * Returns the latest prediction for each medicine at a pharmacy,
 * enriched with par-level reorder status.
 */
const getLatestPredictions = async (pharmacyId, medicineId = null) => {
  // Build where clause — if pharmacyId is null (admin), fetch all pharmacies
  const where = {
    ...(pharmacyId && { pharmacyId }),
    ...(medicineId && { medicineId }),
  };

  const predictions = await prisma.prediction.findMany({
    where: where.pharmacyId ? where : { medicineId: where.medicineId },
    include: {
      medicine: { select: { id: true, name: true, unit: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: { generatedAt: 'desc' },
  });

  // Keep only the latest per pharmacy+medicine pair
  const latestMap = {};
  for (const p of predictions) {
    const key = `${p.pharmacyId}__${p.medicineId}`;
    if (!latestMap[key]) latestMap[key] = p;
  }

  // Enrich with par levels, reorder status, and reasoning
  const enriched = await Promise.all(
    Object.values(latestMap).map(async (p) => {
      const parLevel = await getParLevel(p.pharmacyId, p.medicineId);
      const reorderStatus = parLevel ? {
        reorderPoint: parLevel.minQuantity + Math.ceil(p.avgDailySales * parLevel.leadTimeDays),
        minQuantity: parLevel.minQuantity,
        leadTimeDays: parLevel.leadTimeDays,
        needsReorder: p.currentStock <= (parLevel.minQuantity + Math.ceil(p.avgDailySales * parLevel.leadTimeDays)),
        suggestedOrderQty: parLevel.reorderQuantity,
      } : null;

      const riskLevel = getRiskLevel(p.predictedValue === 999 ? null : p.predictedValue, reorderStatus);

      const reasoning = buildStockoutReasoning({
        medicineName: p.medicine?.name,
        pharmacyName: p.pharmacy?.name,
        currentStock: p.currentStock,
        avgDailySales: p.avgDailySales,
        daysUntilStockout: p.predictedValue === 999 ? null : p.predictedValue,
        stockoutDate: p.forecastDate,
        riskLevel,
        method: p.method,
        dataPointsUsed: p.dataPointsUsed,
        historyDays: 30,
        confidenceLevel: p.confidenceLevel,
        insufficientData: p.insufficientData,
        usedNetworkFallback: false,
        parLevel,
        reorderStatus,
      });

      return { ...p, riskLevel, reorderStatus, parLevel, reasoning };
    })
  );

  return enriched;
};

/**
 * Network-wide shortage risk ranking (admin view).
 * Now par-level aware — reorder triggers are per-pharmacy, not global defaults.
 */
const getShortageRiskRanking = async (limit = 20) => {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const pharmacies = await prisma.pharmacy.findMany({ where: { isActive: true }, select: { id: true, name: true } });
  const medicines = await prisma.medicine.findMany({ where: { isActive: true }, select: { id: true, name: true } });

  const ranking = [];

  for (const pharmacy of pharmacies) {
    for (const medicine of medicines) {
      const [currentStock, parLevel, salesRecords] = await Promise.all([
        getTotalStock(pharmacy.id, medicine.id),
        getParLevel(pharmacy.id, medicine.id),
        prisma.dailySale.findMany({
          where: { pharmacyId: pharmacy.id, medicineId: medicine.id, saleDate: { gte: thirtyDaysAgo } },
          select: { saleDate: true, quantity: true },
        }),
      ]);

      if (currentStock === 0 && salesRecords.length === 0) continue;

      const result = await forecast({
        salesRecords, currentStock, historyDays: 30,
        medicineName: medicine.name, medicineId: medicine.id,
        pharmacyId: pharmacy.id, parLevel,
      });

      if (result.insufficientData && !result.usedNetworkFallback) continue;

      const riskLevel = getRiskLevel(result.daysUntilStockout, result.reorderStatus);
      if (riskLevel === 'LOW' || riskLevel === 'UNKNOWN') continue;

      const reasoning = buildStockoutReasoning({
        medicineName: medicine.name,
        pharmacyName: pharmacy.name,
        currentStock,
        avgDailySales: result.avgDailySales,
        daysUntilStockout: result.daysUntilStockout,
        stockoutDate: result.stockoutDate,
        riskLevel,
        method: result.method,
        dataPointsUsed: result.dataPointsUsed,
        historyDays: 30,
        confidenceLevel: result.confidenceLevel,
        insufficientData: result.insufficientData,
        usedNetworkFallback: result.usedNetworkFallback,
        parLevel,
        reorderStatus: result.reorderStatus,
      });

      ranking.push({
        pharmacyId: pharmacy.id,
        pharmacyName: pharmacy.name,
        medicineId: medicine.id,
        medicineName: medicine.name,
        currentStock,
        avgDailySales: result.avgDailySales,
        daysUntilStockout: result.daysUntilStockout,
        stockoutDate: result.stockoutDate,
        riskLevel,
        confidenceLevel: result.confidenceLevel,
        reorderStatus: result.reorderStatus,
        usedNetworkFallback: result.usedNetworkFallback,
        notes: result.notes,
        reasoning,
        parLevel: parLevel ? {
          minQuantity: parLevel.minQuantity,
          leadTimeDays: parLevel.leadTimeDays,
          reorderQuantity: parLevel.reorderQuantity,
        } : null,
      });
    }
  }

  // Sort: OUT_OF_STOCK < CRITICAL (needsReorder) < HIGH < MEDIUM
  const riskOrder = { OUT_OF_STOCK: 0, CRITICAL: 1, HIGH: 2, MEDIUM: 3 };
  ranking.sort((a, b) => {
    const rDiff = (riskOrder[a.riskLevel] ?? 9) - (riskOrder[b.riskLevel] ?? 9);
    if (rDiff !== 0) return rDiff;
    return (a.daysUntilStockout ?? 999) - (b.daysUntilStockout ?? 999);
  });

  return ranking.slice(0, limit);
};

/**
 * FIX 4: Resolve outstanding prediction outcomes.
 * Called nightly — checks whether predicted stockouts actually happened.
 */
const resolvePredictionOutcomes = async () => {
  const today = new Date();

  // Find all unresolved outcomes where the predicted stockout date has passed
  const outstanding = await prisma.predictionOutcome.findMany({
    where: { resolvedAt: null, predictedStockoutDate: { lte: today } },
  });

  for (const outcome of outstanding) {
    // Check actual current stock
    const actualStock = await getTotalStock(outcome.pharmacyId, outcome.medicineId);
    const actuallyOutOfStock = actualStock === 0;

    // Find the actual stockout date from transactions if stock did hit 0
    let actualStockoutDate = null;
    if (actuallyOutOfStock) {
      const lastSale = await prisma.stockTransaction.findFirst({
        where: {
          pharmacyId: outcome.pharmacyId,
          medicineId: outcome.medicineId,
          type: 'SALE',
          quantityAfter: 0,
        },
        orderBy: { createdAt: 'desc' },
      });
      actualStockoutDate = lastSale?.createdAt || today;
    }

    if (actualStockoutDate || today > outcome.predictedStockoutDate) {
      const predictedMs = outcome.predictedStockoutDate.getTime() - outcome.recordedAt.getTime();
      const predictedDaysActual = predictedMs / (1000 * 60 * 60 * 24);
      const actualDays = actualStockoutDate
        ? (actualStockoutDate.getTime() - outcome.recordedAt.getTime()) / (1000 * 60 * 60 * 24)
        : null;

      const errorPercent = actualDays !== null
        ? Math.abs((predictedDaysActual - actualDays) / Math.max(actualDays, 1)) * 100
        : null;

      await prisma.predictionOutcome.update({
        where: { id: outcome.id },
        data: {
          actualDays,
          actualStockoutDate,
          errorPercent: errorPercent !== null ? parseFloat(errorPercent.toFixed(1)) : null,
          resolvedAt: today,
        },
      }).catch(() => {});
    }
  }
};

/**
 * Get forecast accuracy metrics for a pharmacy.
 * Returns average error % per medicine over resolved outcomes.
 */
const getForecastAccuracy = async (pharmacyId) => {
  const outcomes = await prisma.predictionOutcome.findMany({
    where: { pharmacyId, resolvedAt: { not: null }, errorPercent: { not: null } },
    include: { medicine: { select: { id: true, name: true } } },
    orderBy: { resolvedAt: 'desc' },
    take: 100,
  });

  if (outcomes.length === 0) return { overallAccuracy: null, byMedicine: [], message: 'No resolved predictions yet.' };

  const totalError = outcomes.reduce((s, o) => s + (o.errorPercent || 0), 0);
  const overallAccuracy = Math.max(0, 100 - totalError / outcomes.length);

  // Group by medicine
  const byMedicine = {};
  for (const o of outcomes) {
    const key = o.medicineId;
    if (!byMedicine[key]) byMedicine[key] = { medicineId: key, medicineName: o.medicine?.name, errors: [] };
    byMedicine[key].errors.push(o.errorPercent);
  }

  const byMedicineList = Object.values(byMedicine).map((m) => ({
    medicineId: m.medicineId,
    medicineName: m.medicineName,
    sampleSize: m.errors.length,
    avgErrorPercent: parseFloat((m.errors.reduce((s, e) => s + e, 0) / m.errors.length).toFixed(1)),
    accuracy: parseFloat(Math.max(0, 100 - m.errors.reduce((s, e) => s + e, 0) / m.errors.length).toFixed(1)),
  }));

  byMedicineList.sort((a, b) => a.avgErrorPercent - b.avgErrorPercent);

  return {
    overallAccuracy: parseFloat(overallAccuracy.toFixed(1)),
    totalSamples: outcomes.length,
    byMedicine: byMedicineList,
  };
};

module.exports = {
  generateAllPredictions, generatePrediction,
  getLatestPredictions, getShortageRiskRanking,
  resolvePredictionOutcomes, getForecastAccuracy,
};
