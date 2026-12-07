import React, { useState } from 'react';
import { salesAPI, medicinesAPI } from '../../api';
import toast from 'react-hot-toast';
import useFetch from '../../hooks/useFetch';
import Table from '../../components/common/Table';
import { format } from 'date-fns';
import { FiPlus } from 'react-icons/fi';

const SalesPage = () => {
  const [form, setForm] = useState({ medicineId: '', quantity: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const { data: sales, loading, refetch } = useFetch(() => salesAPI.getAll({ limit: 50 }));

  const handleSearchMedicine = async (q) => {
    setSearch(q);
    if (q.length < 2) { setSearchResults([]); return; }
    try {
      const { data } = await medicinesAPI.search(q);
      setSearchResults(data.data);
    } catch { /* silent */ }
  };

  const selectMedicine = (med) => {
    setForm({ ...form, medicineId: med.id });
    setSearch(med.name);
    setSearchResults([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.medicineId) { toast.error('Select a medicine'); return; }
    setSubmitting(true);
    try {
      const { data } = await salesAPI.record({
        medicineId: form.medicineId,
        quantity: parseInt(form.quantity),
        notes: form.notes,
      });
      toast.success(`Sale recorded. Remaining stock: ${data.data.remainingStock}`);
      setForm({ medicineId: '', quantity: '', notes: '' });
      setSearch('');
      refetch();
    } catch { /* handled by axios */ } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { key: 'medicine', label: 'Medicine', render: (r) => r.medicine?.name || '—' },
    { key: 'quantity', label: 'Qty Sold', render: (r) => <span className="font-semibold text-gray-900">{r.quantity}</span> },
    { key: 'saleDate', label: 'Date', render: (r) => format(new Date(r.saleDate), 'MMM d, yyyy HH:mm') },
    { key: 'soldBy', label: 'Sold By', render: (r) => r.soldBy?.name || '—' },
    { key: 'notes', label: 'Notes', render: (r) => r.notes || '—' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Sales</h1>

      {/* Record sale form */}
      <div className="card">
        <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <FiPlus /> Record a Sale
        </h2>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="relative">
            <label className="label">Medicine *</label>
            <input
              className="input"
              placeholder="Search medicine..."
              value={search}
              onChange={(e) => handleSearchMedicine(e.target.value)}
              autoComplete="off"
              required={!form.medicineId}
            />
            {searchResults.length > 0 && (
              <div className="absolute z-10 w-full bg-white border border-gray-200 rounded-lg shadow-lg mt-1 max-h-48 overflow-y-auto">
                {searchResults.map((m) => (
                  <button
                    key={m.id} type="button"
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                    onClick={() => selectMedicine(m)}
                  >
                    {m.name} <span className="text-gray-400 text-xs">{m.category}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="label">Quantity *</label>
            <input
              type="number" min="1" className="input" placeholder="e.g. 20"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              required
            />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-primary w-full justify-center" disabled={submitting}>
              {submitting ? 'Saving...' : 'Record Sale'}
            </button>
          </div>
        </form>
      </div>

      {/* Sales history */}
      <div className="card">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Recent Sales</h2>
        <Table columns={columns} data={sales?.sales} loading={loading} emptyMessage="No sales recorded yet" />
      </div>
    </div>
  );
};

export default SalesPage;
