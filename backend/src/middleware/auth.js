const jwt = require('jsonwebtoken');
const prisma = require('../config/database');
const { unauthorized, forbidden } = require('../utils/apiResponse');

/**
 * Verifies JWT and attaches req.user
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return unauthorized(res, 'No token provided');
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        pharmacyId: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      return unauthorized(res, 'User not found or inactive');
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return unauthorized(res, 'Token expired');
    }
    return unauthorized(res, 'Invalid token');
  }
};

/**
 * Restricts access to specific roles.
 * Usage: authorize('ADMIN') or authorize('ADMIN', 'PHARMACY_MANAGER')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) return unauthorized(res);
    if (!roles.includes(req.user.role)) {
      return forbidden(res, 'You do not have permission to perform this action');
    }
    next();
  };
};

/**
 * Ensures a pharmacy manager or seller can only access their own pharmacy's data.
 * Pass pharmacyId as req.params.pharmacyId or req.body.pharmacyId.
 */
const pharmacyAccess = (req, res, next) => {
  if (req.user.role === 'ADMIN') return next(); // admin sees all

  const requestedPharmacyId =
    req.params.pharmacyId || req.body.pharmacyId || req.query.pharmacyId;

  if (requestedPharmacyId && requestedPharmacyId !== req.user.pharmacyId) {
    return forbidden(res, 'Access to this pharmacy is not allowed');
  }

  // Inject user's pharmacyId so controllers always have it
  if (!req.params.pharmacyId) req.params.pharmacyId = req.user.pharmacyId;

  next();
};

module.exports = { authenticate, authorize, pharmacyAccess };
