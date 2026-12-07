import React, { useState } from 'react';
import { medicinesAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import Modal from '../../components/common/Modal';
import Table from '../../components/common/Table';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiSearch } from 'react-icons/fi';

const CATEGORIES = ['Analgesic', 'Antibiotic', 'Antidiabetic', 'Antihypertensive', 'Antacid',
  'Antihistamine', 'Anti-inflammatory', 'Statin', 'Vitamin', 'Other'];

const MedicinesPage = () => {
  const { data: medicines, loading, refetch } = useFetch(() => medicinesAPI.getAll());
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', genericName: '', category: '', unit: 'tablets', description: '' });
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = (medicines || []).filter((m) =>
    m.name.toLowerCase().includes(search.toLowerCase()) ||
    (m.genericName || '').toLowerCase().includes(search.toLowerCase())
  );

  const openCreate = () => { setEditing(null); setForm({ name: '', genericName: '', category: '', unit: 'tablets', description: '' }); setShowModal(true); };
  const openEdit = (m) => { setEditing(m); setForm({ name: m.name, genericName: m.genericName || '', category: m.category || '', unit: m.unit, description: m.description || '' }); setShowModal(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editing) {
        await medicinesAPI.update(editing.id, form);
        toast.success('Medicine updated');
      } else {
        await medicinesAPI.create(form);
        toast.success('Medicine added to catalogue');
      }
      setShowModal(false);
      refetch();
    } catch { } finally { setSubmitting(false); }
  };

  const columns = [
    { key: 'name', label: 'Name', render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
    { key: 'genericName', label: 'Generic Name', render: (r) => r.genericName || '—' },
    { key: 'category', label: 'Category', render: (r) => r.category ? <span className="badge-info">{r.category}</span> : '—' },
    { key: 'unit', label: 'Unit' },
    { key: 'isActive', label: 'Status', render: (r) => <span className={r.isActive ? 'badge-low' : 'badge-critical'}>{r.isActive ? 'Active' : 'Inactive'}</span> },
    { key: 'actions', label: '', render: (r) => (
      <button onClick={() => openEdit(r)} className="p-1.5 rounded text-gray-400 hover:text-primary-600 hover:bg-primary-50">
        <FiEdit2 className="w-4 h-4" />
      </button>
    )},
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Medicine Catalogue</h1>
        <button onClick={openCreate} className="btn-primary"><FiPlus /> Add Medicine</button>
      </div>

      <div className="relative max-w-sm">
        <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
        <input className="input pl-9" placeholder="Search medicines..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <Table columns={columns} data={filtered} loading={loading} emptyMessage="No medicines found" />

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Medicine' : 'Add Medicine'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Name *</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className="label">Generic Name</label>
              <input className="input" value={form.genericName} onChange={(e) => setForm({ ...form, genericName: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Category</label>
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">Select...</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Unit</label>
              <select className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {['tablets', 'capsules', 'ml', 'mg', 'vials', 'units', 'sachets'].map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={submitting}>
              {submitting ? 'Saving...' : editing ? 'Update' : 'Add'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default MedicinesPage;
