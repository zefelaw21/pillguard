const prisma = require('../config/database');
const { success, created, notFound, badRequest, forbidden } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');
const { recordTransaction } = require('../services/inventory.service');

/**
 * POST /api/batches
 * Registers a new medicine batch (from QR scan or manual form).
 * Required body: { medicineId, pharmacyId, expiryDate, quantity }
 * Optional: { batchNumber, costPerUnit, notes }
 *
 * The QR scan on the frontend pre-fills medicineName + expiryDate.
 * The backend just receives the final values — same endpoint for both methods.
 * If medicineId is not known but medicineName is provided, we create/find the medicine.
 */
const registerBatch = async (req, res) => {
  const {
    medicineId,
    medicineName,     // fallback when scanning a new medicine not yet in catalogue
    pharmacyId,
    expiryDate,
    quantity,
    batchNumber,
    costPerUnit,
    notes,
  } = req.body;

  // Access check
  if (req.user.role !== 'ADMIN' && req.user.pharmacyId !== pharmacyId) {
    return forbidden(res, 'Cannot register batch for another pharmacy');
  }

  if (quantity <= 0) return badRequest(res, 'Quantity must be greater than 0');

  const expiry = new Date(expiryDate);
  if (expiry <= new Date()) return badRequest(res, 'Expiry date must be in the future');

  // Resolve medicine
  let medicine;
  if (medicineId) {
    medicine = await prisma.medicine.findUnique({ where: { id: medicineId } });
    if (!medicine) return notFound(res, 'Medicine not found in catalogue');
  } else if (medicineName) {
    // Auto-create or find by name (for QR-scanned new medicines)
    medicine = await prisma.medicine.upsert({
      where: { name: medicineName },     // name is unique by convention
      update: {},
      create: { name: medicineName },
    });
  } else {
    return badRequest(res, 'Either medicineId or medicineName is required');
  }

  // Verify pharmacy exists
  const pharmacy = await prisma.pharmacy.findUnique({ where: { id: pharmacyId } });
  if (!pharmacy) return notFound(res, 'Pharmacy not found');

  // Create batch inside a transaction
  const batch = await prisma.$transaction(async (tx) => {
    const newBatch = await tx.medicineBatch.create({
      data: {
        medicineId: medicine.id,
        pharmacyId,
        expiryDate: expiry,
        quantity,
        initialQuantity: quantity,
        batchNumber,
        costPerUnit,
        registeredById: req.user.id,
        notes,
      },
    });

    // Record the PURCHASE/DISTRIBUTION transaction
    const txType = req.user.role === 'ADMIN' ? 'PURCHASE' : 'DISTRIBUTION';
    await tx.stockTransaction.create({
      data: {
        batchId: newBatch.id,
        pharmacyId,
        medicineId: medicine.id,
        type: txType,
        quantity,
        quantityBefore: 0,
        quantityAfter: quantity,
        createdById: req.user.id,
        notes,
      },
    });

    return newBatch;
  });

  await auditLog(req.user.id, 'REGISTER_BATCH', 'MedicineBatch', batch.id, null, {
    medicineId: medicine.id, pharmacyId, quantity, expiryDate,
  });

  return created(res, { batch, medicine }, 'Medicine batch registered successfully');
};

// GET /api/batches?pharmacyId=&medicineId=
const getBatches = async (req, res) => {
  const { pharmacyId, medicineId, includeExpired } = req.query;

  // Access control
  const resolvedPharmacyId =
    req.user.role === 'ADMIN' ? pharmacyId : req.user.pharmacyId;

  const where = {
    ...(resolvedPharmacyId && { pharmacyId: resolvedPharmacyId }),
    ...(medicineId && { medicineId }),
  };

  if (includeExpired !== 'true') {
    where.expiryDate = { gt: new Date() };
    where.quantity = { gt: 0 };
  }

  const batches = await prisma.medicineBatch.findMany({
    where,
    include: {
      medicine: { select: { id: true, name: true, unit: true } },
      pharmacy: { select: { id: true, name: true } },
    },
    orderBy: { expiryDate: 'asc' },   // FEFO order
  });

  return success(res, batches);
};

// GET /api/batches/:id
const getOne = async (req, res) => {
  const batch = await prisma.medicineBatch.findUnique({
    where: { id: req.params.id },
    include: {
      medicine: true,
      pharmacy: { select: { id: true, name: true } },
      stockTransactions: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });
  if (!batch) return notFound(res, 'Batch not found');

  if (req.user.role !== 'ADMIN' && batch.pharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }
  return success(res, batch);
};

// PATCH /api/batches/:id/adjust  (manual stock adjustment — admin or manager)
const adjustStock = async (req, res) => {
  const { id } = req.params;
  const { adjustment, notes } = req.body; // positive = add, negative = remove

  const batch = await prisma.medicineBatch.findUnique({ where: { id } });
  if (!batch) return notFound(res, 'Batch not found');

  if (req.user.role !== 'ADMIN' && batch.pharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }

  const newQty = batch.quantity + adjustment;
  if (newQty < 0) return badRequest(res, 'Adjustment would result in negative stock');

  await prisma.$transaction(async (tx) => {
    await tx.medicineBatch.update({ where: { id }, data: { quantity: newQty } });
    await tx.stockTransaction.create({
      data: {
        batchId: id,
        pharmacyId: batch.pharmacyId,
        medicineId: batch.medicineId,
        type: 'ADJUSTMENT',
        quantity: adjustment,
        quantityBefore: batch.quantity,
        quantityAfter: newQty,
        createdById: req.user.id,
        notes,
      },
    });
  });

  await auditLog(req.user.id, 'ADJUST_STOCK', 'MedicineBatch', id, { quantity: batch.quantity }, { quantity: newQty });
  return success(res, { batchId: id, oldQuantity: batch.quantity, newQuantity: newQty });
};

module.exports = { registerBatch, getBatches, getOne, adjustStock };
