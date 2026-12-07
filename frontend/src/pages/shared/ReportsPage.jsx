import React, { useState } from 'react';
import useFetch from '../../hooks/useFetch';
import { reportsAPI } from '../../api';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { format } from 'date-fns';

const COLORS = ['#2563eb', '#7c3aed', '#dc2626', '#d97706', '#16a34a', '#0891b2'];

const ReportsPage = () => {
  const [days, setDays] = useState(30);
  const { data: summary } = useFetch(() => reportsAPI.dashboardSummary());
  const { data: trend, loading: loadingTrend } = useFetch(() => reportsAPI.salesTrend({ days }), [days]);
  const { data: topMeds, loading: loadingTop } = useFetch(() => reportsAPI.topMedicines({ limit: 10, days }), [days]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Reports & Analytics</h1>
        <select className="input w-auto" value={days} onChange={(e) => setDays(parseInt(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      {/* Summary cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Stock Units', value: summary.totalStockUnits?.toLocaleString() },
            { label: 'Active Batches', value: summary.totalActiveBatches },
            { label: 'Expiring ≤30 Days', value: summary.expiringSoon30Days },
            { label: `Sales (${days}d)`, value: summary.salesLast30Days?.toLocaleString() },
          ].map((s) => (
            <div key={s.label} className="card text-center">
              <p className="text-2xl font-bold text-gray-900">{s.value ?? '—'}</p>
              <p className="text-xs text-gray-500 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Sales trend */}
      <div className="card">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Daily Sales Trend</h2>
        {loadingTrend ? <LoadingSpinner size="sm" /> : trend && trend.length > 0 ? (
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'MMM d')} tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip formatter={(v) => [v, 'Units']} labelFormatter={(l) => format(new Date(l), 'MMM d, yyyy')} />
              <Line type="monotone" dataKey="totalSold" stroke="#2563eb" strokeWidth={2} dot={false} name="Units Sold" />
            </LineChart>
          </ResponsiveContainer>
        ) : <p className="text-center text-gray-400 py-8">No sales data for this period</p>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top medicines bar */}
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Top Medicines by Sales</h2>
          {loadingTop ? <LoadingSpinner size="sm" /> : topMeds && topMeds.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={topMeds} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="medicineName" type="category" width={110} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="totalSold" fill="#2563eb" radius={[0, 4, 4, 0]} name="Units Sold" />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-center text-gray-400 py-8">No data</p>}
        </div>

        {/* Top medicines pie */}
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Sales Distribution</h2>
          {topMeds && topMeds.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={topMeds.slice(0, 6)} dataKey="totalSold" nameKey="medicineName" cx="50%" cy="50%" outerRadius={90} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                  {topMeds.slice(0, 6).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          ) : <p className="text-center text-gray-400 py-8">No data</p>}
        </div>
      </div>
    </div>
  );
};

export default ReportsPage;
