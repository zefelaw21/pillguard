const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/pharmacy.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/', authorize('ADMIN'), ctrl.getAll);
router.get('/:id', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.getOne);
router.get('/:id/inventory-summary', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.inventorySummary);

router.post(
  '/',
  authorize('ADMIN'),
  [body('name').trim().notEmpty().withMessage('Pharmacy name is required')],
  validate,
  ctrl.create
);

router.put(
  '/:id',
  authorize('ADMIN'),
  [body('name').optional().trim().notEmpty()],
  validate,
  ctrl.update
);

router.delete('/:id', authorize('ADMIN'), ctrl.remove);

module.exports = router;
