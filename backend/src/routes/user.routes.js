const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.getAll);
router.get('/:id', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.getOne);

router.post(
  '/',
  authorize('ADMIN', 'PHARMACY_MANAGER'),
  [
    body('name').trim().notEmpty(),
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
    body('role').isIn(['ADMIN', 'PHARMACY_MANAGER', 'SELLER']),
  ],
  validate,
  ctrl.create
);

router.put('/:id', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.update);
router.delete('/:id', authorize('ADMIN', 'PHARMACY_MANAGER'), ctrl.remove);

module.exports = router;
