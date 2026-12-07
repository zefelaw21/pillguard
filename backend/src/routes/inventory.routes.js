const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/inventory.controller');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', ctrl.getInventory);
router.get('/network', authorize('ADMIN'), ctrl.getNetworkInventory);
router.get('/expiring', ctrl.getExpiring);
router.get('/transactions', ctrl.getTransactions);

module.exports = router;
