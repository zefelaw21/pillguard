const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const ctrl = require('../controllers/medicine.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

router.get('/search', ctrl.search);
router.get('/', ctrl.getAll);
router.get('/:id', ctrl.getOne);

router.post(
  '/',
  authorize('ADMIN'),
  [body('name').trim().notEmpty().withMessage('Medicine name is required')],
  validate,
  ctrl.create
);

router.put('/:id', authorize('ADMIN'), ctrl.update);

module.exports = router;
