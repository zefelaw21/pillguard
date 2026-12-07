import React from 'react';
import {
  FiBox, FiPackage, FiAlertTriangle, FiTrendingUp,
  FiRepeat, FiUsers, FiActivity,
} from 'react-icons/fi';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';
import StatCard from '../../components/common/StatCard';
import RiskBadge from '../../components/common/RiskBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useFetch from '../../hooks/useFetch';
import { reportsAPI, predictionsAPI } from '../../api';
import { format } from 'date-fns';

const AdminDashboard = () => {
  const { data: summary, loading: loadingSummary } = useFetch(() => reportsAPI.dashboardSummary());
  const { data: ranking, loading: loadingRanking } = useFetch(() => predictionsAPI.shortageRanking({ limit: 8 }));
  const { data: trend } = useFetch(() => reportsAPI.salesTrend({ days: 30 }));
  const { data: topMeds } = useFetch(() => reportsAPI.topMedicines({ limit: 5 }));

  if (loadingSummary) return <LoadingSpinner text="Loading dashboard..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Network Overview</h1>
        <p className="text-sm text-gray-500 mt-1">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <StatCard title="Total Pharmacies" value={summary?.totalPharmacies} icon={FiBox} color="blue" />
        <StatCard title="Medicine Types" value={summary?.totalMedicineTypes} icon={FiPackage} color="purple" />
        <StatCard title="Total Stock Units" value={summary?.totalStockUnits?.toLocaleString()} icon={FiActivity} color="green" />
        <StatCard title="Expiring ≤30 Days" value={summary?.expiringSoon30Days} icon={FiAlertTriangle} color="yellow" />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <StatCard title="Expired Batches" value={summary?.expiredBatches} icon={FiAlertTriangle} color="red" />
        <StatCard title="Sales This Month" value={summary?.salesLast30Days?.toLocaleString()} icon={FiTrendingUp} color="green" />
        <StatCard title="Active Batches" value={summary?.totalActiveBatches} icon={FiRepeat} color="blue" />
        <StatCard title="Users" value={summary?.totalUsers} icon={FiUsers} color="purple" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Sales trend chart */}
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Network Sales — Last 30 Days</h2>
          {trend && trend.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'MMM d')} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => [v, 'Units Sold']} labelFormatter={(l) => format(new Date(l), 'MMM d, yyyy')} />
                <Line type="monotone" dataKey="totalSold" stroke="#2563eb" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-gray-400 text-center py-10">No sales data yet</p>
          )}
        </div>

        {/* Top medicines chart */}
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Top 5 Medicines by Sales</h2>
          {topMeds && topMeds.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={topMeds} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="medicineName" type="category" width={100} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="totalSold" fill="#2563eb" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-gray-400 text-center py-10">No data yet</p>
          )}
        </div>
      </div>

      {/* Shortage risk ranking */}
      <div className="card">
        <h2 className="text-base font-semibold text-gray-900 mb-4">🚨 Shortage Risk Ranking</h2>
        {loadingRanking ? <LoadingSpinner size="sm" /> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-gray-500 uppercase">
                  <th className="pb-2 pr-4">#</th>
                  <th className="pb-2 pr-4">Medicine</th>
                  <th className="pb-2 pr-4">Pharmacy</th>
                  <th className="pb-2 pr-4">Stock</th>
                  <th className="pb-2 pr-4">Avg Daily</th>
                  <th className="pb-2 pr-4">Days Left</th>
                  <th className="pb-2">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!ranking || ranking.length === 0 ? (
                  <tr><td colSpan={7} className="py-6 text-center text-gray-400">No high-risk items — looking good!</td></tr>
                ) : ranking.map((item, i) => (
                  <tr key={`${item.pharmacyId}-${item.medicineId}`} className="hover:bg-gray-50">
                    <td className="py-2 pr-4 text-gray-400 font-mono">{i + 1}</td>
                    <td className="py-2 pr-4 font-medium text-gray-900">{item.medicineName}</td>
                    <td className="py-2 pr-4 text-gray-600">{item.pharmacyName}</td>
                    <td className="py-2 pr-4 text-gray-700">{item.currentStock?.toLocaleString()}</td>
                    <td className="py-2 pr-4 text-gray-600">{item.avgDailySales}/day</td>
                    <td className="py-2 pr-4 font-semibold text-gray-900">
                      {item.daysUntilStockout !== null ? `${item.daysUntilStockout} days` : '—'}
                    </td>
                    <td className="py-2"><RiskBadge level={item.riskLevel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
