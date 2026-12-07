const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/sales.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/summary', ctrl.getSalesSummary);
router.get('/', ctrl.getSales);

router.post(
  '/',
  authorize('ADMIN', 'PHARMACY_MANAGER', 'SELLER'),
  [
    body('medicineId').notEmpty().withMessage('Medicine ID required'),
    body('quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
  ],
  validate,
  ctrl.recordSale
);

module.exports = router;
