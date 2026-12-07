const express = require('express');
const router = express.Router();
const prisma = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { success } = require('../utils/apiResponse');

router.use(authenticate);

// GET /api/alerts
router.get('/', async (req, res) => {
  const { unreadOnly, limit = 50 } = req.query;
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;

  const where = {
    OR: [
      { userId: req.user.id },
      ...(pharmacyId ? [{ pharmacyId, userId: null }] : []),
    ],
    isDismissed: false,
    ...(unreadOnly === 'true' && { isRead: false }),
  };

  const alerts = await prisma.alert.findMany({
    where,
    include: {
      medicine: { select: { id: true, name: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    take: parseInt(limit),
  });

  return success(res, alerts);
});

// PATCH /api/alerts/:id/read
router.patch('/:id/read', async (req, res) => {
  await prisma.alert.updateMany({
    where: { id: req.params.id, OR: [{ userId: req.user.id }, { pharmacyId: req.user.pharmacyId }] },
    data: { isRead: true },
  });
  return success(res, null, 'Alert marked as read');
});

// PATCH /api/alerts/read-all
router.patch('/read-all', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? undefined : req.user.pharmacyId;
  await prisma.alert.updateMany({
    where: {
      OR: [{ userId: req.user.id }, ...(pharmacyId ? [{ pharmacyId }] : [])],
      isRead: false,
    },
    data: { isRead: true },
  });
  return success(res, null, 'All alerts marked as read');
});

// PATCH /api/alerts/:id/dismiss
router.patch('/:id/dismiss', async (req, res) => {
  await prisma.alert.updateMany({
    where: { id: req.params.id, OR: [{ userId: req.user.id }, { pharmacyId: req.user.pharmacyId }] },
    data: { isDismissed: true },
  });
  return success(res, null, 'Alert dismissed');
});

// GET /api/alerts/unread-count
router.get('/unread-count', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? undefined : req.user.pharmacyId;
  const count = await prisma.alert.count({
    where: {
      OR: [{ userId: req.user.id }, ...(pharmacyId ? [{ pharmacyId }] : [])],
      isRead: false,
      isDismissed: false,
    },
  });
  return success(res, { count });
});

module.exports = router;
