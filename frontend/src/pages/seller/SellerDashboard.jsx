import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiPlus, FiSearch, FiAlertTriangle } from 'react-icons/fi';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useFetch from '../../hooks/useFetch';
import { inventoryAPI } from '../../api';

const SellerDashboard = () => {
  const { data: inventory, loading } = useFetch(() => inventoryAPI.get());
  const [search, setSearch] = useState('');

  const filtered = (inventory || []).filter((item) =>
    item.medicineName.toLowerCase().includes(search.toLowerCase())
  );

  const lowStock = (inventory || []).filter((item) => item.totalQuantity < 50);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Medicine Availability</h1>
        <Link to="/sales/record" className="btn-primary">
          <FiPlus className="w-4 h-4" /> Record Sale
        </Link>
      </div>

      {/* Low stock warnings */}
      {lowStock.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <FiAlertTriangle className="text-amber-600 w-4 h-4" />
            <p className="text-sm font-medium text-amber-800">
              {lowStock.length} medicine(s) running low
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {lowStock.map((item) => (
              <span key={item.medicineId} className="text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded-full">
                {item.medicineName} ({item.totalQuantity})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
        <input
          className="input pl-9"
          placeholder="Search medicines..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Medicine grid */}
      {loading ? <LoadingSpinner /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const isLow = item.totalQuantity < 50;
            const isOut = item.totalQuantity === 0;
            return (
              <div key={item.medicineId} className={`card ${isOut ? 'border-red-200 bg-red-50' : isLow ? 'border-amber-200 bg-amber-50' : ''}`}>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-semibold text-gray-900">{item.medicineName}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{item.category || 'General'}</p>
                  </div>
                  {isOut && <span className="badge-critical">Out</span>}
                  {!isOut && isLow && <span className="badge-high">Low</span>}
                  {!isOut && !isLow && <span className="badge-low">In Stock</span>}
                </div>
                <div className="mt-3 pt-3 border-t border-gray-100">
                  <p className="text-2xl font-bold text-gray-900">
                    {item.totalQuantity.toLocaleString()}
                    <span className="text-sm font-normal text-gray-500 ml-1">{item.unit}</span>
                  </p>
                  {item.earliestExpiry && (
                    <p className="text-xs text-gray-500 mt-1">
                      Earliest expiry: {new Date(item.earliestExpiry).toLocaleDateString()}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="col-span-full text-center text-gray-400 py-8">No medicines found</p>
          )}
        </div>
      )}
    </div>
  );
};

export default SellerDashboard;
