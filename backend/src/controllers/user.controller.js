const bcrypt = require('bcryptjs');
const prisma = require('../config/database');
const { success, created, notFound, badRequest, forbidden } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');

// GET /api/users  (admin: all, manager: own pharmacy users)
const getAll = async (req, res) => {
  const where = {};
  if (req.user.role !== 'ADMIN') {
    where.pharmacyId = req.user.pharmacyId;
  }
  const users = await prisma.user.findMany({
    where,
    select: {
      id: true, name: true, email: true, role: true,
      pharmacyId: true, isActive: true, createdAt: true,
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  });
  return success(res, users);
};

// GET /api/users/:id
const getOne = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: {
      id: true, name: true, email: true, role: true,
      pharmacyId: true, isActive: true, createdAt: true,
      pharmacy: { select: { id: true, name: true } },
    },
  });
  if (!user) return notFound(res, 'User not found');

  // Pharmacy managers can only see their own pharmacy's users
  if (req.user.role === 'PHARMACY_MANAGER' && user.pharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }
  return success(res, user);
};

// POST /api/users  (create user — admin creates any, manager creates sellers for own pharmacy)
const create = async (req, res) => {
  const { name, email, password, role, pharmacyId } = req.body;

  // Admin can only create PHARMACY_MANAGER roles
  if (req.user.role === 'ADMIN') {
    if (role !== 'PHARMACY_MANAGER') return forbidden(res, 'Admin can only create Pharmacy Manager accounts');
  }

  // Managers can only create SELLER roles for their pharmacy
  if (req.user.role === 'PHARMACY_MANAGER') {
    if (role !== 'SELLER') return forbidden(res, 'Managers can only create Seller accounts');
    if (pharmacyId !== req.user.pharmacyId) return forbidden(res, 'Cannot create user for another pharmacy');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return badRequest(res, 'Email already in use');

  const hashed = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { name, email, password: hashed, role, pharmacyId: pharmacyId || null },
    select: { id: true, name: true, email: true, role: true, pharmacyId: true },
  });

  await auditLog(req.user.id, 'CREATE_USER', 'User', user.id, null, { name, email, role });
  return created(res, user);
};

// PUT /api/users/:id
const update = async (req, res) => {
  const { id } = req.params;
  const { name, email, role, pharmacyId, isActive } = req.body;

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return notFound(res, 'User not found');

  if (req.user.role === 'PHARMACY_MANAGER' && target.pharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { name, email, role, pharmacyId, isActive },
    select: { id: true, name: true, email: true, role: true, pharmacyId: true, isActive: true },
  });

  await auditLog(req.user.id, 'UPDATE_USER', 'User', id, target, updated);
  return success(res, updated);
};

// DELETE /api/users/:id  (soft delete)
const remove = async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) return badRequest(res, 'Cannot deactivate your own account');

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return notFound(res, 'User not found');

  await prisma.user.update({ where: { id }, data: { isActive: false } });
  await auditLog(req.user.id, 'DELETE_USER', 'User', id, target, null);
  return success(res, null, 'User deactivated');
};

module.exports = { getAll, getOne, create, update, remove };
