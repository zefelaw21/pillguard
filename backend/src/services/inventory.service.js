const prisma = require('../config/database');

/**
 * Returns total available stock for a medicine at a pharmacy.
 * Sums all non-expired batches with quantity > 0.
 */
const getTotalStock = async (pharmacyId, medicineId) => {
  const result = await prisma.medicineBatch.aggregate({
    where: {
      pharmacyId,
      medicineId,
      quantity: { gt: 0 },
      expiryDate: { gt: new Date() },
    },
    _sum: { quantity: true },
  });
  return result._sum.quantity || 0;
};

/**
 * Deducts sale quantity from batches using FEFO (First Expired First Out).
 * Returns array of batch deductions made.
 * Throws if insufficient stock.
 */
const deductSaleFEFO = async (tx, pharmacyId, medicineId, quantity) => {
  const batches = await tx.medicineBatch.findMany({
    where: {
      pharmacyId,
      medicineId,
      quantity: { gt: 0 },
      expiryDate: { gt: new Date() },
    },
    orderBy: { expiryDate: 'asc' },   // FEFO
  });

  const totalAvailable = batches.reduce((s, b) => s + b.quantity, 0);
  if (totalAvailable < quantity) {
    throw new Error(`Insufficient stock. Available: ${totalAvailable}, Requested: ${quantity}`);
  }

  let remaining = quantity;
  const deductions = [];

  for (const batch of batches) {
    if (remaining <= 0) break;
    const deduct = Math.min(batch.quantity, remaining);
    const newQty = batch.quantity - deduct;

    await tx.medicineBatch.update({
      where: { id: batch.id },
      data: { quantity: newQty },
    });

    await tx.stockTransaction.create({
      data: {
        batchId: batch.id,
        pharmacyId,
        medicineId,
        type: 'SALE',
        quantity: -deduct,
        quantityBefore: batch.quantity,
        quantityAfter: newQty,
      },
    });

    deductions.push({ batchId: batch.id, deducted: deduct, remaining: newQty });
    remaining -= deduct;
  }

  return deductions;
};

/**
 * General-purpose transaction recorder (for non-sale movements).
 */
const recordTransaction = async (data) => {
  return prisma.stockTransaction.create({ data });
};

module.exports = { getTotalStock, deductSaleFEFO, recordTransaction };
