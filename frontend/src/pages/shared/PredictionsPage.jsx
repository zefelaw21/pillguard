import React, { useState } from 'react';
import { predictionsAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import RiskBadge from '../../components/common/RiskBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ReasoningPanel from '../../components/common/ReasoningPanel';
import { useAuth } from '../../context/AuthContext';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

const PredictionsPage = () => {
  const { isAdmin } = useAuth();
  const { data: predictions, loading, refetch } = useFetch(() => predictionsAPI.get());
  const { data: expiryRisks, loading: loadingExpiry } = useFetch(() => predictionsAPI.expiryRisk({ days: 90 }));
  const { data: purchases, loading: loadingPurchase } = useFetch(() => predictionsAPI.purchaseRecommendations());
  const [tab, setTab] = useState('stockout');
  const [generating, setGenerating] = useState(false);

  const handleGenerateAll = async () => {
    setGenerating(true);
    try {
      toast.loading('Generating predictions...', { id: 'gen' });
      // Trigger a full network-wide prediction run (no specific medicine/pharmacy needed)
      await predictionsAPI.generateAll();
      toast.success('Predictions updated', { id: 'gen' });
      refetch();
    } catch { toast.dismiss('gen'); } finally { setGenerating(false); }
  };

  const tabs = [
    { id: 'stockout', label: 'Stockout Risk' },
    { id: 'expiry', label: 'Expiry Risk' },
    { id: 'purchase', label: 'Purchase Recommendations' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">AI Predictions & Insights</h1>
        <button onClick={handleGenerateAll} className="btn-secondary" disabled={generating}>
          {generating ? 'Generating...' : '↻ Refresh Predictions'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id ? 'border-primary-600 text-primary-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Stockout Tab ─────────────────────────────────────── */}
      {tab === 'stockout' && (
        loading ? <LoadingSpinner /> : (
          <div className="space-y-3">
            {!predictions || predictions.length === 0 ? (
              <p className="text-center text-gray-400 py-10">No predictions yet. Click "Refresh Predictions".</p>
            ) : (
              predictions
                .sort((a, b) => (a.predictedValue ?? 999) - (b.predictedValue ?? 999))
                .map((p) => (
                  <div key={p.id} className="card">
                    <div className="flex items-center gap-3 mb-1 flex-wrap">
                      <p className="font-semibold text-gray-900">{p.medicine?.name}</p>
                      {isAdmin && <span className="text-xs text-gray-500">@ {p.pharmacy?.name}</span>}
                      <RiskBadge level={p.riskLevel} />
                      {p.usedNetworkFallback && <span className="badge-info text-xs">Network Estimate</span>}
                    </div>

                    {p.insufficientData ? (
                      <p className="text-sm text-amber-700 bg-amber-50 rounded-lg p-2 mt-2">⚠️ {p.notes}</p>
                    ) : (
                      <div className="mt-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                          <div>
                            <p className="text-xs text-gray-400">Current Stock</p>
                            <p className="font-semibold text-gray-900">{p.currentStock?.toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400">Avg Daily Sales</p>
                            <p className="font-semibold text-gray-900">{p.avgDailySales}/day</p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400">Days Until Stockout</p>
                            <p className={`font-semibold ${p.predictedValue <= 7 ? 'text-red-600' : p.predictedValue <= 14 ? 'text-amber-600' : 'text-gray-900'}`}>
                              {p.predictedValue === 999 ? '—' : `~${Math.round(p.predictedValue)} days`}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400">Expected Stockout</p>
                            <p className="font-semibold text-gray-900">
                              {p.forecastDate ? format(new Date(p.forecastDate), 'MMM d, yyyy') : '—'}
                            </p>
                          </div>
                        </div>

                        {/* Lead-time reorder banner */}
                        {p.reorderStatus?.needsReorder && (
                          <div className="mt-2 p-2 rounded-lg text-xs bg-red-50 text-red-800 border border-red-200 font-medium">
                            ⚠️ Reorder point reached. With a {p.reorderStatus.leadTimeDays}-day lead time,
                            order {p.reorderStatus.suggestedOrderQty} units now to avoid falling below safety stock
                            of {p.reorderStatus.minQuantity} units.
                          </div>
                        )}
                        {p.reorderStatus && !p.reorderStatus.needsReorder && (
                          <div className="mt-2 p-2 rounded-lg text-xs bg-gray-50 text-gray-600">
                            ✅ Next reorder in ~{p.reorderStatus.daysUntilReorderPoint ?? '—'} day(s)
                            (reorder point: {p.reorderStatus.reorderPoint} units,
                            lead time: {p.reorderStatus.leadTimeDays} days).
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-xs text-gray-400 mt-2">
                      Method: {p.method} · Confidence: {p.confidenceLevel ? `${Math.round(p.confidenceLevel * 100)}%` : '—'} ·
                      Generated: {format(new Date(p.generatedAt), 'MMM d HH:mm')}
                    </p>

                    {/* Reasoning panel — expandable */}
                    <ReasoningPanel reasoning={p.reasoning} />
                  </div>
                ))
            )}
          </div>
        )
      )}

      {/* ── Expiry Tab ───────────────────────────────────────── */}
      {tab === 'expiry' && (
        loadingExpiry ? <LoadingSpinner /> : (
          <div className="space-y-3">
            {!expiryRisks || expiryRisks.length === 0 ? (
              <p className="text-center text-gray-400 py-10">No near-expiry batches within 90 days ✅</p>
            ) : expiryRisks.map((r) => (
              <div key={r.batchId}
                className={`card border-l-4 ${
                  r.riskLevel === 'EXPIRED' || r.riskLevel === 'CRITICAL' ? 'border-red-500' :
                  r.riskLevel === 'HIGH' ? 'border-amber-500' : 'border-yellow-400'
                }`}>
                <div className="flex items-center gap-3 mb-2 flex-wrap">
                  <p className="font-semibold text-gray-900">{r.medicineName}</p>
                  {isAdmin && <span className="text-xs text-gray-500">@ {r.pharmacyName}</span>}
                  <RiskBadge level={r.riskLevel} />
                  {r.redistributionFeasible && <span className="badge-low text-xs">📦 Redistribution Available</span>}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-2">
                  <div><p className="text-xs text-gray-400">Batch Qty</p><p className="font-semibold">{r.quantity?.toLocaleString()}</p></div>
                  <div>
                    <p className="text-xs text-gray-400">Expiry Date</p>
                    <p className="font-semibold">{format(new Date(r.expiryDate), 'MMM d, yyyy')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Days Until Expiry</p>
                    <p className={`font-semibold ${r.daysUntilExpiry <= 0 ? 'text-red-600' : r.daysUntilExpiry <= 30 ? 'text-amber-600' : 'text-gray-900'}`}>
                      {r.daysUntilExpiry <= 0 ? 'EXPIRED' : `${r.daysUntilExpiry} days`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Expected Unsold</p>
                    <p className="font-semibold text-red-600">
                      {r.expectedUnsold?.toLocaleString()} ({r.wasteRisk}%)
                    </p>
                  </div>
                </div>

                <p className="text-xs text-gray-700 bg-gray-50 rounded-lg p-2 mb-1">{r.recommendation}</p>

                {/* Redistribution suggestion */}
                {r.redistributionFeasible && r.suggestedRecipients?.length > 0 && (
                  <div className="mt-1 p-2 bg-green-50 border border-green-200 rounded-lg text-xs text-green-800">
                    📦 Best redistribution option: <strong>{r.suggestedRecipients[0].pharmacyName}</strong>
                    {' '}(~{r.suggestedRecipients[0].daysOfSupply} days of supply left) —
                    transfer {r.suggestedRecipients[0].suggestedQty} units.
                  </div>
                )}

                {/* Reasoning panel */}
                <ReasoningPanel reasoning={r.reasoning} />
              </div>
            ))}
          </div>
        )
      )}

      {/* ── Purchase Tab ─────────────────────────────────────── */}
      {tab === 'purchase' && (
        loadingPurchase ? <LoadingSpinner /> : (
          <div className="space-y-3">
            {!purchases || purchases.length === 0 ? (
              <p className="text-center text-gray-400 py-10">No purchase recommendations at this time.</p>
            ) : purchases.map((p) => (
              <div key={p.medicineId} className="card">
                <div className="flex items-center gap-3 mb-2 flex-wrap">
                  <p className="font-semibold text-gray-900">{p.medicineName}</p>
                  <RiskBadge level={p.trend} />
                  {p.reorderStatus?.needsReorder && <span className="badge-critical text-xs">🚨 Reorder Now</span>}
                  {p.usedNetworkFallback && <span className="badge-info text-xs">Network Estimate</span>}
                  {p.insufficientData && <span className="badge-info text-xs">Low Confidence</span>}
                </div>

                {!p.insufficientData ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-2">
                    <div><p className="text-xs text-gray-400">Current Stock</p><p className="font-semibold">{p.currentStock?.toLocaleString()}</p></div>
                    <div><p className="text-xs text-gray-400">Avg Daily Sales</p><p className="font-semibold">{p.avgDailySales}/day</p></div>
                    <div>
                      <p className="text-xs text-gray-400">Days Until Stockout</p>
                      <p className="font-semibold text-amber-600">{p.daysUntilStockout ? `~${p.daysUntilStockout}d` : '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400">Suggested Purchase</p>
                      <p className="font-bold text-primary-700 text-base">{p.suggestedPurchaseMin}–{p.suggestedPurchaseMax} units</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 mb-2">{p.reason}</p>
                )}

                {/* Compact reason summary */}
                {p.reason && (
                  <p className="text-xs text-gray-600 bg-blue-50 rounded-lg p-2">💡 {p.reason}</p>
                )}

                {/* Full reasoning panel */}
                <ReasoningPanel reasoning={p.reasoning} />
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};

export default PredictionsPage;
