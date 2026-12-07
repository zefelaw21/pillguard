const cron = require('node-cron');
const logger = require('../utils/logger');
const { generateAllPredictions } = require('../ai/forecasting/predictionService');
const { analyzeExpiryRisk } = require('../ai/recommendations/expiryAnalysis');
const { createAlert } = require('../services/alert.service');
const { getParLevel } = require('../services/parLevel.service');
const prisma = require('../config/database');

const startCronJobs = () => {

  // ── Nightly at 2am: generate predictions + lead-time aware alerts ──
  cron.schedule(process.env.PREDICTION_CRON || '0 2 * * *', async () => {
    logger.info('⏰ Running nightly prediction job...');
    try {
      const results = await generateAllPredictions();
      logger.info(`✅ Predictions generated: ${results.length}`);

      for (const r of results) {
        if (!r || r.forecast.insufficientData) continue;

        const { riskLevel, prediction, forecast: fc } = r;
        const medicine = await prisma.medicine.findUnique({
          where: { id: prediction.medicineId }, select: { name: true },
        });
        const pharmacy = await prisma.pharmacy.findUnique({
          where: { id: prediction.pharmacyId }, select: { name: true },
        });

        // ── FIX 1: Use lead-time aware reorder status ────────
        const parLevel = await getParLevel(prediction.pharmacyId, prediction.medicineId);
        const reorderStatus = fc.reorderStatus;
        const needsReorderNow = reorderStatus?.needsReorder ?? false;

        if (riskLevel === 'OUT_OF_STOCK') {
          await createAlert({
            pharmacyId: prediction.pharmacyId,
            medicineId: prediction.medicineId,
            type: 'STOCKOUT_IMMINENT',
            priority: 'CRITICAL',
            title: `🚨 Out of Stock: ${medicine?.name}`,
            message: `${medicine?.name} at ${pharmacy?.name} has run out of stock.`,
            metadata: { currentStock: prediction.currentStock, avgDailySales: prediction.avgDailySales },
          });

        } else if (needsReorderNow) {
          // Lead-time aware: alert fires when reorder point is crossed, not just at zero
          const leadDays = parLevel?.leadTimeDays ?? 3;
          await createAlert({
            pharmacyId: prediction.pharmacyId,
            medicineId: prediction.medicineId,
            type: 'LOW_STOCK',
            priority: 'CRITICAL',
            title: `⚠️ Reorder Required: ${medicine?.name}`,
            message: `${medicine?.name} at ${pharmacy?.name} has reached its reorder point. ` +
              `With a ${leadDays}-day delivery lead time, an order must be placed NOW to avoid a shortage. ` +
              `Current stock: ${prediction.currentStock} · Reorder point: ${reorderStatus?.reorderPoint}.`,
            metadata: {
              currentStock: prediction.currentStock,
              reorderPoint: reorderStatus?.reorderPoint,
              leadTimeDays: leadDays,
              suggestedOrderQty: reorderStatus?.suggestedOrderQty,
              avgDailySales: prediction.avgDailySales,
            },
          });

        } else if (riskLevel === 'CRITICAL') {
          await createAlert({
            pharmacyId: prediction.pharmacyId,
            medicineId: prediction.medicineId,
            type: 'LOW_STOCK',
            priority: 'HIGH',
            title: `⚠️ Critical Stock: ${medicine?.name}`,
            message: `${medicine?.name} at ${pharmacy?.name} is expected to run out in approximately ` +
              `${Math.round(prediction.predictedValue)} day(s).`,
            metadata: {
              daysLeft: prediction.predictedValue,
              avgDailySales: prediction.avgDailySales,
              currentStock: prediction.currentStock,
            },
          });
        }

        // ── Alert if used network fallback (new pharmacy/medicine) ──
        if (fc.usedNetworkFallback) {
          await createAlert({
            pharmacyId: prediction.pharmacyId,
            medicineId: prediction.medicineId,
            type: 'PURCHASE_RECOMMENDATION',
            priority: 'LOW',
            title: `ℹ️ Network Estimate Used: ${medicine?.name}`,
            message: `Insufficient local sales history for ${medicine?.name}. ` +
              `Forecast is based on the network average. ` +
              `Record at least 7 days of sales to improve accuracy.`,
            metadata: { method: prediction.method, confidence: prediction.confidenceLevel },
          });
        }
      }

      logger.info('✅ Prediction alerts processed');
    } catch (err) {
      logger.error('Prediction job failed', { error: err.message });
    }
  });

  // ── Every 6 hours: expiry check with redistribution cross-check ──
  cron.schedule(process.env.NOTIFICATION_CRON || '0 */6 * * *', async () => {
    logger.info('⏰ Running expiry check job...');
    try {
      const pharmacies = await prisma.pharmacy.findMany({ where: { isActive: true } });

      for (const pharmacy of pharmacies) {
        // analyzeExpiryRisk now internally checks redistribution feasibility (Fix 5)
        const expiryRisks = await analyzeExpiryRisk(pharmacy.id, 30);

        for (const risk of expiryRisks) {
          if (risk.riskLevel === 'EXPIRED') {
            await createAlert({
              pharmacyId: pharmacy.id,
              medicineId: risk.medicineId,
              type: 'EXPIRED',
              priority: 'CRITICAL',
              title: `❌ Expired: ${risk.medicineName}`,
              message: `${risk.medicineName} at ${pharmacy.name} (Batch: ${risk.batchNumber || risk.batchId.slice(0, 8)}) has expired and must be removed immediately.`,
              metadata: { batchId: risk.batchId, quantity: risk.quantity },
            });

          } else if (risk.riskLevel === 'CRITICAL' || risk.riskLevel === 'HIGH') {
            const priority = risk.riskLevel === 'CRITICAL' ? 'HIGH' : 'MEDIUM';

            // If redistribution can resolve it, lower the alert priority
            const finalPriority = risk.redistributionFeasible ? 'LOW' : priority;

            await createAlert({
              pharmacyId: pharmacy.id,
              medicineId: risk.medicineId,
              type: 'NEAR_EXPIRY',
              priority: finalPriority,
              title: `${risk.redistributionFeasible ? '📦' : '⚠️'} Near Expiry: ${risk.medicineName}`,
              message: risk.recommendation,
              metadata: {
                batchId: risk.batchId,
                daysUntilExpiry: risk.daysUntilExpiry,
                quantity: risk.quantity,
                expectedUnsold: risk.expectedUnsold,
                wasteRiskPercent: risk.wasteRisk,
                redistributionFeasible: risk.redistributionFeasible,
                suggestedRecipients: risk.suggestedRecipients,
              },
            });
          }
        }
      }

      logger.info('✅ Expiry check complete');
    } catch (err) {
      logger.error('Expiry check job failed', { error: err.message });
    }
  });

  logger.info('✅ All cron jobs scheduled');
};

module.exports = { startCronJobs };
