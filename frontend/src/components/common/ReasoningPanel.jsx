import React, { useState } from 'react';
import { FiChevronDown, FiChevronUp, FiAlertTriangle, FiInfo, FiCheckCircle, FiCpu, FiCloud } from 'react-icons/fi';

const ReasoningPanel = ({ reasoning, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  if (!reasoning) return null;

  const {
    summary, calculation, methodExplanation, demandCalculation,
    quantityDerivation, trendExplanation, reorderContext,
    wasteCalculation, needExplanation, supplierExplanation,
    supplierImpact, implication, action, limitations,
    confidencePct, confidenceLabel,
    externalContext,  // ← real-world context
  } = reasoning;

  const confidenceColor =
    confidencePct >= 80 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' :
    confidencePct >= 50 ? 'text-blue-700 bg-blue-50 border-blue-200' :
    confidencePct >= 20 ? 'text-amber-700 bg-amber-50 border-amber-200' :
                          'text-red-700 bg-red-50 border-red-200';

  return (
    <div className="mt-3 rounded-xl border border-blue-100 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <FiCpu className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
          <span className="text-xs font-bold text-blue-800 uppercase tracking-wide">Why this prediction?</span>
          {confidencePct !== undefined && (
            <span className={`text-xs px-2 py-0.5 rounded-full border font-bold ${confidenceColor}`}>
              {confidencePct}% confidence
            </span>
          )}
          {externalContext && (
            <span className="text-xs px-2 py-0.5 rounded-full border font-bold text-teal-700 bg-teal-50 border-teal-200 flex items-center gap-1">
              <FiCloud className="w-2.5 h-2.5" /> Live Context
            </span>
          )}
        </div>
        {open
          ? <FiChevronUp className="w-4 h-4 text-blue-500" />
          : <FiChevronDown className="w-4 h-4 text-blue-500" />
        }
      </button>

      {open && (
        <div className="px-4 py-3 space-y-3 bg-white text-xs text-gray-700 border-t border-blue-100">

          {summary && (
            <div className="p-2.5 bg-blue-50 rounded-lg border border-blue-100 font-medium text-blue-900">
              {summary}
            </div>
          )}

          {(calculation || demandCalculation || wasteCalculation || needExplanation) && (
            <Section icon="📊" label="How it was calculated" color="bg-slate-50 border-slate-200">
              {calculation && <p>{calculation}</p>}
              {demandCalculation && <p>{demandCalculation}</p>}
              {wasteCalculation && <p>{wasteCalculation}</p>}
              {needExplanation && <p>{needExplanation}</p>}
            </Section>
          )}

          {(methodExplanation || supplierExplanation) && (
            <Section icon="🔬" label="Method & data used" color="bg-purple-50 border-purple-100">
              {methodExplanation && <p>{methodExplanation}</p>}
              {supplierExplanation && <p>{supplierExplanation}</p>}
              {supplierImpact && <p className="mt-1">{supplierImpact}</p>}
            </Section>
          )}

          {(quantityDerivation || trendExplanation || reorderContext) && (
            <Section icon="📋" label="Purchase details" color="bg-amber-50 border-amber-100">
              {quantityDerivation && <p>{quantityDerivation}</p>}
              {trendExplanation && <p className="mt-1">{trendExplanation}</p>}
              {reorderContext && <p className="mt-1 font-semibold text-orange-700">{reorderContext}</p>}
            </Section>
          )}

          {/* ── Real-world external context ───────────────────── */}
          {externalContext && (
            <Section icon="🌍" label="Real-world context (live)" color="bg-teal-50 border-teal-200">
              {externalContext.weatherSummary && (
                <div className="mb-2">
                  <p className="font-semibold text-teal-800 mb-0.5">🌤 Weather</p>
                  <p>{externalContext.weatherSummary}</p>
                </div>
              )}
              {externalContext.seasonContext && (
                <div className="mb-2">
                  <p className="font-semibold text-teal-800 mb-0.5">📅 Season</p>
                  <p>{externalContext.seasonContext}</p>
                </div>
              )}
              {externalContext.diseasePressure && (
                <div className="mb-2">
                  <p className="font-semibold text-teal-800 mb-0.5">🦠 Disease Pressure</p>
                  <p>{externalContext.diseasePressure}</p>
                </div>
              )}
              {externalContext.demandSignal && (
                <div className="p-2 bg-teal-100 rounded border border-teal-200 font-semibold text-teal-900">
                  {externalContext.demandSignal}
                </div>
              )}
              {externalContext.dataSource && (
                <p className="mt-1 text-gray-400 italic">{externalContext.dataSource}</p>
              )}
            </Section>
          )}

          {implication && (
            <Section icon="💡" label="What this means" color="bg-blue-50 border-blue-100">
              <p>{implication}</p>
            </Section>
          )}

          {action && (
            <Section icon="✅" label="Recommended action" color="bg-emerald-50 border-emerald-100">
              <p className="font-semibold text-emerald-800">{action}</p>
            </Section>
          )}

          {limitations && limitations.length > 0 && (
            <Section icon="⚠️" label="Limitations" color="bg-amber-50 border-amber-100">
              <ul className="space-y-1.5">
                {limitations.map((l, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <FiAlertTriangle className="w-3 h-3 text-amber-500 mt-0.5 flex-shrink-0" />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </div>
  );
};

const Section = ({ icon, label, children, color = 'bg-gray-50 border-gray-200' }) => (
  <div className={`rounded-lg border p-2.5 ${color}`}>
    <p className="text-xs font-bold text-gray-700 mb-1.5">{icon} {label}</p>
    <div className="space-y-1 text-gray-600">{children}</div>
  </div>
);

export default ReasoningPanel;
