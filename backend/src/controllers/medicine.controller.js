const prisma = require('../config/database');
const { success, created, notFound, badRequest } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');

// GET /api/medicines
const getAll = async (req, res) => {
  const medicines = await prisma.medicine.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });
  return success(res, medicines);
};

// GET /api/medicines/:id
const getOne = async (req, res) => {
  const medicine = await prisma.medicine.findUnique({ where: { id: req.params.id } });
  if (!medicine) return notFound(res, 'Medicine not found');
  return success(res, medicine);
};

// POST /api/medicines  (admin creates master catalogue entries)
const create = async (req, res) => {
  const { name, genericName, category, unit, description } = req.body;
  const medicine = await prisma.medicine.create({
    data: { name, genericName, category, unit: unit || 'units', description },
  });
  await auditLog(req.user.id, 'CREATE', 'Medicine', medicine.id, null, { name });
  return created(res, medicine, 'Medicine added to catalogue');
};

// PUT /api/medicines/:id
const update = async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) return notFound(res, 'Medicine not found');

  const updated = await prisma.medicine.update({
    where: { id },
    data: req.body,
  });
  await auditLog(req.user.id, 'UPDATE', 'Medicine', id, existing, updated);
  return success(res, updated);
};

// GET /api/medicines/search?q=para
const search = async (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) return badRequest(res, 'Search query must be at least 2 characters');

  const results = await prisma.medicine.findMany({
    where: {
      isActive: true,
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { genericName: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: { name: 'asc' },
    take: 20,
  });
  return success(res, results);
};

module.exports = { getAll, getOne, create, update, search };
