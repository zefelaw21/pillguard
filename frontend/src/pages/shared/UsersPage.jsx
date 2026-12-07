import React, { useState } from 'react';
import { usersAPI, pharmaciesAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import Modal from '../../components/common/Modal';
import Table from '../../components/common/Table';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2 } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';

const roleBadge = { ADMIN: 'badge-critical', PHARMACY_MANAGER: 'badge-medium', SELLER: 'badge-info' };

const UsersPage = () => {
  const { user, isAdmin } = useAuth();
  const { data: users, loading, refetch } = useFetch(() => usersAPI.getAll());
  // Filter: admin sees only managers, manager sees only sellers
  const filteredUsers = (users || []).filter(u =>
    isAdmin ? u.role === 'PHARMACY_MANAGER' : u.role === 'SELLER'
  );
  const { data: pharmacies } = useFetch(() => isAdmin ? pharmaciesAPI.getAll() : Promise.resolve({ data: { data: [] } }));
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'SELLER', pharmacyId: '' });
  const [submitting, setSubmitting] = useState(false);

  const allowedRoles = isAdmin ? ['PHARMACY_MANAGER'] : ['SELLER'];
  const roleLabel = isAdmin ? 'Pharmacy Manager' : 'Seller';

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', email: '', password: '', role: allowedRoles[0], pharmacyId: isAdmin ? '' : user?.pharmacyId });
    setShowModal(true);
  };
  const openEdit = (u) => {
    setEditing(u);
    setForm({ name: u.name, email: u.email, password: '', role: u.role, pharmacyId: u.pharmacyId || '' });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = { ...form };
      if (!payload.password) delete payload.password;
      if (editing) {
        await usersAPI.update(editing.id, payload);
        toast.success('User updated');
      } else {
        await usersAPI.create(payload);
        toast.success('User created');
      }
      setShowModal(false);
      refetch();
    } catch { } finally { setSubmitting(false); }
  };

  const columns = [
    { key: 'name', label: 'Name', render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
    { key: 'email', label: 'Email', render: (r) => <span className="text-gray-600">{r.email}</span> },
    { key: 'role', label: 'Role', render: (r) => <span className={roleBadge[r.role]}>{r.role.replace('_', ' ')}</span> },
    { key: 'pharmacy', label: 'Pharmacy', render: (r) => r.pharmacy?.name || '—' },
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
        <h1 className="text-2xl font-bold text-gray-900">{isAdmin ? 'Pharmacy Managers' : 'Sellers'}</h1>
        <button onClick={openCreate} className="btn-primary"><FiPlus /> Add {roleLabel}</button>
      </div>

      <Table columns={columns} data={filteredUsers} loading={loading} />

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? `Edit ${roleLabel}` : `Add ${roleLabel}`}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Name *</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Email *</label>
            <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div>
            <label className="label">{editing ? 'New Password (leave blank to keep)' : 'Password *'}</label>
            <input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!editing} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Role</label>
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {allowedRoles.map(r => (
                  <option key={r} value={r}>{r.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Pharmacy</label>
              <select className="input" value={form.pharmacyId} onChange={(e) => setForm({ ...form, pharmacyId: e.target.value })}
                disabled={!isAdmin}>
                <option value="">— None —</option>
                {(pharmacies || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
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

export default UsersPage;
