import React, { useMemo, useState } from 'react';
import KpiCard from '../components/KpiCard.jsx';
import HazardBadge from '../components/HazardBadge.jsx';
import DataSourceBadge from '../components/DataSourceBadge.jsx';
import LiveGisLeafletMap from '../components/LiveGisLeafletMap.jsx';
import { useLiveDistricts } from '../data/useLiveDistricts.js';
import { HAZARD_LEVELS, REGIONS, SEVERITY, fmt } from '../data/catalog.js';
import {
  IconMap, IconRefresh, IconDownload, IconAlertTriangle, IconBell, IconActivity,
  IconCheckCircle, IconWifiOff, IconCloudRain, IconMapPin, IconMountain,
} from '../components/icons.jsx';

function downloadCSV(filename, headers, rows) {
  const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export default function Dashboard({ selection, selectDistrict, goTo }) {
  const live = useLiveDistricts();
  const [regionFilter, setRegionFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [showHotspots, setShowHotspots] = useState(true);
  const [showEvents, setShowEvents] = useState(false);
  const [bigMap, setBigMap] = useState(false);

  const counts = live.data?.counts || {};
  const rows = useMemo(() => live.list
    .filter((d) => (regionFilter === 'all' || d.region === regionFilter) && (levelFilter === 'all' || d.level === levelFilter))
    .sort((a, b) => (SEVERITY[b.level] - SEVERITY[a.level]) || ((b.ratio || 0) - (a.ratio || 0))), [live.list, regionFilter, levelFilter]);

  const rains = live.list.map((d) => d.weather?.rain_mm?.['24']).filter((v) => typeof v === 'number');
  const avgRain = rains.length ? rains.reduce((a, b) => a + b, 0) / rains.length : null;
  const usingOpenData = live.list.some((d) => d.weather?.interval_hours > 1);
  const rateLimited = live.list.some((d) => d.weather_issue === 'rate_limited' || /HTTP 429/.test(d.weather?.reason || ''));
  const hotspotCount = live.list.reduce((s, d) => s + (d.hotspots || []).length, 0);

  function exportCSV() {
    downloadCSV('sanket-districts-live.csv',
      ['District', 'State', 'Level', 'Ratio to threshold', 'Governing window (h)', 'Rain 24h (mm)', 'Rain 72h (mm)', 'Soil 7-28cm (m3/m3)', 'Data status', 'Threshold', 'Evaluated at'],
      rows.map((d) => [d.name, d.state, d.level, d.ratio, d.governing_window?.hours, d.weather?.rain_mm?.['24'], d.weather?.rain_mm?.['72'],
        d.weather?.soil_moisture_7_28cm, d.weather_status, d.threshold_region?.label, d.evaluated_at]));
  }

  return (
    <div className="overview-layout">
      <section className="district-watch">
        <div>
          <h2>District watch</h2>
          {live.data && (
            <div className="watch-summary">
              <span><IconMapPin />{live.list.length} districts</span>
              <span><IconMountain />{hotspotCount} hotspots</span>
            </div>
          )}
        </div>
        <div className="watch-actions">
          {live.data && <span>Updated {new Date(live.data.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
          <button className="btn" onClick={() => live.refresh(true)} disabled={live.loading}>
            <IconRefresh />{live.loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </section>

      {!live.data && <div className="card" style={{ padding: 20, color: live.loading ? undefined : 'var(--hazard-danger)' }}>{live.loading ? 'Loading live data for all districts…' : live.error}</div>}

      {live.data && (
        <>
          {usingOpenData && <div className="card" role="status" style={{ padding: '12px 16px' }}>
            Districts using AWS Open Data show rainfall in three-hour intervals.
          </div>}
          {rateLimited && <div className="card" role="status" style={{ padding: '12px 16px' }}>
            Open-Meteo’s request limit was reached. Districts without a saved reading show “No data”.
          </div>}
          <div className="grid kpi-row">
            <KpiCard label="Danger" value={counts.danger ?? 0} tone="danger" icon={IconAlertTriangle} />
            <KpiCard label="Warning" value={counts.warning ?? 0} tone="warning" icon={IconBell} />
            <KpiCard label="Watch" value={counts.watch ?? 0} tone="watch" icon={IconActivity} />
            <KpiCard label="Normal" value={counts.normal ?? 0} tone="normal" icon={IconCheckCircle} />
            <KpiCard label="No data" value={counts.unknown ?? 0} icon={IconWifiOff} />
            <KpiCard label="Avg rain · 24 h" value={avgRain == null ? '—' : <>{avgRain.toFixed(1)} <small>mm</small></>} tone="rain" icon={IconCloudRain} />
          </div>

          <div className="card risk-panel">
            <div className="card-head">
              <h2 className="card-title"><IconMap width={21} height={21} />Risk map</h2>
              <div className="map-options">
                <label><input type="checkbox" checked={showHotspots} onChange={() => setShowHotspots((v) => !v)} />Hotspots</label>
                <label><input type="checkbox" checked={showEvents} onChange={() => setShowEvents((v) => !v)} />Past disasters</label>
                <button className="btn" onClick={() => setBigMap((v) => !v)} aria-expanded={bigMap}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                    <path d={bigMap ? 'M1 6h5V1m4 0v5h5m0 4h-5v5m-4 0v-5H1' : 'M1 6V1h5m4 0h5v5m0 4v5h-5m-4 0H1v-5'} />
                  </svg>
                  {bigMap ? 'Collapse' : 'Expand'}
                </button>
              </div>
            </div>
            <LiveGisLeafletMap districts={live.list} selectedDistrictId={selection?.districtId}
              onSelectDistrict={(id) => goTo('monitor', { districtId: id })}
              showHotspots={showHotspots} showEvents={showEvents} height={bigMap ? 760 : 460} />
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card-title">Districts <span className="district-count">{rows.length}</span></h2>
              <div className="district-filters">
                <select className="select-control" aria-label="Region" value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
                  <option value="all">All regions</option>
                  {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <select className="select-control" aria-label="Risk level" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
                  <option value="all">All levels</option>
                  {[...HAZARD_LEVELS, 'unknown'].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <button className="btn primary" onClick={exportCSV}><IconDownload />Export CSV</button>
              </div>
            </div>
            <div className="table-scroll" style={{ overflowX: 'auto' }}>
              <table className="data-table nowrap-num" style={{ width: '100%', fontSize: 12.5 }}>
                <thead>
                  <tr><th>District</th><th>Level</th><th>Rain ÷ threshold</th><th>Confidence</th><th>Rain 24 h</th><th>Rain 72 h</th><th>Soil moisture</th></tr>
                </thead>
                <tbody>
                  {!rows.length && <tr><td colSpan={7}>No districts match these filters.</td></tr>}
                  {rows.map((d) => (
                    <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => goTo('monitor', { districtId: d.id })}>
                      <td><button className="district-link" onClick={(e) => { e.stopPropagation(); goTo('monitor', { districtId: d.id }); }}>{d.name}</button><div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>{d.state}</div></td>
                      <td style={{ whiteSpace: 'nowrap' }}><HazardBadge level={d.level} size="sm" />
                        {d.weather_status !== 'live' && <span style={{ marginLeft: 6 }}><DataSourceBadge compact status={d.weather_status} ageMinutes={d.weather?.age_minutes} /></span>}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{typeof d.ratio === 'number' ? `${d.ratio.toFixed(2)}×${d.governing_window ? ` · ${d.governing_window.hours} h` : ''}` : '—'}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{typeof d.confidence === 'number' ? `${Math.round(d.confidence * 100)}%` : '—'}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{fmt(d.weather?.rain_mm?.['24'], 1, ' mm')}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{fmt(d.weather?.rain_mm?.['72'], 1, ' mm')}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{fmt(d.weather?.soil_moisture_7_28cm, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
