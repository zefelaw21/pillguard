const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/database');
const { success, created, unauthorized, badRequest } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');

const generateTokens = (userId) => {
  const accessToken = jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
  const refreshToken = jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  });
  return { accessToken, refreshToken };
};

// POST /api/auth/register  (admin only via seed or first run)
const register = async (req, res) => {
  const { name, email, password, role, pharmacyId } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return badRequest(res, 'Email already registered');

  const hashedPassword = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { name, email, password: hashedPassword, role, pharmacyId: pharmacyId || null },
    select: { id: true, name: true, email: true, role: true, pharmacyId: true },
  });

  await auditLog(user.id, 'REGISTER', 'User', user.id, null, { email, role });
  return created(res, user, 'User registered successfully');
};

// POST /api/auth/login
const login = async (req, res) => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { pharmacy: { select: { id: true, name: true } } },
  });

  if (!user || !user.isActive) return unauthorized(res, 'Invalid credentials');

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return unauthorized(res, 'Invalid credentials');

  const { accessToken, refreshToken } = generateTokens(user.id);

  // Store refresh token
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);
  await prisma.refreshToken.create({ data: { token: refreshToken, userId: user.id, expiresAt } });

  await auditLog(user.id, 'LOGIN', 'User', user.id, null, null);

  return success(res, {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      pharmacyId: user.pharmacyId,
      pharmacy: user.pharmacy,
    },
  });
};

// POST /api/auth/refresh
const refresh = async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) return badRequest(res, 'Refresh token required');

  const stored = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
  if (!stored || stored.expiresAt < new Date()) {
    return unauthorized(res, 'Invalid or expired refresh token');
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch {
    return unauthorized(res, 'Invalid refresh token');
  }

  const { accessToken, refreshToken: newRefresh } = generateTokens(decoded.userId);

  // Rotate refresh token
  await prisma.refreshToken.delete({ where: { token: refreshToken } });
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);
  await prisma.refreshToken.create({
    data: { token: newRefresh, userId: decoded.userId, expiresAt },
  });

  return success(res, { accessToken, refreshToken: newRefresh });
};

// POST /api/auth/logout
const logout = async (req, res) => {
  const { refreshToken } = req.body;
  if (refreshToken) {
    await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
  }
  return success(res, null, 'Logged out successfully');
};

// GET /api/auth/me
const me = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true, name: true, email: true, role: true, pharmacyId: true, createdAt: true,
      pharmacy: { select: { id: true, name: true, address: true } },
    },
  });
  return success(res, user);
};

// PATCH /api/auth/change-password
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  const isMatch = await bcrypt.compare(currentPassword, user.password);
  if (!isMatch) return badRequest(res, 'Current password is incorrect');

  const hashed = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: req.user.id }, data: { password: hashed } });

  await auditLog(req.user.id, 'CHANGE_PASSWORD', 'User', req.user.id, null, null);
  return success(res, null, 'Password changed successfully');
};

module.exports = { register, login, refresh, logout, me, changePassword };
