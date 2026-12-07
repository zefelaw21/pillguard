const express = require('express');
const router = express.Router();
const prisma = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { success } = require('../utils/apiResponse');

router.use(authenticate, authorize('ADMIN'));

router.get('/', async (req, res) => {
  const { entity, userId, limit = 50, offset = 0 } = req.query;
  const logs = await prisma.auditLog.findMany({
    where: {
      ...(entity && { entity }),
      ...(userId && { userId }),
    },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: parseInt(limit),
    skip: parseInt(offset),
  });
  return success(res, logs);
});

module.exports = router;
