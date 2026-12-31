import React from 'react';
import { Link, NavLink } from 'react-router';
import Brand from './Brand.jsx';
import { canAccess, getRoute, pathFor } from '../routes.js';
import {
  IconGrid, IconMonitor, IconBell, IconHistory, IconUser, IconLock,
  IconBuilding, IconFileText, IconInfo, IconGlobe, IconRoad, IconSatellite
} from './icons.jsx';

const ICONS = {
  'field-officer': IconUser,
  admin: IconLock,
  overview: IconGrid,
  monitor: IconMonitor,
  'tactical-3d': IconGlobe,
  history: IconHistory,
  infra: IconBuilding,
  alerts: IconBell,
  reports: IconFileText,
  'data-model': IconInfo,
  'road-blockage': IconRoad,
  'satellite-scars': IconSatellite,
};

const GROUPS = [
  ['Monitoring', ['overview', 'monitor', 'tactical-3d', 'satellite-scars', 'history']],
  ['Operations', ['infra', 'road-blockage', 'alerts', 'field-officer']],
  ['Resources', ['reports', 'data-model', 'admin']],
];

export default function Sidebar({ role, districtId, open, onClose }) {
  return (
    <nav className={`sidebar scrollbar-thin ${open ? 'open' : ''}`} aria-label="Main"
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
      <div className="sidebar-brand">
        <Link to="/" className="sidebar-brand-link" title="Home"><Brand /></Link>
        <button className="sidebar-close-btn" onClick={onClose} aria-label="Close menu">×</button>
      </div>
      {GROUPS.map(([heading, ids]) => (
        <div className="nav-group" key={heading}>
          <h2>{heading}</h2>
          <ul className="nav-list">
            {ids.map((id) => {
              const item = getRoute(id);
              const Icon = ICONS[id];
              const allowed = canAccess(id, role);
              if (!allowed && item.hidden) return null;
              return (
                <li key={id}>
                  {allowed ? (
                    <NavLink to={pathFor(id, { districtId })} className="nav-item" onClick={onClose} end>
                      <Icon />{item.label}
                    </NavLink>
                  ) : (
                    <span className="nav-item disabled" title="Not available for your role" aria-disabled="true">
                      <IconLock />{item.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="sidebar-footer">
        <svg viewBox="0 0 240 88" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 13 }, (_, n) => (
            <path key={n} transform={`translate(0 ${n * 4})`}
              d={`M-10 ${49 - n} Q30 ${8 + n} 76 34 T158 ${24 - n} Q211 ${-10 + n} 251 15`} />
          ))}
        </svg>
        <span>Landslide early warning</span><span>v2.0</span>
      </div>
    </nav>
  );
}
