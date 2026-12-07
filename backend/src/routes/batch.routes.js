const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/batch.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/', ctrl.getBatches);
router.get('/:id', ctrl.getOne);

router.post(
  '/',
  authorize('ADMIN', 'PHARMACY_MANAGER'),
  [
    body('pharmacyId').notEmpty().withMessage('Pharmacy ID required'),
    body('expiryDate').isISO8601().withMessage('Valid expiry date required'),
    body('quantity').isInt({ min: 1 }).withMessage('Quantity must be a positive integer'),
  ],
  validate,
  ctrl.registerBatch
);

router.patch(
  '/:id/adjust',
  authorize('ADMIN', 'PHARMACY_MANAGER'),
  [body('adjustment').isInt().withMessage('Adjustment must be an integer')],
  validate,
  ctrl.adjustStock
);

module.exports = router;
