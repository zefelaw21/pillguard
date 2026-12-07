import React, { useState } from 'react';
import { pharmaciesAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import Modal from '../../components/common/Modal';
import Table from '../../components/common/Table';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2 } from 'react-icons/fi';

const PharmaciesPage = () => {
  const { data: pharmacies, loading, refetch } = useFetch(() => pharmaciesAPI.getAll());
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', address: '', phone: '' });
  const [submitting, setSubmitting] = useState(false);

  const openCreate = () => { setEditing(null); setForm({ name: '', address: '', phone: '' }); setShowModal(true); };
  const openEdit = (p) => { setEditing(p); setForm({ name: p.name, address: p.address || '', phone: p.phone || '' }); setShowModal(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editing) {
        await pharmaciesAPI.update(editing.id, form);
        toast.success('Pharmacy updated');
      } else {
        await pharmaciesAPI.create(form);
        toast.success('Pharmacy created');
      }
      setShowModal(false);
      refetch();
    } catch { } finally { setSubmitting(false); }
  };

  const columns = [
    { key: 'name', label: 'Name', render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
    { key: 'address', label: 'Address', render: (r) => r.address || '—' },
    { key: 'phone', label: 'Phone', render: (r) => r.phone || '—' },
    { key: '_count', label: 'Users', render: (r) => r._count?.users || 0 },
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
        <h1 className="text-2xl font-bold text-gray-900">Pharmacies</h1>
        <button onClick={openCreate} className="btn-primary"><FiPlus /> Add Pharmacy</button>
      </div>

      <Table columns={columns} data={pharmacies} loading={loading} />

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Pharmacy' : 'Add Pharmacy'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Name *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Address</label>
            <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label className="label">Phone</label>
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={submitting}>
              {submitting ? 'Saving...' : editing ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default PharmaciesPage;
