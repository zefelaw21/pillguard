const { success } = require('../utils/apiResponse');
const { generatePrediction, getLatestPredictions, getShortageRiskRanking } = require('../ai/forecasting/predictionService');
const { analyzeExpiryRisk } = require('../ai/recommendations/expiryAnalysis');
const { getPurchaseRecommendations } = require('../ai/recommendations/purchaseRecommendations');

// GET /api/predictions?pharmacyId=&medicineId=
const getPredictions = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const { medicineId } = req.query;
  const predictions = await getLatestPredictions(pharmacyId, medicineId);
  return success(res, predictions);
};

// POST /api/predictions/generate  — trigger on-demand prediction
const generate = async (req, res) => {
  const { pharmacyId, medicineId } = req.body;
  const resolvedPharmacyId = req.user.role === 'ADMIN' ? pharmacyId : req.user.pharmacyId;
  const result = await generatePrediction(resolvedPharmacyId, medicineId);
  return success(res, result, 'Prediction generated');
};

// GET /api/predictions/shortage-ranking
const shortageRanking = async (req, res) => {
  const { limit = 20 } = req.query;
  const ranking = await getShortageRiskRanking(parseInt(limit));
  return success(res, ranking);
};

// GET /api/predictions/expiry-risk?pharmacyId=&days=90
const expiryRisk = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const days = parseInt(req.query.days) || 90;
  const result = await analyzeExpiryRisk(pharmacyId, days);
  return success(res, result);
};

// GET /api/predictions/purchase-recommendations?pharmacyId=
const purchaseRecommendations = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const result = await getPurchaseRecommendations(pharmacyId);
  return success(res, result);
};

module.exports = { getPredictions, generate, shortageRanking, expiryRisk, purchaseRecommendations };
