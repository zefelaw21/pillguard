const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/transfer.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/suggestions', ctrl.getSuggestions);
router.get('/redistribution-opportunities', authorize('ADMIN'), ctrl.redistributionOpportunities);
router.get('/', ctrl.getTransfers);
router.get('/:id', ctrl.getOne);

router.post(
  '/',
  authorize('ADMIN', 'PHARMACY_MANAGER'),
  [
    body('items').isArray({ min: 1 }).withMessage('At least one item required'),
    body('items.*.medicineId').notEmpty(),
    body('items.*.requestedQty').isInt({ min: 1 }),
  ],
  validate,
  ctrl.createRequest
);

router.patch('/:id/approve', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.approve);
router.patch('/:id/reject', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.reject);
router.patch('/:id/complete', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.complete);

module.exports = router;
