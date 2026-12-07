const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/parLevel.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

// GET /api/par-levels?pharmacyId=
router.get('/', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.getAll);

// GET /api/par-levels/status?pharmacyId=   — reorder dashboard
router.get('/status', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.getReorderStatus);

// PUT /api/par-levels  — create or update
router.put(
  '/',
  authorize('ADMIN', 'PHARMACY_MANAGER'),
  [
    body('medicineId').notEmpty().withMessage('medicineId is required'),
    body('minQuantity').isInt({ min: 0 }).withMessage('minQuantity must be a non-negative integer'),
    body('reorderQuantity').isInt({ min: 1 }).withMessage('reorderQuantity must be at least 1'),
    body('leadTimeDays').optional().isInt({ min: 0 }).withMessage('leadTimeDays must be non-negative'),
  ],
  validate,
  ctrl.upsert
);

// DELETE /api/par-levels/:id
router.delete('/:id', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.remove);

module.exports = router;
