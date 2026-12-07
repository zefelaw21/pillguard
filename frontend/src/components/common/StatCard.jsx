import React from 'react';

const configs = {
  blue:   { bg: 'bg-blue-50',    icon: 'bg-blue-600 text-white',    border: 'border-blue-200' },
  red:    { bg: 'bg-red-50',     icon: 'bg-red-600 text-white',     border: 'border-red-200' },
  green:  { bg: 'bg-emerald-50', icon: 'bg-emerald-600 text-white', border: 'border-emerald-200' },
  yellow: { bg: 'bg-amber-50',   icon: 'bg-amber-500 text-white',   border: 'border-amber-200' },
  purple: { bg: 'bg-purple-50',  icon: 'bg-purple-600 text-white',  border: 'border-purple-200' },
  cyan:   { bg: 'bg-cyan-50',    icon: 'bg-cyan-600 text-white',    border: 'border-cyan-200' },
};

const StatCard = ({ title, value, subtitle, icon: Icon, color = 'blue', trend }) => {
  const c = configs[color] || configs.blue;
  return (
    <div className={`bg-white border ${c.border} p-5 shadow-sm`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide truncate">{title}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1.5">{value ?? '—'}</p>
          {subtitle && <p className="text-xs text-gray-400 mt-1 truncate">{subtitle}</p>}
          {trend !== undefined && (
            <span className={`inline-flex items-center text-xs font-semibold mt-1 px-1.5 py-0.5 ${trend >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
              {trend >= 0 ? '↑' : '↓'} {Math.abs(trend)}%
            </span>
          )}
        </div>
        {Icon && (
          <div className={`w-10 h-10 ${c.icon} flex items-center justify-center flex-shrink-0`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
};
export default StatCard;
