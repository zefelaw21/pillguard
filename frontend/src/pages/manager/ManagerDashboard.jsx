import React from 'react';
import { FiPackage, FiAlertTriangle, FiTrendingUp, FiShoppingCart } from 'react-icons/fi';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import StatCard from '../../components/common/StatCard';
import RiskBadge from '../../components/common/RiskBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useFetch from '../../hooks/useFetch';
import { reportsAPI, predictionsAPI } from '../../api';
import { format } from 'date-fns';

const ManagerDashboard = () => {
  const { data: summary, loading } = useFetch(() => reportsAPI.dashboardSummary());
  const { data: predictions } = useFetch(() => predictionsAPI.get());
  const { data: trend } = useFetch(() => reportsAPI.salesTrend({ days: 30 }));
  const { data: topMeds } = useFetch(() => reportsAPI.topMedicines({ limit: 5 }));

  if (loading) return <LoadingSpinner text="Loading dashboard..." />;

  const criticalPredictions = (predictions || []).filter((p) => ['CRITICAL', 'HIGH', 'OUT_OF_STOCK'].includes(p.riskLevel));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Pharmacy Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Active Batches" value={summary?.totalActiveBatches} icon={FiPackage} color="blue" />
        <StatCard title="Total Stock" value={summary?.totalStockUnits?.toLocaleString()} icon={FiShoppingCart} color="green" />
        <StatCard title="Expiring ≤30 Days" value={summary?.expiringSoon30Days} icon={FiAlertTriangle} color="yellow" />
        <StatCard title="Sales This Month" value={summary?.salesLast30Days?.toLocaleString()} icon={FiTrendingUp} color="purple" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Sales Trend — Last 30 Days</h2>
          {trend && trend.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'MMM d')} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Line type="monotone" dataKey="totalSold" stroke="#2563eb" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-gray-400 text-center py-10">No sales recorded yet</p>
          )}
        </div>

        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">⚠️ At-Risk Medicines</h2>
          {criticalPredictions.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">No critical shortages detected ✅</p>
          ) : (
            <div className="space-y-2">
              {criticalPredictions.slice(0, 6).map((p) => (
                <div key={p.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{p.medicine?.name}</p>
                    <p className="text-xs text-gray-500">
                      {p.predictedValue !== 999 ? `~${Math.round(p.predictedValue)} days left` : 'No data'}
                      {' · '}{p.currentStock} in stock
                    </p>
                  </div>
                  <RiskBadge level={p.riskLevel} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top medicines */}
      <div className="card">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Top Selling Medicines</h2>
        <div className="space-y-2">
          {!topMeds || topMeds.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">No sales data yet</p>
          ) : topMeds.map((m, i) => (
            <div key={m.medicineId} className="flex items-center gap-3">
              <span className="text-xs text-gray-400 w-4">{i + 1}</span>
              <div className="flex-1">
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium text-gray-800">{m.medicineName}</span>
                  <span className="text-gray-500">{m.totalSold} units</span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-1.5">
                  <div
                    className="bg-primary-500 h-1.5 rounded-full"
                    style={{ width: `${Math.min(100, (m.totalSold / (topMeds[0]?.totalSold || 1)) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ManagerDashboard;
