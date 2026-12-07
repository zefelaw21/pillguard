/**
 * Reasoning Engine
 * ─────────────────────────────────────────────────────────────
 * Generates plain-language explanations for every AI prediction.
 *
 * Every prediction the system makes must be accompanied by:
 *   1. What was calculated (the number)
 *   2. How it was calculated (the method and data used)
 *   3. Why it matters (the business implication)
 *   4. What should be done (the recommended action)
 *   5. How confident we are (and why)
 *   6. What limitations apply (honest caveats)
 *
 * This keeps the AI grounded in real data and prevents the system
 * from presenting uncertain estimates as facts.
 */

const { format, addDays } = require('date-fns');

// ─────────────────────────────────────────────────────────────
// Shortage / Stockout Reasoning
// ─────────────────────────────────────────────────────────────

/**
 * Build a full reasoning object for a stockout prediction.
 */
const buildStockoutReasoning = ({
  medicineName,
  pharmacyName,
  currentStock,
  avgDailySales,
  daysUntilStockout,
  stockoutDate,
  riskLevel,
  method,
  dataPointsUsed,
  historyDays,
  confidenceLevel,
  insufficientData,
  usedNetworkFallback,
  parLevel,
  reorderStatus,
}) => {
  // ── Confidence description ───────────────────────────────
  const confidencePct = Math.round((confidenceLevel ?? 0) * 100);
  const confidenceLabel =
    confidencePct >= 80 ? 'high' :
    confidencePct >= 50 ? 'moderate' :
    confidencePct >= 20 ? 'low' : 'very low';

  const methodLabel = {
    LINEAR_REGRESSION:  'linear regression (trend-based)',
    WEIGHTED_MOVING_AVG: 'weighted moving average (recent sales weighted higher)',
    MOVING_AVG_7:        '7-day simple moving average',
    NETWORK_AVERAGE:     'network average from other pharmacies (provisional)',
    INSUFFICIENT_DATA:   'insufficient data',
  }[method] || method;

  // ── Build each section ───────────────────────────────────

  // 1. Calculation basis
  let calculation;
  if (insufficientData && !usedNetworkFallback) {
    calculation = `No reliable calculation possible. Only ${dataPointsUsed} day(s) of sales data exist for ${medicineName}.`;
  } else if (usedNetworkFallback) {
    calculation = `No local sales history for ${medicineName}. The estimated daily sales rate of ${avgDailySales} units/day is based on the average across other pharmacies in the network — not on actual sales at ${pharmacyName}.`;
  } else {
    calculation = `Current stock: ${currentStock} units. Average daily sales over the last ${historyDays} days (${dataPointsUsed} active sales days): ${avgDailySales} units/day. ` +
      `Estimated days until stockout: ${currentStock} ÷ ${avgDailySales} = ${daysUntilStockout} day(s).`;
  }

  // 2. Method explanation
  const methodExplanation = `Forecasting method: ${methodLabel}. ` +
    `Based on ${dataPointsUsed} day(s) of sales data out of ${historyDays} days analysed. ` +
    `Confidence level: ${confidencePct}% (${confidenceLabel}).`;

  // 3. Business implication
  let implication;
  if (insufficientData && !usedNetworkFallback) {
    implication = `Cannot determine shortage risk for ${medicineName} without sales history.`;
  } else if (riskLevel === 'OUT_OF_STOCK') {
    implication = `${medicineName} at ${pharmacyName} is currently out of stock. Customers cannot be served.`;
  } else if (riskLevel === 'CRITICAL') {
    implication = `${medicineName} at ${pharmacyName} is expected to run out ${
      stockoutDate ? `around ${format(new Date(stockoutDate), 'MMM d, yyyy')}` : 'very soon'
    } — in approximately ${daysUntilStockout} day(s). This is a critical shortage risk.`;
  } else if (riskLevel === 'HIGH') {
    implication = `${medicineName} at ${pharmacyName} may run out in approximately ${daysUntilStockout} day(s). Action is needed within the next few days.`;
  } else if (riskLevel === 'MEDIUM') {
    implication = `${medicineName} at ${pharmacyName} has approximately ${daysUntilStockout} day(s) of stock remaining. This should be monitored and a purchase planned.`;
  } else {
    implication = `${medicineName} at ${pharmacyName} has sufficient stock for approximately ${daysUntilStockout} day(s).`;
  }

  // 4. Recommended action
  let action;
  if (reorderStatus?.needsReorder) {
    action = `Place a purchase order NOW. With a ${reorderStatus.leadTimeDays}-day delivery lead time, ` +
      `stock will fall below the safety stock of ${reorderStatus.minQuantity} units before a new order arrives if you wait. ` +
      `Suggested order quantity: ${reorderStatus.suggestedOrderQty} units.`;
  } else if (riskLevel === 'OUT_OF_STOCK') {
    action = `Request emergency stock from the distributor or another pharmacy immediately.`;
  } else if (riskLevel === 'CRITICAL') {
    action = `Order restocking immediately. Consider requesting a transfer from another pharmacy if the distributor cannot supply in time.`;
  } else if (riskLevel === 'HIGH') {
    action = `Plan a purchase order within the next 2–3 days. Check whether the distributor has stock available.`;
  } else if (riskLevel === 'MEDIUM') {
    action = `Include ${medicineName} in your next regular purchase order. No immediate action required.`;
  } else {
    action = `No action required at this time. Continue monitoring.`;
  }

  // 5. Limitations / caveats
  const limitations = buildLimitations({ insufficientData, usedNetworkFallback, confidenceLevel, dataPointsUsed, method });

  return {
    calculation,
    methodExplanation,
    implication,
    action,
    limitations,
    confidencePct,
    confidenceLabel,
    // Single summary sentence (for compact display)
    summary: buildSummary({ medicineName, pharmacyName, daysUntilStockout, riskLevel, avgDailySales, stockoutDate, insufficientData, usedNetworkFallback }),
  };
};

// ─────────────────────────────────────────────────────────────
// Purchase Recommendation Reasoning
// ─────────────────────────────────────────────────────────────

const buildPurchaseReasoning = ({
  medicineName,
  pharmacyName,
  currentStock,
  avgDailySales,
  forecastDemand,
  suggestedPurchaseMin,
  suggestedPurchaseMax,
  horizonDays,
  trend,
  percentChange,
  safetyStock,
  parLevel,
  reorderStatus,
  confidenceLevel,
  dataPointsUsed,
  method,
  usedNetworkFallback,
  daysUntilStockout,
  externalCtx,   // ← real-world context (weather, disease pressure)
}) => {
  const confidencePct = Math.round((confidenceLevel ?? 0) * 100);

  // 1. How the demand forecast was calculated
  const demandCalculation =
    `Forecast demand for the next ${horizonDays} days: ${forecastDemand} units ` +
    `(${avgDailySales} units/day × ${horizonDays} days${trend === 'FAST_MOVING' ? `, +20% trend buffer` : trend === 'SLOW_MOVING' ? `, −10% trend reduction` : ''}).`;

  // 2. How the purchase quantity was derived
  const quantityDerivation =
    `Current stock: ${currentStock} units. ` +
    `Safety stock buffer: ${safetyStock} units. ` +
    `Required stock to cover ${horizonDays} days + safety stock: ${forecastDemand + safetyStock} units. ` +
    `Subtract current stock: ${forecastDemand + safetyStock} − ${currentStock} = ${suggestedPurchaseMin} units to purchase. ` +
    (parLevel?.reorderQuantity && parLevel.reorderQuantity > suggestedPurchaseMin
      ? `Rounded up to configured reorder quantity: ${parLevel.reorderQuantity} units.`
      : `A 15% upper buffer gives a range of ${suggestedPurchaseMin}–${suggestedPurchaseMax} units.`
    );

  // 3. Trend explanation
  let trendExplanation = '';
  if (trend === 'FAST_MOVING' && percentChange) {
    trendExplanation = `⚠️ Demand trend: ${medicineName} is selling ${percentChange}% faster than the previous period. ` +
      `A 20% buffer has been added to the forecast to account for this increase. ` +
      `This may indicate seasonal demand, a local health event, or increased prescriptions — monitor closely.`;
  } else if (trend === 'SLOW_MOVING' && percentChange) {
    trendExplanation = `📉 Demand trend: ${medicineName} is selling ${Math.abs(percentChange)}% slower than the previous period. ` +
      `The forecast has been reduced by 10% to avoid over-purchasing. ` +
      `Consider whether this is a temporary dip or a sustained change before ordering large quantities.`;
  } else if (trend === 'STABLE') {
    trendExplanation = `📊 Demand is stable. No trend adjustment applied.`;
  }

  // 4. Reorder context
  let reorderContext = '';
  if (reorderStatus?.needsReorder) {
    reorderContext = `🚨 This medicine has already reached its reorder point. ` +
      `With a ${reorderStatus.leadTimeDays}-day delivery lead time, ordering today means stock arrives in time. ` +
      `Delaying this order risks falling below the safety stock of ${safetyStock} units.`;
  } else if (daysUntilStockout) {
    reorderContext = `Current stock will last approximately ${daysUntilStockout} days at the current sales rate.`;
  }

  // 5. Real-world external context (weather + disease pressure)
  let externalContext = null;
  if (externalCtx) {
    const demandFactors = externalCtx.getMedicineDemandFactors(medicineName);

    // Weather summary
    const weatherSummary = externalCtx.weather
      ? `Current weather in ${externalCtx.city}: ${externalCtx.weather.current.condition}, ` +
        `${externalCtx.weather.current.temp_c}°C, humidity ${externalCtx.weather.current.humidity}%. ` +
        `Next 30 days outlook: ${externalCtx.weather.next30Days.outlook} ` +
        `(avg max ${externalCtx.weather.next30Days.avgMaxTemp}°C, ` +
        `${externalCtx.weather.next30Days.rainyDays} rainy days expected, ` +
        `${externalCtx.weather.next30Days.totalRain_mm}mm total rain).`
      : `Weather data unavailable for ${externalCtx.city}. Using seasonal patterns only.`;

    // Disease pressure affecting this specific medicine
    let diseasePressureText = '';
    if (demandFactors) {
      const highPressure = demandFactors.diseases.filter(d => d.pressure === 'HIGH' || d.pressure === 'RISING');
      if (highPressure.length > 0) {
        diseasePressureText = `Disease demand drivers for ${medicineName} this month (${externalCtx.currentMonth}): ` +
          highPressure.map(d =>
            `${d.disease.replace(/_/g, ' ')} [${d.pressure}] — ${d.reason}`
          ).join('; ') + '.';
      }
    }

    // Season context
    const seasonText = `Season: ${externalCtx.currentMonth} in ${externalCtx.region}, ${externalCtx.country}. ` +
      `Next month: ${externalCtx.nextMonth}.`;

    // Demand adjustment recommendation based on external signals
    let demandSignal = '';
    if (demandFactors?.demandBoost === 'HIGH') {
      demandSignal = `⚠️ External signals indicate HIGH demand pressure for ${medicineName} right now. ` +
        `Consider ordering toward the upper end of the suggested range (${suggestedPurchaseMax} units) ` +
        `to buffer against increased community consumption.`;
    } else if (demandFactors?.demandBoost === 'RISING') {
      demandSignal = `📈 External signals indicate RISING demand for ${medicineName} in the coming weeks. ` +
        `Monitor consumption closely and be ready to reorder sooner than scheduled.`;
    } else if (demandFactors?.demandBoost === 'MODERATE') {
      demandSignal = `External disease and weather signals show moderate demand pressure for ${medicineName}. ` +
        `The standard forecast range should be sufficient.`;
    } else {
      demandSignal = `No significant external demand drivers identified for ${medicineName} this month.`;
    }

    externalContext = {
      weatherSummary,
      seasonContext: seasonText,
      diseasePressure: diseasePressureText || `No high-pressure disease drivers identified for ${medicineName} this month.`,
      demandSignal,
      dataSource: externalCtx.weather
        ? `Weather: Open-Meteo real-time data (${externalCtx.weather.fetchedAt}). Disease patterns: Ethiopian Public Health seasonal calendar.`
        : `Weather unavailable. Disease patterns: Ethiopian Public Health seasonal calendar.`,
    };
  }

  // 6. Limitations
  const limitations = buildLimitations({ insufficientData: false, usedNetworkFallback, confidenceLevel, dataPointsUsed, method });

  return {
    demandCalculation,
    quantityDerivation,
    trendExplanation,
    reorderContext,
    externalContext,   // ← new section
    limitations,
    confidencePct,
    // Compact summary
    summary: suggestedPurchaseMin === 0
      ? `${medicineName} is sufficiently stocked for the next ${horizonDays} days. No purchase needed at this time.`
      : `Purchase ${suggestedPurchaseMin}–${suggestedPurchaseMax} units of ${medicineName} to cover ${horizonDays}-day demand plus safety stock.`,
  };
};

// ─────────────────────────────────────────────────────────────
// Expiry Risk Reasoning
// ─────────────────────────────────────────────────────────────

const buildExpiryReasoning = ({
  medicineName,
  pharmacyName,
  quantity,
  expiryDate,
  daysUntilExpiry,
  avgDailySales,
  expectedSalesBeforeExpiry,
  expectedUnsold,
  wasteRisk,
  riskLevel,
  suggestedDailyRate,
  redistributionFeasible,
  suggestedRecipients,
}) => {
  const expiryDateStr = format(new Date(expiryDate), 'MMMM d, yyyy');

  // 1. How waste was estimated
  const wasteCalculation =
    daysUntilExpiry <= 0
      ? `This batch has already expired as of ${expiryDateStr}.`
      : `Batch quantity: ${quantity} units. Expiry date: ${expiryDateStr} (${daysUntilExpiry} day(s) remaining). ` +
        `Average daily sales: ${avgDailySales} units/day. ` +
        `Expected sales before expiry: ${avgDailySales} × ${daysUntilExpiry} = ${expectedSalesBeforeExpiry} units. ` +
        `Estimated unsold quantity: ${quantity} − ${expectedSalesBeforeExpiry} = ${expectedUnsold} units (${wasteRisk}% of batch).`;

  // 2. Business implication
  let implication;
  if (riskLevel === 'EXPIRED') {
    implication = `This batch is expired and must be removed immediately. It cannot be sold or redistributed.`;
  } else if (riskLevel === 'CRITICAL') {
    implication = `Approximately ${expectedUnsold} units (${wasteRisk}% of this batch) of ${medicineName} at ${pharmacyName} ` +
      `are at high risk of being wasted if no action is taken before expiry on ${expiryDateStr}.`;
  } else if (riskLevel === 'HIGH') {
    implication = `A significant portion of this batch (${expectedUnsold} units, ${wasteRisk}%) may remain unsold before expiry. ` +
      `Action is recommended but not yet urgent.`;
  } else if (riskLevel === 'MEDIUM') {
    implication = `Some waste is possible (${expectedUnsold} units, ${wasteRisk}%), but current sales may be sufficient to clear most of the stock.`;
  } else {
    implication = `This batch is expected to be fully sold before expiry at the current sales rate. No waste risk.`;
  }

  // 3. Recommended action
  let action;
  if (riskLevel === 'EXPIRED') {
    action = `Remove this batch from inventory immediately. Record the disposal according to pharmacy regulations.`;
  } else if (redistributionFeasible && suggestedRecipients?.length > 0) {
    const topRecipient = suggestedRecipients[0];
    action = `Redistribution is recommended. ${topRecipient.pharmacyName} is running low ` +
      `(~${topRecipient.daysOfSupply} days of supply left) and could use approximately ` +
      `${topRecipient.suggestedQty} units before this batch expires. ` +
      `Initiate a transfer request to ${topRecipient.pharmacyName}.`;
  } else if (suggestedDailyRate && riskLevel !== 'LOW') {
    action = `Consider increasing daily sales to approximately ${suggestedDailyRate} units/day to clear this batch before expiry. ` +
      `No pharmacies in the network currently have a shortage that would make redistribution practical.`;
  } else {
    action = `No action required. Continue monitoring.`;
  }

  // 4. Limitations
  const limitations = [
    `This estimate is based on the current average daily sales rate of ${avgDailySales} units/day. ` +
    `A change in sales rate — for example due to increased prescriptions or promotional activity — would change this estimate.`,
    `Redistribution suggestions are based on current stock levels at other pharmacies. Availability may change.`,
    `All redistribution and disposal decisions must be reviewed and approved by authorised pharmacy personnel.`,
  ];

  return {
    wasteCalculation,
    implication,
    action,
    limitations,
    // Compact summary
    summary: riskLevel === 'EXPIRED'
      ? `${medicineName} batch at ${pharmacyName} has expired — remove immediately.`
      : riskLevel === 'LOW'
        ? `${medicineName} batch at ${pharmacyName} expected to be fully sold before expiry. No action needed.`
        : `${medicineName} at ${pharmacyName}: ~${expectedUnsold} units (${wasteRisk}%) may expire unsold by ${expiryDateStr}.`,
  };
};

// ─────────────────────────────────────────────────────────────
// Redistribution Reasoning
// ─────────────────────────────────────────────────────────────

const buildRedistributionReasoning = ({
  medicineName,
  requesterPharmacyName,
  requesterDaysLeft,
  supplierPharmacyName,
  supplierTotalStock,
  supplierSafeTransferable,
  suggestedTransferQty,
  supplierAvgDailySales,
  supplierReserveStock,
  supplierDaysAfterTransfer,
  riskAfterTransfer,
  parLevelConfigured,
}) => {
  // 1. Why the requesting pharmacy needs stock
  const needExplanation =
    `${requesterPharmacyName} ${
      requesterDaysLeft !== null
        ? `is expected to run out of ${medicineName} in approximately ${requesterDaysLeft} day(s)`
        : `has critically low stock of ${medicineName}`
    } and requires a transfer.`;

  // 2. Why this supplier was selected
  const supplierExplanation =
    `${supplierPharmacyName} has ${supplierTotalStock} units in stock. ` +
    `At their average daily sales rate of ${supplierAvgDailySales} units/day, ` +
    `they need to keep ${supplierReserveStock} units as a reserve ` +
    `(${parLevelConfigured ? 'based on their configured par level and lead time' : 'based on the system default reserve of 14 days'}). ` +
    `Safe transferable quantity: ${supplierTotalStock} − ${supplierReserveStock} = ${supplierSafeTransferable} units.`;

  // 3. After-transfer impact on the supplier
  const supplierImpact =
    `After transferring ${suggestedTransferQty} units, ${supplierPharmacyName} would have ` +
    `${supplierTotalStock - suggestedTransferQty} units remaining, ` +
    `sufficient for approximately ${supplierDaysAfterTransfer ?? '—'} day(s). ` +
    `Their risk level after the transfer: ${riskAfterTransfer}.`;

  // 4. Recommended action
  const action =
    `Transfer ${suggestedTransferQty} units of ${medicineName} from ${supplierPharmacyName} to ${requesterPharmacyName}. ` +
    `This transfer must be approved before any inventory is updated.`;

  // 5. Important caveats
  const limitations = [
    `This recommendation is based on current stock levels and recent sales rates. Both may change.`,
    `Only batches with more than 60 days of shelf life are included in the suggested transfer quantity.`,
    `The transfer must go through the approval workflow. Inventory is only updated after both parties confirm.`,
    `${supplierPharmacyName} should not approve this transfer if their own situation has changed since this recommendation was generated.`,
  ];

  return {
    needExplanation,
    supplierExplanation,
    supplierImpact,
    action,
    limitations,
    summary: `Transfer ${suggestedTransferQty} units of ${medicineName} from ${supplierPharmacyName} → ${requesterPharmacyName}.`,
  };
};

// ─────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────

const buildLimitations = ({ insufficientData, usedNetworkFallback, confidenceLevel, dataPointsUsed, method }) => {
  const limits = [];

  if (usedNetworkFallback) {
    limits.push(
      `⚠️ PROVISIONAL ESTIMATE: This forecast uses the network average because fewer than 7 days of local sales history exist. ` +
      `It may not reflect actual demand at this pharmacy. Record at least 7 days of sales to generate a local forecast.`
    );
  }

  if (insufficientData) {
    limits.push(`No reliable prediction is possible with only ${dataPointsUsed} day(s) of sales data.`);
    return limits;
  }

  const confidencePct = Math.round((confidenceLevel ?? 0) * 100);

  if (confidencePct < 50) {
    limits.push(
      `Confidence is ${confidencePct}% — this estimate should be treated as a rough guide, not a precise forecast. ` +
      `More sales history will improve reliability.`
    );
  }

  limits.push(
    `This forecast assumes the current sales rate continues. It does not account for sudden demand changes, ` +
    `seasonal factors, or supply disruptions.`
  );

  if (method === 'MOVING_AVG_7' || method === 'WEIGHTED_MOVING_AVG') {
    limits.push(
      `The forecast is based on a ${dataPointsUsed}-day window. Longer history (30+ days) would allow ` +
      `trend-based modelling and improve accuracy.`
    );
  }

  limits.push(
    `All predictions are estimates. Authorised pharmacy staff must review and approve any purchasing or redistribution decisions.`
  );

  return limits;
};

const buildSummary = ({ medicineName, pharmacyName, daysUntilStockout, riskLevel, avgDailySales, stockoutDate, insufficientData, usedNetworkFallback }) => {
  if (insufficientData && !usedNetworkFallback) {
    return `${medicineName} at ${pharmacyName}: Insufficient data for a reliable forecast.`;
  }
  if (usedNetworkFallback) {
    return `${medicineName} at ${pharmacyName}: Provisional estimate — ${daysUntilStockout ?? '?'} days of stock (network average used, low confidence).`;
  }
  if (riskLevel === 'OUT_OF_STOCK') {
    return `${medicineName} at ${pharmacyName} is OUT OF STOCK.`;
  }
  if (daysUntilStockout === null) {
    return `${medicineName} at ${pharmacyName}: Stock duration unknown.`;
  }
  const dateStr = stockoutDate ? ` (around ${format(new Date(stockoutDate), 'MMM d, yyyy')})` : '';
  return `${medicineName} at ${pharmacyName}: ~${daysUntilStockout} days of stock remaining${dateStr}, selling at ${avgDailySales} units/day.`;
};

module.exports = {
  buildStockoutReasoning,
  buildPurchaseReasoning,
  buildExpiryReasoning,
  buildRedistributionReasoning,
};
