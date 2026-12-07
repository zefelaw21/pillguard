import React, { useState } from 'react';
import { FiSearch } from 'react-icons/fi';
import Table from '../../components/common/Table';
import useFetch from '../../hooks/useFetch';
import { inventoryAPI } from '../../api';
import { format } from 'date-fns';
import { useAuth } from '../../context/AuthContext';

const InventoryPage = () => {
  const { user, isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  // Both Admin and Managers/Sellers see THEIR OWN pharmacy/warehouse stock only.
  // Admin's pharmacyId = 'distributor-main' (Main Distributor warehouse).
  // The backend scopes by pharmacyId when it's provided.
  const { data: inventory, loading } = useFetch(
    () => inventoryAPI.get({ pharmacyId: user?.pharmacyId }),
    [user?.pharmacyId]
  );

  const today = new Date();

  const filtered = (inventory || []).filter((item) => {
    const matchSearch = item.medicineName.toLowerCase().includes(search.toLowerCase());
    const daysToExpiry = item.earliestExpiry
      ? Math.ceil((new Date(item.earliestExpiry) - today) / (1000 * 60 * 60 * 24))
      : 999;
    if (filter === 'low')      return matchSearch && item.totalQuantity < 50;
    if (filter === 'expiring') return matchSearch && daysToExpiry <= 30;
    if (filter === 'out')      return matchSearch && item.totalQuantity === 0;
    return matchSearch;
  });

  const columns = [
    { key: 'medicineName', label: 'Medicine', render: (row) => (
      <span className="font-medium text-gray-900">{row.medicineName}</span>
    )},
    { key: 'totalQuantity', label: 'Total Stock', render: (row) => (
      <span className={`font-semibold ${
        row.totalQuantity === 0 ? 'text-red-600' :
        row.totalQuantity < 50  ? 'text-amber-600' : 'text-gray-900'
      }`}>
        {row.totalQuantity.toLocaleString()} {row.unit}
      </span>
    )},
    { key: 'batches', label: 'Batches', render: (row) => (
      <span className="text-gray-600">{row.batches?.length || 0}</span>
    )},
    { key: 'earliestExpiry', label: 'Earliest Expiry', render: (row) => {
      if (!row.earliestExpiry) return <span className="text-gray-400">—</span>;
      const days = Math.ceil((new Date(row.earliestExpiry) - today) / (1000 * 60 * 60 * 24));
      return (
        <span className={
          days <= 0  ? 'text-red-600 font-medium' :
          days <= 30 ? 'text-amber-600 font-medium' : 'text-gray-600'
        }>
          {format(new Date(row.earliestExpiry), 'MMM d, yyyy')}
          {days <= 30 && <span className="ml-1 text-xs">({days}d)</span>}
        </span>
      );
    }},
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {isAdmin ? '🏭 Warehouse Inventory' : 'My Inventory'}
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {isAdmin
            ? 'Main Distributor warehouse — your own stock'
            : `${user?.pharmacy?.name || 'Your pharmacy'} stock`}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            className="input pl-9"
            placeholder="Search medicine..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All</option>
          <option value="low">Low Stock (&lt;50)</option>
          <option value="expiring">Expiring ≤30 Days</option>
          <option value="out">Out of Stock</option>
        </select>
      </div>

      <div className="flex gap-3 text-sm text-gray-500">
        <span>{filtered.length} items</span>
        {filter !== 'all' && (
          <button onClick={() => setFilter('all')} className="text-blue-600 hover:underline">
            Clear filter
          </button>
        )}
      </div>

      <Table
        columns={columns}
        data={filtered}
        loading={loading}
        emptyMessage="No inventory items found"
      />
    </div>
  );
};

export default InventoryPage;
