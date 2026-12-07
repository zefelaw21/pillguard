import React, { useState } from 'react';
import { transfersAPI, medicinesAPI, batchesAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import Table from '../../components/common/Table';
import Modal from '../../components/common/Modal';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { FiPlus, FiCheck, FiX, FiSearch, FiTrendingUp, FiPackage, FiAlertTriangle, FiInbox } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';

const statusConfig = {
  PENDING:    { cls: 'badge-medium',   label: '⏳ Pending' },
  APPROVED:   { cls: 'badge-low',      label: '✅ Approved' },
  REJECTED:   { cls: 'badge-critical', label: '❌ Rejected' },
  IN_TRANSIT: { cls: 'badge-info',     label: '🚚 In Transit' },
  COMPLETED:  { cls: 'badge-low',      label: '✅ Completed' },
  CANCELLED:  { cls: 'badge-critical', label: '❌ Cancelled' },
};

const emptyItem = () => ({
  medicineId: '', medicineName: '', requestedQty: '',
  suppliers: [], loadingSuppliers: false,
});

const TransfersPage = () => {
  const { user, isAdmin } = useAuth();
  const { data: transfers, loading, refetch } = useFetch(() => transfersAPI.getAll());
  const { data: opportunities } = useFetch(() =>
    isAdmin
      ? transfersAPI.redistributionOpportunities().catch(() => ({ data: { data: [] } }))
      : Promise.resolve({ data: { data: [] } })
  );

  const [showCreate, setShowCreate] = useState(false);
  const [items, setItems] = useState([emptyItem()]);
  const [selectedSupplier, setSelectedSupplier] = useState({ 0: '__distributor__' });
  const [medSearch, setMedSearch] = useState({});
  const [medResults, setMedResults] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('all');

  // ── Confirm Receipt popup state ───────────────────────────
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptTransfer, setReceiptTransfer] = useState(null);
  // expiryDates: { [itemId]: 'YYYY-MM-DD' }
  const [expiryDates, setExpiryDates] = useState({});
  const [confirming, setConfirming] = useState(false);

  const sentCount     = (transfers || []).filter(t => t.requesterPharmacyId === user?.pharmacyId).length;
  const receivedCount = (transfers || []).filter(t => t.supplierPharmacyId === user?.pharmacyId).length;
  const pendingCount  = (transfers || []).filter(t => t.status === 'PENDING').length;

  const filteredTransfers = (transfers || []).filter(t => {
    if (!isAdmin) {
      if (activeTab === 'sent')     return t.requesterPharmacyId === user?.pharmacyId;
      if (activeTab === 'received') return t.supplierPharmacyId === user?.pharmacyId;
    }
    return true;
  });

  // ── Medicine search ──────────────────────────────────────
  const handleMedSearch = async (idx, q) => {
    setMedSearch((s) => ({ ...s, [idx]: q }));
    setItems((its) => its.map((it, i) => i === idx ? { ...it, medicineId: '', medicineName: q, suppliers: [] } : it));
    if (q.length < 2) { setMedResults((r) => ({ ...r, [idx]: [] })); return; }
    try {
      const { data } = await medicinesAPI.search(q);
      setMedResults((r) => ({ ...r, [idx]: data.data }));
    } catch { }
  };

  const selectMed = async (idx, med) => {
    setItems((its) => its.map((it, i) => i === idx
      ? { ...it, medicineId: med.id, medicineName: med.name, suppliers: [], loadingSuppliers: true }
      : it));
    setMedSearch((s) => ({ ...s, [idx]: med.name }));
    setMedResults((r) => ({ ...r, [idx]: [] }));
    try {
      const { data } = await transfersAPI.suggestions({ medicineId: med.id, neededQuantity: 200 });
      setItems((its) => its.map((it, i) => i === idx
        ? { ...it, suppliers: data.data || [], loadingSuppliers: false }
        : it));
    } catch {
      setItems((its) => its.map((it, i) => i === idx ? { ...it, loadingSuppliers: false } : it));
    }
  };

  // ── Create request ───────────────────────────────────────
  const handleCreate = async () => {
    const validItems = items.filter((i) => i.medicineId && parseInt(i.requestedQty) > 0);
    if (validItems.length === 0) { toast.error('Add at least one medicine with a quantity'); return; }
    const supplierValue = selectedSupplier[0];
    const supplierPharmacyId = supplierValue === '__distributor__' ? null : supplierValue;
    setSubmitting(true);
    try {
      await transfersAPI.create({
        items: validItems.map((i) => ({ medicineId: i.medicineId, requestedQty: parseInt(i.requestedQty) })),
        supplierPharmacyId,
        requesterPharmacyId: isAdmin ? undefined : user?.pharmacyId,
        notes: `Transfer request from ${user?.pharmacy?.name || user?.name}`,
      });
      toast.success('Transfer request sent successfully');
      setShowCreate(false);
      setItems([emptyItem()]);
      setSelectedSupplier({ 0: '__distributor__' });
      refetch();
    } catch { } finally { setSubmitting(false); }
  };

  // ── Approve (supplier confirms availability) ─────────────
  const handleApprove = async (id) => {
    const transfer = (transfers || []).find((t) => t.id === id);
    if (!transfer) return;
    const approvedItems = transfer.items.map((item) => ({
      itemId: item.id,
      approvedQty: item.requestedQty,
    }));
    try {
      await transfersAPI.approve(id, { approvedItems });
      toast.success('✅ Approved — waiting for receiver to confirm receipt');
      refetch();
    } catch { }
  };

  const handleReject = async (id) => {
    try {
      await transfersAPI.reject(id, { reviewNotes: 'Rejected' });
      toast.success('Transfer rejected');
      refetch();
    } catch { }
  };

  // ── Open receipt confirmation popup ─────────────────────
  const openReceiptModal = (transfer) => {
    setReceiptTransfer(transfer);
    // Pre-fill expiry dates as empty
    const dates = {};
    transfer.items.forEach(item => { dates[item.id] = ''; });
    setExpiryDates(dates);
    setShowReceiptModal(true);
  };

  // ── Confirm Receipt — register batch + stock-out supplier ──
  const handleConfirmReceipt = async () => {
    if (!receiptTransfer) return;

    // Validate all expiry dates filled
    const missing = receiptTransfer.items.some(item => !expiryDates[item.id]);
    if (missing) {
      toast.error('Please enter the expiry date for all medicines');
      return;
    }

    setConfirming(true);
    try {
      // Step 1: Register each transferred medicine as a new batch in requester's pharmacy
      //         and collect the new batch IDs so the backend can do supplier stock-out
      const registeredBatches = [];
      for (const item of receiptTransfer.items) {
        const qty = item.approvedQty || item.requestedQty;
        const { data } = await batchesAPI.register({
          medicineId: item.medicineId,
          pharmacyId: receiptTransfer.requesterPharmacyId,
          expiryDate: expiryDates[item.id],
          quantity: qty,
          notes: `Received via transfer from ${receiptTransfer.supplierPharmacy?.name || 'Main Distributor'} (Transfer ID: ${receiptTransfer.id.slice(0, 8)})`,
        });
        registeredBatches.push({ itemId: item.id, receivedQty: qty, newBatchId: data?.data?.id });
      }

      // Step 2: Mark transfer COMPLETED + trigger supplier stock-out on the backend
      await transfersAPI.complete(receiptTransfer.id, {
        receivedItems: registeredBatches.map(b => ({
          itemId: b.itemId,
          receivedQty: b.receivedQty,
          newBatchId: b.newBatchId,   // tells backend which batch to log TRANSFER_OUT against
        })),
      });

      toast.success('✅ Receipt confirmed! Medicines added to your inventory');
      setShowReceiptModal(false);
      setReceiptTransfer(null);
      refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to confirm receipt');
    } finally {
      setConfirming(false);
    }
  };

  const columns = [
    { key: 'id', label: 'ID', render: (r) => <span className="font-mono text-xs text-gray-400">{r.id.slice(0, 8)}</span> },
    { key: 'requesterPharmacy', label: 'From', render: (r) => <span className="font-semibold text-gray-800">{r.requesterPharmacy?.name}</span> },
    { key: 'supplierPharmacy', label: 'To', render: (r) => r.supplierPharmacy?.name
      ? <span className="font-medium text-blue-700">{r.supplierPharmacy.name}</span>
      : <span className="badge-info">Main Distributor</span>
    },
    { key: 'items', label: 'Medicines Requested', render: (r) => (
      <div className="space-y-1">
        {(r.items || []).map((item, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-gray-800">{item.medicine?.name || 'Unknown'}</span>
            <span className="text-gray-400">·</span>
            <span className="badge-info">{item.requestedQty} units</span>
            {item.approvedQty && item.approvedQty !== item.requestedQty && (
              <span className="badge-medium">Approved: {item.approvedQty}</span>
            )}
          </div>
        ))}
      </div>
    )},
    { key: 'status', label: 'Status', render: (r) => <span className={statusConfig[r.status]?.cls || 'badge-info'}>{statusConfig[r.status]?.label || r.status}</span> },
    { key: 'createdAt', label: 'Date', render: (r) => <span className="text-gray-500 text-xs">{format(new Date(r.createdAt), 'MMM d, yyyy')}</span> },
    { key: 'actions', label: 'Actions', render: (r) => {
      // Supplier can approve/reject PENDING requests
      const canApprove = r.status === 'PENDING' && (
        isAdmin || r.supplierPharmacyId === user?.pharmacyId || (!r.supplierPharmacyId && isAdmin)
      );
      // SENDER (requester) confirms receipt after APPROVED
      // Admin can receive only if they are the requester (FROM side), not the supplier
      const isRequester = r.requesterPharmacyId === user?.pharmacyId ||
        (isAdmin && r.requestedById === user?.id);
      const canReceive = r.status === 'APPROVED' && isRequester;

      return (
        <div className="flex gap-1.5 flex-wrap">
          {canApprove && (
            <>
              <button onClick={() => handleApprove(r.id)} className="btn-success py-1 px-2.5 text-xs" title="Approve — confirm you have this stock">
                <FiCheck className="w-3 h-3" /> Approve
              </button>
              <button onClick={() => handleReject(r.id)} className="btn-danger py-1 px-2.5 text-xs" title="Reject">
                <FiX className="w-3 h-3" />
              </button>
            </>
          )}
          {canReceive && (
            <button onClick={() => openReceiptModal(r)}
              className="btn-primary py-1 px-3 text-xs flex items-center gap-1.5" title="Confirm you received these medicines and add to inventory">
              <FiInbox className="w-3 h-3" /> I Received It
            </button>
          )}
        </div>
      );
    }},
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Transfer Requests</h1>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <FiPlus /> New Request
        </button>
      </div>

      {/* Flow explanation */}
      <div className="card bg-blue-50 border-blue-200">
        <p className="text-xs font-bold text-blue-800 mb-2">How Transfer Requests Work</p>
        <div className="flex flex-wrap gap-2 text-xs text-blue-700 items-center">
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 bg-blue-600 text-white flex items-center justify-center text-xs font-bold">1</span> Sender creates request</span>
          <span className="text-blue-300">→</span>
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 bg-blue-600 text-white flex items-center justify-center text-xs font-bold">2</span> Supplier approves availability</span>
          <span className="text-blue-300">→</span>
          <span className="flex items-center gap-1.5"><span className="w-5 h-5 bg-emerald-600 text-white flex items-center justify-center text-xs font-bold">3</span> Sender confirms receipt + enters expiry date → Added to inventory</span>
        </div>
      </div>

      {/* Redistribution opportunities */}
      {isAdmin && opportunities && opportunities.length > 0 && (
        <div className="card bg-amber-50 border-amber-200">
          <p className="text-sm font-bold text-amber-800 mb-2 flex items-center gap-2">
            <FiAlertTriangle className="w-4 h-4" /> {opportunities.length} AI Redistribution Opportunities
          </p>
          <div className="space-y-1">
            {opportunities.slice(0, 3).map((opp) => (
              <p key={opp.medicineId} className="text-xs text-amber-700 bg-amber-100 px-3 py-2">{opp.summary}</p>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-gray-200 bg-white px-2 pt-2">
        {[
          { id: 'all',      label: 'All',      count: (transfers || []).length },
          ...(!isAdmin ? [
            { id: 'sent',     label: '📤 Sent',     count: sentCount },
            { id: 'received', label: '📥 Received',  count: receivedCount },
          ] : []),
          { id: 'pending',  label: '⏳ Pending', count: pendingCount },
        ].map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {t.label}
            {t.count > 0 && (
              <span className={`text-xs px-1.5 py-0.5 font-bold ${activeTab === t.id ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      <Table columns={columns}
        data={activeTab === 'pending' ? (transfers || []).filter(t => t.status === 'PENDING') : filteredTransfers}
        loading={loading} emptyMessage="No transfer requests in this category" />

      {/* ── Create Request Modal ─────────────────────────── */}
      <Modal open={showCreate}
        onClose={() => { setShowCreate(false); setItems([emptyItem()]); setSelectedSupplier({ 0: '__distributor__' }); }}
        title="New Transfer Request" size="lg">
        <div className="space-y-5">
          <div className="bg-blue-50 border border-blue-200 p-3 text-xs text-blue-800">
            Search for a medicine to see which pharmacies have available stock.
          </div>

          {/* Send to */}
          <div>
            <label className="label">Send Request To *</label>
            <div className="space-y-2">
              <label className={`flex items-center gap-3 p-3 border-2 cursor-pointer transition-colors ${selectedSupplier[0] === '__distributor__' ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-blue-300'}`}>
                <input type="radio" name="supplier-main" value="__distributor__"
                  checked={selectedSupplier[0] === '__distributor__'}
                  onChange={() => setSelectedSupplier({ 0: '__distributor__' })} className="text-blue-600" />
                <div>
                  <p className="text-sm font-bold text-gray-800">📦 Main Distributor (Warehouse)</p>
                  <p className="text-xs text-gray-500">Request from the central warehouse</p>
                </div>
              </label>

              {items[0]?.loadingSuppliers && (
                <div className="flex items-center gap-2 px-4 py-3 text-xs text-blue-600 bg-blue-50 border border-blue-100">
                  <div className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                  Finding pharmacies with available stock...
                </div>
              )}

              {(items[0]?.suppliers || []).map((supplier) => (
                <label key={supplier.pharmacyId} className={`flex items-center gap-3 p-3 border-2 cursor-pointer transition-colors ${selectedSupplier[0] === supplier.pharmacyId ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 hover:border-emerald-300'}`}>
                  <input type="radio" name="supplier-main" value={supplier.pharmacyId}
                    checked={selectedSupplier[0] === supplier.pharmacyId}
                    onChange={() => setSelectedSupplier({ 0: supplier.pharmacyId })} className="text-emerald-600" />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-gray-800">🏥 {supplier.pharmacyName}</p>
                      <span className="badge-low">Has Stock</span>
                    </div>
                    <div className="flex gap-3 mt-1 text-xs text-gray-500">
                      <span><FiPackage className="inline w-3 h-3 mr-1" />{supplier.totalStock?.toLocaleString()} available</span>
                      <span className="font-semibold text-emerald-700">Can give: {supplier.suggestedTransferQty} units</span>
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Medicines */}
          <div>
            <label className="label">Medicines Requested</label>
            <div className="space-y-3">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-3 p-3 bg-gray-50 border border-gray-200">
                  <div className="relative">
                    <label className="label">Medicine *</label>
                    <div className="relative">
                      <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-3.5 h-3.5" />
                      <input className="input pl-9 text-sm" placeholder="Search..." autoComplete="off"
                        value={medSearch[idx] || ''}
                        onChange={(e) => handleMedSearch(idx, e.target.value)} />
                    </div>
                    {(medResults[idx] || []).length > 0 && (
                      <div className="absolute z-10 w-full bg-white border border-gray-200 shadow-lg mt-1 max-h-40 overflow-y-auto">
                        {medResults[idx].map((m) => (
                          <button key={m.id} type="button"
                            className="w-full text-left px-3 py-2.5 text-sm hover:bg-blue-50"
                            onClick={() => selectMed(idx, m)}>
                            <span className="font-medium">{m.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {item.medicineId && <p className="text-xs text-emerald-600 mt-1 font-semibold">✓ {item.medicineName}</p>}
                  </div>
                  <div>
                    <label className="label">Quantity *</label>
                    <input type="number" min="1" className="input text-sm" placeholder="Units"
                      value={item.requestedQty}
                      onChange={(e) => setItems((its) => its.map((it, i) => i === idx ? { ...it, requestedQty: e.target.value } : it))} />
                  </div>
                </div>
              ))}
              <button type="button" className="btn-secondary text-sm w-full justify-center"
                onClick={() => setItems([...items, emptyItem()])}>
                + Add Another Medicine
              </button>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={() => setShowCreate(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={handleCreate} className="btn-primary flex-1 justify-center" disabled={submitting}>
              {submitting ? 'Sending...' : '📤 Send Request'}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Confirm Receipt Modal ────────────────────────── */}
      <Modal open={showReceiptModal}
        onClose={() => { setShowReceiptModal(false); setReceiptTransfer(null); }}
        title="Confirm Medicine Receipt" size="md">
        {receiptTransfer && (
          <div className="space-y-4">
            {/* Info banner */}
            <div className="bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
              <p className="font-bold mb-1">✅ Confirming receipt from: {receiptTransfer.supplierPharmacy?.name || 'Main Distributor'}</p>
              <p>The medicines below will be added to your pharmacy inventory as new batches. Please enter the expiry date printed on each medicine package.</p>
            </div>

            {/* Medicine items */}
            <div className="space-y-3">
              {receiptTransfer.items.map((item) => {
                const qty = item.approvedQty || item.requestedQty;
                return (
                  <div key={item.id} className="border border-gray-200 p-4 bg-gray-50">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="font-bold text-gray-900">{item.medicine?.name || 'Medicine'}</p>
                        <p className="text-xs text-gray-500">{qty} units to be registered</p>
                      </div>
                      <span className="badge-info text-sm font-bold">{qty} units</span>
                    </div>
                    <div>
                      <label className="label">Expiry Date (from the package) *</label>
                      <input
                        type="date"
                        className="input"
                        value={expiryDates[item.id] || ''}
                        min={new Date().toISOString().split('T')[0]}
                        onChange={(e) => setExpiryDates(d => ({ ...d, [item.id]: e.target.value }))}
                        required
                      />
                      <p className="text-xs text-gray-400 mt-1">Check the expiry date printed on the medicine package you received.</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3 pt-2">
              <button onClick={() => setShowReceiptModal(false)} className="btn-secondary flex-1 justify-center">
                Cancel
              </button>
              <button onClick={handleConfirmReceipt} className="btn-success flex-1 justify-center" disabled={confirming}>
                {confirming ? 'Registering...' : '✅ Confirm & Add to Inventory'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default TransfersPage;
