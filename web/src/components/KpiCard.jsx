import React from 'react';

export default function KpiCard({ label, value, sub, tone, icon: Icon }) {
  return (
    <div className="kpi-card" data-tone={tone}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {Icon && <span className="kpi-icon"><Icon width={20} height={20} aria-hidden="true" /></span>}
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}
