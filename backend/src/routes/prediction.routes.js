const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/prediction.controller');
const { authenticate, authorize } = require('../middleware/auth');
const { getForecastAccuracy, generateAllPredictions } = require('../ai/forecasting/predictionService');
const { success } = require('../utils/apiResponse');

router.use(authenticate);

router.get('/', ctrl.getPredictions);
router.get('/shortage-ranking', authorize('ADMIN'), ctrl.shortageRanking);
router.get('/expiry-risk', ctrl.expiryRisk);
router.get('/purchase-recommendations', ctrl.purchaseRecommendations);
router.post('/generate', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.generate);

// POST /api/predictions/generate-all — admin triggers full network-wide prediction run
router.post('/generate-all', authorize('ADMIN'), async (req, res) => {
  try {
    const results = await generateAllPredictions();
    return success(res, { generated: results.length }, `Generated ${results.length} predictions`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/predictions/accuracy?pharmacyId=
// Returns forecast accuracy metrics based on resolved prediction outcomes
router.get('/accuracy', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  if (!pharmacyId) {
    return success(res, { overallAccuracy: null, byMedicine: [], message: 'Select a pharmacy to view accuracy.' });
  }
  const accuracy = await getForecastAccuracy(pharmacyId);
  return success(res, accuracy);
});

module.exports = router;
