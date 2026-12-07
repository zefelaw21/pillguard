const prisma = require('../config/database');
const { success, created, badRequest } = require('../utils/apiResponse');
const { deductSaleFEFO, getTotalStock } = require('../services/inventory.service');
const { auditLog } = require('../services/audit.service');
const { emitToPharmacy } = require('../services/socket.service');

// POST /api/sales  — record a sale
const recordSale = async (req, res) => {
  const { medicineId, quantity, notes } = req.body;

  // Always use the logged-in user's own pharmacy — no client-sent pharmacyId for safety
  const resolvedPharmacyId = req.user.role === 'ADMIN'
    ? (req.body.pharmacyId || req.user.pharmacyId)
    : req.user.pharmacyId;

  if (!resolvedPharmacyId) return badRequest(res, 'No pharmacy assigned to this user');
  if (!medicineId) return badRequest(res, 'Medicine ID is required');
  if (!quantity || quantity <= 0) return badRequest(res, 'Quantity must be greater than 0');

  // Check available stock
  const available = await getTotalStock(resolvedPharmacyId, medicineId);
  if (available < quantity) {
    return badRequest(res, `Insufficient stock. Available: ${available} units`);
  }

  // Run inside a transaction — deduct stock and record sale atomically
  const sale = await prisma.$transaction(async (tx) => {
    await deductSaleFEFO(tx, resolvedPharmacyId, medicineId, quantity);

    return tx.dailySale.create({
      data: {
        pharmacyId: resolvedPharmacyId,
        medicineId,
        soldById: req.user.id,
        quantity,
        saleDate: new Date(),   // always the current server time — no manual input
        notes: notes || null,
      },
    });
  });

  // Real-time socket alerts
  const newStock = await getTotalStock(resolvedPharmacyId, medicineId);
  const medicine = await prisma.medicine.findUnique({
    where: { id: medicineId },
    select: { name: true },
  });

  if (newStock === 0) {
    emitToPharmacy(resolvedPharmacyId, 'stock:out', {
      medicineId, medicineName: medicine?.name, pharmacyId: resolvedPharmacyId,
    });
  } else if (newStock < 50) {
    emitToPharmacy(resolvedPharmacyId, 'stock:low', {
      medicineId, medicineName: medicine?.name, currentStock: newStock, pharmacyId: resolvedPharmacyId,
    });
  }

  await auditLog(req.user.id, 'RECORD_SALE', 'DailySale', sale.id, null, { medicineId, quantity });
  return created(res, { sale, remainingStock: newStock }, 'Sale recorded successfully');
};

// GET /api/sales
const getSales = async (req, res) => {
  const { medicineId, from, to, limit = 100, offset = 0 } = req.query;
  const resolvedPharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;

  const where = {
    ...(resolvedPharmacyId && { pharmacyId: resolvedPharmacyId }),
    ...(medicineId && { medicineId }),
    ...(from || to ? {
      saleDate: {
        ...(from && { gte: new Date(from) }),
        ...(to && { lte: new Date(to) }),
      },
    } : {}),
  };

  const [sales, total] = await Promise.all([
    prisma.dailySale.findMany({
      where,
      include: {
        medicine: { select: { id: true, name: true, unit: true } },
        pharmacy: { select: { id: true, name: true } },
        soldBy: { select: { id: true, name: true } },
      },
      orderBy: { saleDate: 'desc' },
      take: parseInt(limit),
      skip: parseInt(offset),
    }),
    prisma.dailySale.count({ where }),
  ]);

  return success(res, { sales, total, limit: parseInt(limit), offset: parseInt(offset) });
};

// GET /api/sales/summary
const getSalesSummary = async (req, res) => {
  const { medicineId, period = 30 } = req.query;
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const days = parseInt(period);
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - days);

  const where = {
    saleDate: { gte: fromDate },
    ...(pharmacyId && { pharmacyId }),
    ...(medicineId && { medicineId }),
  };

  const sales = await prisma.dailySale.groupBy({
    by: ['medicineId', 'pharmacyId'],
    where,
    _sum: { quantity: true },
    _count: { id: true },
  });

  const medicineIds = [...new Set(sales.map((s) => s.medicineId))];
  const medicines = await prisma.medicine.findMany({
    where: { id: { in: medicineIds } },
    select: { id: true, name: true, unit: true },
  });
  const medMap = Object.fromEntries(medicines.map((m) => [m.id, m]));

  const result = sales.map((s) => ({
    medicineId: s.medicineId,
    medicineName: medMap[s.medicineId]?.name || 'Unknown',
    unit: medMap[s.medicineId]?.unit || 'units',
    pharmacyId: s.pharmacyId,
    totalSold: s._sum.quantity,
    transactions: s._count.id,
    avgDailySales: parseFloat((s._sum.quantity / days).toFixed(2)),
    periodDays: days,
  }));

  return success(res, result);
};

module.exports = { recordSale, getSales, getSalesSummary };
