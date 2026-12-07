import React, { useState } from 'react';
import { parLevelsAPI, medicinesAPI, accuracyAPI, pharmaciesAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import useFetch from '../../hooks/useFetch';
import Modal from '../../components/common/Modal';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiInfo } from 'react-icons/fi';

const statusConfig = {
  BELOW_SAFETY_STOCK: { cls: 'badge-critical', label: 'Below Safety Stock' },
  REORDER_NOW:        { cls: 'badge-critical', label: 'Reorder Now' },
  REORDER_SOON:       { cls: 'badge-high',     label: 'Reorder Soon' },
  OK:                 { cls: 'badge-low',       label: 'OK' },
};

const ParLevelsPage = () => {
  const { user, isAdmin } = useAuth();
  const [selectedPharmacyId, setSelectedPharmacyId] = useState(isAdmin ? '' : user?.pharmacyId);
  const pharmacyId = isAdmin ? selectedPharmacyId : user?.pharmacyId;

  const { data: pharmacies } = useFetch(
    () => isAdmin ? pharmaciesAPI.getAll() : Promise.resolve({ data: { data: [] } })
  );
  const { data: statusList, loading: loadingStatus, refetch: refetchStatus } = useFetch(
    () => parLevelsAPI.getStatus(pharmacyId ? { pharmacyId } : {}), [pharmacyId]
  );
  const { data: parLevels, loading: loadingPar, refetch: refetchPar } = useFetch(
    () => parLevelsAPI.getAll(pharmacyId ? { pharmacyId } : {}), [pharmacyId]
  );
  const { data: accuracy } = useFetch(
    () => pharmacyId ? accuracyAPI.get({ pharmacyId }) : Promise.resolve({ data: { data: null } }), [pharmacyId]
  );

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ medicineId: '', medicineName: '', minQuantity: '', reorderQuantity: '', leadTimeDays: 3 });
  const [medSearch, setMedSearch] = useState('');
  const [medResults, setMedResults] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState('status');

  const openCreate = () => {
    setEditing(null);
    setForm({ medicineId: '', medicineName: '', minQuantity: '', reorderQuantity: '', leadTimeDays: 3 });
    setMedSearch('');
    setShowModal(true);
  };

  const openEdit = (pl) => {
    setEditing(pl);
    setForm({ medicineId: pl.medicineId, medicineName: pl.medicine?.name || '', minQuantity: pl.minQuantity, reorderQuantity: pl.reorderQuantity, leadTimeDays: pl.leadTimeDays });
    setMedSearch(pl.medicine?.name || '');
    setShowModal(true);
  };

  const handleMedSearch = async (q) => {
    setMedSearch(q);
    setForm(f => ({ ...f, medicineName: q, medicineId: '' }));
    if (q.length < 2) { setMedResults([]); return; }
    try { const { data } = await medicinesAPI.search(q); setMedResults(data.data); } catch { }
  };

  const selectMed = (med) => {
    setForm(f => ({ ...f, medicineId: med.id, medicineName: med.name }));
    setMedSearch(med.name);
    setMedResults([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.medicineId) { toast.error('Select a medicine from the list'); return; }
    if (!pharmacyId) { toast.error('Select a pharmacy first'); return; }
    setSubmitting(true);
    try {
      await parLevelsAPI.upsert({ pharmacyId, medicineId: form.medicineId, minQuantity: parseInt(form.minQuantity), reorderQuantity: parseInt(form.reorderQuantity), leadTimeDays: parseInt(form.leadTimeDays) });
      toast.success('Par level saved');
      setShowModal(false);
      refetchStatus();
      refetchPar();
    } catch { } finally { setSubmitting(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this par level?')) return;
    try { await parLevelsAPI.remove(id); toast.success('Par level removed'); refetchStatus(); refetchPar(); } catch { }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Par Levels & Reorder Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Set safety stock and lead times so alerts fire before shortages occur.</p>
        </div>
        <button onClick={openCreate} className="btn-primary" disabled={!pharmacyId}>
          <FiPlus /> Set Par Level
        </button>
      </div>

      {/* Admin: pharmacy selector */}
      {isAdmin && (
        <div className="card py-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm font-medium text-gray-700 whitespace-nowrap">Pharmacy:</label>
            <select className="input max-w-xs" value={selectedPharmacyId} onChange={(e) => setSelectedPharmacyId(e.target.value)}>
              <option value="">— Select a pharmacy —</option>
              {(pharmacies || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {!selectedPharmacyId && <p className="text-xs text-gray-400">Select a pharmacy to view its par levels.</p>}
          </div>
        </div>
      )}

      {/* Only show content when a pharmacy is selected */}
      {!pharmacyId ? (
        <div className="card text-center py-16">
          <p className="text-gray-400">Select a pharmacy above to manage par levels.</p>
        </div>
      ) : (
        <>
          {/* Forecast accuracy */}
          {accuracy?.overallAccuracy !== null && accuracy?.overallAccuracy !== undefined && (
            <div className="card bg-blue-50 border-blue-200">
              <div className="flex items-start gap-3">
                <FiInfo className="text-blue-600 w-5 h-5 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-blue-800">Forecast Accuracy: {accuracy.overallAccuracy}%</p>
                  <p className="text-xs text-blue-700 mt-0.5">
                    Based on {accuracy.totalSamples} resolved prediction(s).{' '}
                    {accuracy.overallAccuracy >= 80 ? 'Forecasts are reliable.' : 'Accuracy improves as more sales history accumulates.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="flex border-b border-gray-200">
            {[{ id: 'status', label: 'Reorder Status' }, { id: 'config', label: 'Configuration' }].map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === t.id ? 'border-primary-600 text-primary-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                {t.label}
                {t.id === 'status' && (statusList || []).filter(s => s.status !== 'OK').length > 0 && (
                  <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">
                    {(statusList || []).filter(s => s.status !== 'OK').length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Reorder Status */}
          {tab === 'status' && (
            loadingStatus ? <LoadingSpinner /> :
            !statusList || statusList.length === 0 ? (
              <div className="card text-center py-12">
                <p className="text-gray-500 font-medium">No par levels configured yet</p>
                <button onClick={openCreate} className="btn-primary mt-4 inline-flex"><FiPlus /> Set First Par Level</button>
              </div>
            ) : (
              <div className="space-y-3">
                {statusList.map(item => {
                  const cfg = statusConfig[item.status] || statusConfig.OK;
                  const isUrgent = item.status === 'REORDER_NOW' || item.status === 'BELOW_SAFETY_STOCK';
                  return (
                    <div key={item.medicineId} className={`card border-l-4 ${isUrgent ? 'border-red-500' : item.status === 'REORDER_SOON' ? 'border-amber-500' : 'border-green-400'}`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2 flex-wrap">
                            <p className="font-semibold text-gray-900">{item.medicineName}</p>
                            <span className={cfg.cls}>{cfg.label}</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
                            <div><p className="text-xs text-gray-400">Current Stock</p><p className={`font-semibold ${item.belowSafety ? 'text-red-600' : 'text-gray-900'}`}>{item.currentStock?.toLocaleString()} {item.unit}</p></div>
                            <div><p className="text-xs text-gray-400">Safety Stock</p><p className="font-semibold text-gray-700">{item.minQuantity?.toLocaleString()}</p></div>
                            <div><p className="text-xs text-gray-400">Reorder Point</p><p className={`font-semibold ${item.needsReorder ? 'text-red-600' : 'text-gray-700'}`}>{item.reorderPoint?.toLocaleString()}</p></div>
                            <div><p className="text-xs text-gray-400">Lead Time</p><p className="font-semibold text-gray-700">{item.leadTimeDays} day(s)</p></div>
                            <div><p className="text-xs text-gray-400">Avg Daily Sales</p><p className="font-semibold text-gray-700">{item.avgDailySales}/day</p></div>
                          </div>
                          <p className="text-xs text-gray-600 bg-gray-50 rounded-lg p-2 mt-3">{item.explanation}</p>
                        </div>
                        {item.needsReorder && (
                          <div className="flex-shrink-0 text-right">
                            <p className="text-xs text-gray-400">Order Now</p>
                            <p className="text-lg font-bold text-primary-700">{item.reorderQuantity?.toLocaleString()}</p>
                            <p className="text-xs text-gray-400">{item.unit}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* Configuration */}
          {tab === 'config' && (
            loadingPar ? <LoadingSpinner /> : (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>{['Medicine', 'Safety Stock', 'Reorder Qty', 'Lead Time', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {!parLevels || parLevels.length === 0 ? (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No par levels configured</td></tr>
                    ) : parLevels.map(pl => (
                      <tr key={pl.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900">{pl.medicine?.name}</td>
                        <td className="px-4 py-3">{pl.minQuantity?.toLocaleString()}</td>
                        <td className="px-4 py-3">{pl.reorderQuantity?.toLocaleString()}</td>
                        <td className="px-4 py-3">{pl.leadTimeDays} day(s)</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            <button onClick={() => openEdit(pl)} className="p-1.5 rounded text-gray-400 hover:text-primary-600 hover:bg-primary-50"><FiEdit2 className="w-4 h-4" /></button>
                            <button onClick={() => handleDelete(pl.id)} className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"><FiTrash2 className="w-4 h-4" /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </>
      )}

      {/* Modal */}
      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Par Level' : 'Set Par Level'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <label className="label">Medicine *</label>
            <input className="input" placeholder="Search medicine..." value={medSearch} onChange={e => handleMedSearch(e.target.value)} autoComplete="off" disabled={!!editing} />
            {medResults.length > 0 && (
              <div className="absolute z-10 w-full bg-white border border-gray-200 rounded-lg shadow mt-1 max-h-40 overflow-y-auto">
                {medResults.map(m => <button key={m.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50" onClick={() => selectMed(m)}>{m.name}</button>)}
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label">Safety Stock *</label>
              <input type="number" min="0" className="input" placeholder="e.g. 50" value={form.minQuantity} onChange={e => setForm(f => ({ ...f, minQuantity: e.target.value }))} required />
              <p className="text-xs text-gray-400 mt-1">Minimum to keep</p>
            </div>
            <div>
              <label className="label">Reorder Qty *</label>
              <input type="number" min="1" className="input" placeholder="e.g. 200" value={form.reorderQuantity} onChange={e => setForm(f => ({ ...f, reorderQuantity: e.target.value }))} required />
              <p className="text-xs text-gray-400 mt-1">How much to order</p>
            </div>
            <div>
              <label className="label">Lead Time (days) *</label>
              <input type="number" min="0" className="input" placeholder="e.g. 3" value={form.leadTimeDays} onChange={e => setForm(f => ({ ...f, leadTimeDays: e.target.value }))} required />
              <p className="text-xs text-gray-400 mt-1">Days to receive</p>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={submitting}>{submitting ? 'Saving...' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ParLevelsPage;
