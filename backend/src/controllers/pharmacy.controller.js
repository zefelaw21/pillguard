const prisma = require('../config/database');
const { success, created, notFound, badRequest } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');

// GET /api/pharmacies
const getAll = async (req, res) => {
  const pharmacies = await prisma.pharmacy.findMany({
    where: { isActive: true },
    include: {
      _count: { select: { users: true, medicineBatches: true } },
    },
    orderBy: { name: 'asc' },
  });
  return success(res, pharmacies);
};

// GET /api/pharmacies/:id
const getOne = async (req, res) => {
  const { id } = req.params;
  const pharmacy = await prisma.pharmacy.findUnique({
    where: { id },
    include: {
      users: { select: { id: true, name: true, email: true, role: true, isActive: true } },
      _count: { select: { medicineBatches: true } },
    },
  });
  if (!pharmacy) return notFound(res, 'Pharmacy not found');
  return success(res, pharmacy);
};

// POST /api/pharmacies
const create = async (req, res) => {
  const { name, address, phone } = req.body;
  const pharmacy = await prisma.pharmacy.create({
    data: { name, address, phone },
  });
  await auditLog(req.user.id, 'CREATE', 'Pharmacy', pharmacy.id, null, { name });
  return created(res, pharmacy, 'Pharmacy created successfully');
};

// PUT /api/pharmacies/:id
const update = async (req, res) => {
  const { id } = req.params;
  const { name, address, phone, isActive } = req.body;

  const existing = await prisma.pharmacy.findUnique({ where: { id } });
  if (!existing) return notFound(res, 'Pharmacy not found');

  const updated = await prisma.pharmacy.update({
    where: { id },
    data: { name, address, phone, isActive },
  });
  await auditLog(req.user.id, 'UPDATE', 'Pharmacy', id, existing, updated);
  return success(res, updated, 'Pharmacy updated');
};

// DELETE /api/pharmacies/:id  (soft delete)
const remove = async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.pharmacy.findUnique({ where: { id } });
  if (!existing) return notFound(res, 'Pharmacy not found');

  await prisma.pharmacy.update({ where: { id }, data: { isActive: false } });
  await auditLog(req.user.id, 'DELETE', 'Pharmacy', id, existing, null);
  return success(res, null, 'Pharmacy deactivated');
};

// GET /api/pharmacies/:id/inventory-summary
const inventorySummary = async (req, res) => {
  const { id } = req.params;
  const today = new Date();

  const batches = await prisma.medicineBatch.findMany({
    where: { pharmacyId: id, quantity: { gt: 0 } },
    include: { medicine: { select: { id: true, name: true, unit: true } } },
    orderBy: { expiryDate: 'asc' },
  });

  const summary = batches.map((b) => ({
    batchId: b.id,
    medicineId: b.medicineId,
    medicineName: b.medicine.name,
    unit: b.medicine.unit,
    quantity: b.quantity,
    expiryDate: b.expiryDate,
    daysUntilExpiry: Math.ceil((b.expiryDate - today) / (1000 * 60 * 60 * 24)),
  }));

  return success(res, { pharmacyId: id, batches: summary, total: summary.length });
};

module.exports = { getAll, getOne, create, update, remove, inventorySummary };
