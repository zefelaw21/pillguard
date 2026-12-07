import React from 'react';

const configs = {
  CRITICAL:     { label: '🚨 Critical',     cls: 'badge-critical' },
  HIGH:         { label: '⚠️ High',          cls: 'badge-high' },
  MEDIUM:       { label: '📋 Medium',        cls: 'badge-medium' },
  LOW:          { label: '✅ Low',           cls: 'badge-low' },
  OUT_OF_STOCK: { label: '⛔ Out of Stock',  cls: 'badge-critical' },
  UNKNOWN:      { label: '❓ Unknown',       cls: 'badge-info' },
  EXPIRED:      { label: '❌ Expired',       cls: 'badge-critical' },
  FAST_MOVING:  { label: '📈 Fast Moving',  cls: 'badge-high' },
  SLOW_MOVING:  { label: '📉 Slow Moving',  cls: 'badge-info' },
  STABLE:       { label: '📊 Stable',       cls: 'badge-low' },
};

const RiskBadge = ({ level }) => {
  const config = configs[level] || configs.UNKNOWN;
  return <span className={config.cls}>{config.label}</span>;
};

export default RiskBadge;
