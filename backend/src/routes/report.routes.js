const express = require('express');
const router = express.Router();
const prisma = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { success } = require('../utils/apiResponse');
const { getTotalStock } = require('../services/inventory.service');

router.use(authenticate);

// GET /api/reports/dashboard-summary
router.get('/dashboard-summary', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const today = new Date();
  const thirtyAgo = new Date(); thirtyAgo.setDate(thirtyAgo.getDate() - 30);
  const ninetyAhead = new Date(); ninetyAhead.setDate(ninetyAhead.getDate() + 90);
  const thirtyAhead = new Date(); thirtyAhead.setDate(thirtyAhead.getDate() + 30);

  const where = pharmacyId ? { pharmacyId } : {};

  const [
    totalBatches, totalStockResult, expiringSoon, expiredCount,
    salesThisMonth, totalMedicines, pharmacyCount
  ] = await Promise.all([
    prisma.medicineBatch.count({ where: { ...where, quantity: { gt: 0 }, expiryDate: { gt: today } } }),
    prisma.medicineBatch.aggregate({ where: { ...where, quantity: { gt: 0 }, expiryDate: { gt: today } }, _sum: { quantity: true } }),
    prisma.medicineBatch.count({ where: { ...where, quantity: { gt: 0 }, expiryDate: { lte: thirtyAhead, gt: today } } }),
    prisma.medicineBatch.count({ where: { ...where, quantity: { gt: 0 }, expiryDate: { lte: today } } }),
    prisma.dailySale.aggregate({ where: { ...where, saleDate: { gte: thirtyAgo } }, _sum: { quantity: true } }),
    prisma.medicine.count({ where: { isActive: true } }),
    req.user.role === 'ADMIN' ? prisma.pharmacy.count({ where: { isActive: true } }) : Promise.resolve(null),
  ]);

  const summary = {
    totalActiveBatches: totalBatches,
    totalStockUnits: totalStockResult._sum.quantity || 0,
    expiringSoon30Days: expiringSoon,
    expiredBatches: expiredCount,
    salesLast30Days: salesThisMonth._sum.quantity || 0,
    totalMedicineTypes: totalMedicines,
    ...(req.user.role === 'ADMIN' && { totalPharmacies: pharmacyCount }),
  };

  return success(res, summary);
});

// GET /api/reports/sales-trend?pharmacyId=&medicineId=&days=30
router.get('/sales-trend', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const { medicineId, days = 30 } = req.query;
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - parseInt(days));

  const sales = await prisma.dailySale.groupBy({
    by: ['saleDate'],
    where: {
      ...(pharmacyId && { pharmacyId }),
      ...(medicineId && { medicineId }),
      saleDate: { gte: fromDate },
    },
    _sum: { quantity: true },
    orderBy: { saleDate: 'asc' },
  });

  const trend = sales.map((s) => ({
    date: s.saleDate,
    totalSold: s._sum.quantity,
  }));

  return success(res, trend);
});

// GET /api/reports/top-medicines?pharmacyId=&limit=10
router.get('/top-medicines', async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const { limit = 10, days = 30 } = req.query;
  const fromDate = new Date(); fromDate.setDate(fromDate.getDate() - parseInt(days));

  const topSales = await prisma.dailySale.groupBy({
    by: ['medicineId'],
    where: { ...(pharmacyId && { pharmacyId }), saleDate: { gte: fromDate } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: parseInt(limit),
  });

  const medicineIds = topSales.map((s) => s.medicineId);
  const medicines = await prisma.medicine.findMany({ where: { id: { in: medicineIds } }, select: { id: true, name: true } });
  const medMap = Object.fromEntries(medicines.map((m) => [m.id, m]));

  const result = topSales.map((s) => ({
    medicineId: s.medicineId,
    medicineName: medMap[s.medicineId]?.name || 'Unknown',
    totalSold: s._sum.quantity,
    avgDailySales: parseFloat((s._sum.quantity / parseInt(days)).toFixed(2)),
  }));

  return success(res, result);
});

module.exports = router;
