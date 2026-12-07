const prisma = require('../config/database');
const { success, created, notFound, badRequest, forbidden } = require('../utils/apiResponse');
const { auditLog } = require('../services/audit.service');
const { findSuppliers, getRedistributionOpportunities } = require('../ai/redistribution/redistributionEngine');
const { getTotalStock } = require('../services/inventory.service');
const { emitToPharmacy, emitToAdmin } = require('../services/socket.service');

// POST /api/transfers  — create a transfer request
const createRequest = async (req, res) => {
  const { supplierPharmacyId, items, notes } = req.body;
  // items: [{ medicineId, requestedQty }]
  const requesterPharmacyId = req.user.role === 'ADMIN' ? req.body.requesterPharmacyId : req.user.pharmacyId;

  if (!requesterPharmacyId) return badRequest(res, 'Requester pharmacy required');
  if (!items || items.length === 0) return badRequest(res, 'At least one medicine item required');

  const transfer = await prisma.transferRequest.create({
    data: {
      requesterPharmacyId,
      supplierPharmacyId: supplierPharmacyId || null,
      requestedById: req.user.id,
      notes,
      items: {
        create: items.map((item) => ({
          medicineId: item.medicineId,
          requestedQty: item.requestedQty,
        })),
      },
    },
    include: { items: true },
  });

  // Notify admin and supplier
  emitToAdmin('transfer:new', { transferId: transfer.id, requesterPharmacyId, items });
  if (supplierPharmacyId) {
    emitToPharmacy(supplierPharmacyId, 'transfer:request', { transferId: transfer.id, requesterPharmacyId });
  }

  await auditLog(req.user.id, 'CREATE_TRANSFER', 'TransferRequest', transfer.id, null, { requesterPharmacyId, items });
  return created(res, transfer, 'Transfer request created');
};

// GET /api/transfers  — list transfers
const getTransfers = async (req, res) => {
  const { status } = req.query;
  let where = {};

  if (req.user.role === 'PHARMACY_MANAGER') {
    where = {
      OR: [
        { requesterPharmacyId: req.user.pharmacyId },
        { supplierPharmacyId: req.user.pharmacyId },
      ],
    };
  }
  if (status) where.status = status;

  const transfers = await prisma.transferRequest.findMany({
    where,
    include: {
      requesterPharmacy: { select: { id: true, name: true } },
      supplierPharmacy: { select: { id: true, name: true } },
      requestedBy: { select: { id: true, name: true } },
      items: {
        include: { medicine: { select: { id: true, name: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return success(res, transfers);
};

// GET /api/transfers/:id
const getOne = async (req, res) => {
  const transfer = await prisma.transferRequest.findUnique({
    where: { id: req.params.id },
    include: {
      requesterPharmacy: true,
      supplierPharmacy: true,
      requestedBy: { select: { id: true, name: true } },
      items: { include: { medicine: true, batch: true } },
    },
  });
  if (!transfer) return notFound(res, 'Transfer request not found');

  if (req.user.role === 'PHARMACY_MANAGER') {
    const allowed = transfer.requesterPharmacyId === req.user.pharmacyId ||
      transfer.supplierPharmacyId === req.user.pharmacyId;
    if (!allowed) return forbidden(res);
  }
  return success(res, transfer);
};

// PATCH /api/transfers/:id/approve
const approve = async (req, res) => {
  const { id } = req.params;
  const { approvedItems, reviewNotes } = req.body;
  // approvedItems: [{ itemId, approvedQty, batchId }]

  const transfer = await prisma.transferRequest.findUnique({
    where: { id },
    include: { items: { include: { medicine: true } } },
  });
  if (!transfer) return notFound(res, 'Transfer not found');
  if (transfer.status !== 'PENDING') return badRequest(res, 'Transfer is not pending');

  // Verify approver has access to supplier pharmacy
  if (req.user.role === 'PHARMACY_MANAGER' && transfer.supplierPharmacyId !== req.user.pharmacyId) {
    return forbidden(res, 'Only the supplying pharmacy can approve this transfer');
  }

  await prisma.$transaction(async (tx) => {
    for (const approval of approvedItems) {
      await tx.transferItem.update({
        where: { id: approval.itemId },
        data: { approvedQty: approval.approvedQty, batchId: approval.batchId || null },
      });
    }
    await tx.transferRequest.update({
      where: { id },
      data: { status: 'APPROVED', reviewedAt: new Date(), reviewNotes },
    });
  });

  emitToPharmacy(transfer.requesterPharmacyId, 'transfer:approved', { transferId: id });
  await auditLog(req.user.id, 'APPROVE_TRANSFER', 'TransferRequest', id, { status: 'PENDING' }, { status: 'APPROVED' });
  return success(res, null, 'Transfer approved');
};

// PATCH /api/transfers/:id/reject
const reject = async (req, res) => {
  const { id } = req.params;
  const { reviewNotes } = req.body;

  const transfer = await prisma.transferRequest.findUnique({ where: { id } });
  if (!transfer) return notFound(res, 'Transfer not found');
  if (transfer.status !== 'PENDING') return badRequest(res, 'Transfer is not pending');

  if (req.user.role === 'PHARMACY_MANAGER' && transfer.supplierPharmacyId !== req.user.pharmacyId) {
    return forbidden(res);
  }

  await prisma.transferRequest.update({
    where: { id },
    data: { status: 'REJECTED', reviewedAt: new Date(), reviewNotes },
  });

  emitToPharmacy(transfer.requesterPharmacyId, 'transfer:rejected', { transferId: id });
  await auditLog(req.user.id, 'REJECT_TRANSFER', 'TransferRequest', id, { status: 'PENDING' }, { status: 'REJECTED' });
  return success(res, null, 'Transfer rejected');
};

// PATCH /api/transfers/:id/complete  — confirm receipt and update inventory
const complete = async (req, res) => {
  const { id } = req.params;
  const { receivedItems } = req.body;
  // receivedItems: [{ itemId, receivedQty, newBatchId? }]
  // newBatchId: the batch already registered by the frontend for the receiver;
  //             we use it to log TRANSFER_IN and do the supplier TRANSFER_OUT.

  const transfer = await prisma.transferRequest.findUnique({
    where: { id },
    include: { items: { include: { batch: true, medicine: true } } },
  });
  if (!transfer) return notFound(res, 'Transfer not found');
  if (transfer.status !== 'APPROVED' && transfer.status !== 'IN_TRANSIT') {
    return badRequest(res, 'Transfer must be approved before completing');
  }

  // Only the requester (FROM side) or an admin who requested it can complete
  if (req.user.role === 'PHARMACY_MANAGER' && transfer.requesterPharmacyId !== req.user.pharmacyId) {
    return forbidden(res, 'Only the receiving pharmacy can confirm receipt');
  }

  await prisma.$transaction(async (tx) => {
    for (const received of receivedItems) {
      const item = transfer.items.find((i) => i.id === received.itemId);
      if (!item) continue;

      const qty = received.receivedQty;

      // ── Supplier stock-out ────────────────────────────────
      // If a specific source batch was set during approval, deduct from it.
      // Otherwise deduct from the oldest non-expired batch of that medicine
      // at the supplier pharmacy (FIFO).
      if (transfer.supplierPharmacyId) {
        const sourceBatchId = item.batchId || null;
        let supplierBatch = sourceBatchId
          ? await tx.medicineBatch.findUnique({ where: { id: sourceBatchId } })
          : await tx.medicineBatch.findFirst({
              where: {
                medicineId: item.medicineId,
                pharmacyId: transfer.supplierPharmacyId,
                quantity: { gt: 0 },
                expiryDate: { gt: new Date() },
              },
              orderBy: { expiryDate: 'asc' }, // FIFO — oldest first
            });

        if (supplierBatch && supplierBatch.quantity >= qty) {
          const supplierNew = supplierBatch.quantity - qty;
          await tx.medicineBatch.update({
            where: { id: supplierBatch.id },
            data: { quantity: supplierNew },
          });
          await tx.stockTransaction.create({
            data: {
              batchId: supplierBatch.id,
              pharmacyId: transfer.supplierPharmacyId,
              medicineId: item.medicineId,
              type: 'TRANSFER_OUT',
              quantity: -qty,
              quantityBefore: supplierBatch.quantity,
              quantityAfter: supplierNew,
              reference: id,
              createdById: req.user.id,
            },
          });
        }
        // If supplier has no batch (e.g. main distributor with no tracked stock), skip stock-out silently
      }

      // ── Receiver stock-in log (batch already registered by frontend) ──
      if (received.newBatchId) {
        const newBatch = await tx.medicineBatch.findUnique({ where: { id: received.newBatchId } });
        if (newBatch) {
          await tx.stockTransaction.create({
            data: {
              batchId: newBatch.id,
              pharmacyId: transfer.requesterPharmacyId,
              medicineId: item.medicineId,
              type: 'TRANSFER_IN',
              quantity: qty,
              quantityBefore: 0,
              quantityAfter: qty,
              reference: id,
              createdById: req.user.id,
            },
          });
        }
      }

      await tx.transferItem.update({
        where: { id: received.itemId },
        data: { receivedQty: qty },
      });
    }

    await tx.transferRequest.update({
      where: { id },
      data: { status: 'COMPLETED', reviewedAt: new Date() },
    });
  });

  emitToPharmacy(transfer.supplierPharmacyId, 'transfer:completed', { transferId: id });
  emitToAdmin('transfer:completed', { transferId: id });
  await auditLog(req.user.id, 'COMPLETE_TRANSFER', 'TransferRequest', id, null, { status: 'COMPLETED' });
  return success(res, null, 'Transfer completed and inventory updated');
};

// GET /api/transfers/suggestions?medicineId=&neededQuantity=
const getSuggestions = async (req, res) => {
  const { medicineId, neededQuantity = 100 } = req.query;
  // Use a dummy ID that won't match any pharmacy when no pharmacyId is set
  const pharmacyId = req.user.role === 'ADMIN'
    ? (req.query.pharmacyId || 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx')
    : (req.user.pharmacyId || 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');

  if (!medicineId) return badRequest(res, 'medicineId is required');

  const suppliers = await findSuppliers(pharmacyId, medicineId, parseInt(neededQuantity));

  // Enrich each supplier with reasoning
  const { buildRedistributionReasoning } = require('../ai/forecasting/reasoningEngine');
  const requesterStock = await require('../services/inventory.service').getTotalStock(pharmacyId, medicineId);
  const thirtyAgo = new Date(); thirtyAgo.setDate(thirtyAgo.getDate() - 30);
  const requesterSales = await prisma.dailySale.findMany({
    where: { pharmacyId, medicineId, saleDate: { gte: thirtyAgo } },
    select: { quantity: true },
  });
  const requesterAvg = requesterSales.reduce((s, r) => s + r.quantity, 0) / 30;
  const requesterDaysLeft = requesterAvg > 0 ? Math.floor(requesterStock / requesterAvg) : null;
  const requesterPharmacy = await prisma.pharmacy.findUnique({ where: { id: pharmacyId }, select: { name: true } });

  const enriched = suppliers.map((s) => ({
    ...s,
    reasoning: buildRedistributionReasoning({
      medicineName: req.query.medicineName || medicineId,
      requesterPharmacyName: requesterPharmacy?.name || pharmacyId,
      requesterDaysLeft,
      supplierPharmacyName: s.pharmacyName,
      supplierTotalStock: s.totalStock,
      supplierSafeTransferable: s.safeTransferable,
      suggestedTransferQty: s.suggestedTransferQty,
      supplierAvgDailySales: s.avgDailySales,
      supplierReserveStock: s.reserveStock,
      supplierDaysAfterTransfer: s.daysAfterTransfer,
      riskAfterTransfer: s.riskAfterTransfer,
      parLevelConfigured: s.parLevelConfigured,
    }),
  }));

  return success(res, enriched);
};

// GET /api/transfers/redistribution-opportunities
const redistributionOpportunities = async (req, res) => {
  const opportunities = await getRedistributionOpportunities();
  return success(res, opportunities);
};

module.exports = { createRequest, getTransfers, getOne, approve, reject, complete, getSuggestions, redistributionOpportunities };
