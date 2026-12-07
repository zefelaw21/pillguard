const prisma = require('../config/database');
const { success } = require('../utils/apiResponse');
const { getTotalStock } = require('../services/inventory.service');

// GET /api/inventory?pharmacyId=
// Returns full inventory grouped by medicine for a pharmacy
const getInventory = async (req, res) => {
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;

  const batches = await prisma.medicineBatch.findMany({
    where: {
      ...(pharmacyId && { pharmacyId }),
      quantity: { gt: 0 },
      expiryDate: { gt: new Date() },
    },
    include: {
      medicine: { select: { id: true, name: true, unit: true, category: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: [{ medicineId: 'asc' }, { expiryDate: 'asc' }],
  });

  // Group by medicine
  const grouped = {};
  for (const batch of batches) {
    const key = `${batch.pharmacyId}__${batch.medicineId}`;
    if (!grouped[key]) {
      grouped[key] = {
        medicineId: batch.medicineId,
        medicineName: batch.medicine.name,
        unit: batch.medicine.unit,
        category: batch.medicine.category,
        pharmacyId: batch.pharmacyId,
        pharmacyName: batch.pharmacy.name,
        totalQuantity: 0,
        batches: [],
        earliestExpiry: null,
      };
    }
    grouped[key].totalQuantity += batch.quantity;
    grouped[key].batches.push({
      batchId: batch.id,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      batchNumber: batch.batchNumber,
    });
    if (!grouped[key].earliestExpiry || batch.expiryDate < grouped[key].earliestExpiry) {
      grouped[key].earliestExpiry = batch.expiryDate;
    }
  }

  return success(res, Object.values(grouped));
};

// GET /api/inventory/network  (admin only — all pharmacies)
const getNetworkInventory = async (req, res) => {
  const { medicineId } = req.query;

  const batches = await prisma.medicineBatch.groupBy({
    by: ['pharmacyId', 'medicineId'],
    where: {
      ...(medicineId && { medicineId }),
      quantity: { gt: 0 },
      expiryDate: { gt: new Date() },
    },
    _sum: { quantity: true },
  });

  const pharmacyIds = [...new Set(batches.map((b) => b.pharmacyId))];
  const medicineIds = [...new Set(batches.map((b) => b.medicineId))];

  const [pharmacies, medicines] = await Promise.all([
    prisma.pharmacy.findMany({ where: { id: { in: pharmacyIds } }, select: { id: true, name: true } }),
    prisma.medicine.findMany({ where: { id: { in: medicineIds } }, select: { id: true, name: true, unit: true } }),
  ]);

  const pharmMap = Object.fromEntries(pharmacies.map((p) => [p.id, p]));
  const medMap = Object.fromEntries(medicines.map((m) => [m.id, m]));

  const result = batches.map((b) => ({
    pharmacyId: b.pharmacyId,
    pharmacyName: pharmMap[b.pharmacyId]?.name || 'Unknown',
    medicineId: b.medicineId,
    medicineName: medMap[b.medicineId]?.name || 'Unknown',
    unit: medMap[b.medicineId]?.unit || 'units',
    totalQuantity: b._sum.quantity,
  }));

  return success(res, result);
};

// GET /api/inventory/expiring?days=30&pharmacyId=
const getExpiring = async (req, res) => {
  const days = parseInt(req.query.days) || 30;
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;
  const today = new Date();
  const threshold = new Date();
  threshold.setDate(threshold.getDate() + days);

  const batches = await prisma.medicineBatch.findMany({
    where: {
      ...(pharmacyId && { pharmacyId }),
      quantity: { gt: 0 },
      expiryDate: { lte: threshold },
    },
    include: {
      medicine: { select: { id: true, name: true, unit: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: { expiryDate: 'asc' },
  });

  const result = batches.map((b) => ({
    ...b,
    daysUntilExpiry: Math.ceil((b.expiryDate - today) / (1000 * 60 * 60 * 24)),
    isExpired: b.expiryDate <= today,
  }));

  return success(res, result);
};

// GET /api/inventory/transactions?pharmacyId=&batchId=
const getTransactions = async (req, res) => {
  const { batchId, limit = 50, offset = 0 } = req.query;
  const pharmacyId = req.user.role === 'ADMIN' ? req.query.pharmacyId : req.user.pharmacyId;

  const transactions = await prisma.stockTransaction.findMany({
    where: {
      ...(pharmacyId && { pharmacyId }),
      ...(batchId && { batchId }),
    },
    include: {
      batch: { include: { medicine: { select: { id: true, name: true } } } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: parseInt(limit),
    skip: parseInt(offset),
  });

  return success(res, transactions);
};

module.exports = { getInventory, getNetworkInventory, getExpiring, getTransactions };
