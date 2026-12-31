import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { module1Api } from '../services/module1Api.js';

// Module 2: landslide scars in satellite images from before and after an event.
// The model marks possible scars; an officer confirms or rejects each one. Results are computed ahead
// of time (python -m module2.analyze), so the page only shows saved, real results.

const IMAGE_BASE = `${import.meta.env.BASE_URL || '/'}module2-scars/`;
const OUTCOME = {
  found: ['Slide found', 'var(--hazard-normal)'], partly: ['Partly found', 'var(--hazard-watch)'],
  missed: ['Slide missed', 'var(--hazard-danger)'],
  unclear: ['Unclear', 'var(--hazard-watch)'], nothing: ['Nothing marked', 'var(--text-dim)'],
};
const DECISION = { confirmed: 'Confirmed', rejected: 'Rejected' };
const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const pct = (v) => `${Math.round(v * 100)}%`;
const ha = (v) => `${v.toFixed(1)} ha`;

/** Share of marks with a similar score that were real landslides in the model's own test. */
function realShare(score, check) {
  const row = check.find((c) => score * 100 < Number(c.confidence.match(/to (\d+)%/)[1])) || check[check.length - 1];
  return row.really_landslides;
}

function ScarImage({ place, selected, onSelect }) {
  const [split, setSplit] = useState(35);
  useEffect(() => setSplit(35), [place.id]);
  const src = (when) => `${IMAGE_BASE}${place.id}_${when}.jpg`;
  return (
    <div className="card scar-image-card">
      <figure className="scar-image" style={{ '--split': `${split}%` }}>
        <img src={src('before')} alt={`${place.location} before the landslide, ${day(place.before.date)}`} />
        <div className="scar-after">
          <img src={src('after')} alt={`${place.location} after the landslide, ${day(place.after.date)}`} />
          <svg viewBox={`0 0 ${place.size_px} ${place.size_px}`} aria-hidden="true">
            {place.scars.map((s) => (
              <path key={s.id} d={s.path} fillRule="evenodd" className={`scar ${s.decision || 'waiting'} ${selected === s.id ? 'selected' : ''}`}
                onClick={() => onSelect(s.id)} />
            ))}
          </svg>
        </div>
        <span className="scar-date">Before · {day(place.before.date)}</span>
        <span className="scar-date after">After · {day(place.after.date)}</span>
      </figure>
      <input type="range" min="0" max="100" value={split} onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Slide between the before and after images" aria-valuetext={`${split}% before`} />
      <div className="scar-legend">
        <span><i className="waiting" />Waiting for a check</span><span><i className="confirmed" />Confirmed</span><span><i className="rejected" />Rejected</span>
        <span className="scar-scale">{((place.size_px * place.pixel_m) / 1000).toFixed(1)} km across</span>
      </div>
    </div>
  );
}

function ScarList({ place, check, selected, onSelect, onDecide, saving, error }) {
  const [text, color] = OUTCOME[place.outcome];
  const confirmed = place.scars.filter((s) => s.decision === 'confirmed');
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h2 className="card-title">{place.name}</h2>
        <div className="card-subtitle">{place.location} · {day(place.event_date)}</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 10 }}>
        <span className="scar-total">{ha(place.new_ha)}</span>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>marked as new scars</span>
        <b style={{ marginLeft: 'auto', color, fontSize: 13 }}>{text}</b>
      </div>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>{place.note}</p>
      {place.scars.length > 0 && (
        <ul className="scar-list">
          {place.scars.map((s, i) => (
            <li key={s.id} className={selected === s.id ? 'selected' : ''}>
              <button className="scar-name" aria-pressed={selected === s.id} onClick={() => onSelect(s.id)}>
                <b>Scar {i + 1} · {s.area_ha < 1 ? `${Math.round(s.area_ha * 10000).toLocaleString('en-IN')} m²` : ha(s.area_ha)}</b>
                <span>{pct(realShare(s.score, check))} of similar marks were real in testing</span>
                {s.decision && <span>{DECISION[s.decision]} by {s.decided_by}</span>}
              </button>
              <div className="scar-actions">
                {['confirmed', 'rejected'].map((d) => (
                  <button key={d} className="btn" aria-pressed={s.decision === d} disabled={saving === s.id}
                    onClick={() => onDecide(s, s.decision === d ? null : d)}>
                    {d === 'confirmed' ? 'Confirm' : 'Reject'}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <div role="alert" style={{ fontSize: 13, color: 'var(--hazard-danger)' }}>{error}</div>}
      {place.scars.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {confirmed.length
            ? `${confirmed.length} confirmed, ${ha(confirmed.reduce((t, s) => t + s.area_ha, 0))}. Shown in Live Monitor and Reports for hotspots within 10 km.`
            : 'Check the images, then confirm or reject each mark. Click your choice again to undo it.'}
        </div>
      )}
    </div>
  );
}

function About({ data }) {
  const { model: m, places } = data;
  const t = m.test_scars;
  const quiet = places.filter((p) => p.quiet_check);
  return (
    <div className="card">
      <h2 className="card-title" style={{ marginBottom: 12 }}>About this model</h2>
      <div className="grid stack-sm" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 22, fontSize: 13, lineHeight: 1.6 }}>
        <div>
          <p style={{ marginTop: 0 }}>
            A U-Net++ network trained on {m.training_data.train.toLocaleString('en-IN')} labelled Sentinel-2 images ({m.training_data.name}).
            On {m.training_data.test} test images it found {pct(t.found / t.real)} of the real scars, and {pct(t.reported_real / t.reported)} of
            its marks were real. Pixel F1 score: {m.test.f1.toFixed(2)}.
          </p>
          <p>SANKET keeps a mark only if the ground also lost its plants, which removes many river banks and bare fields.</p>
          {quiet.length > 0 && <p>
            False marks where no landslide is known: {quiet.map((p) => `${ha(p.quiet_check.new_ha)} at ${p.location.split(',')[0]} (${day(p.quiet_check.from)} to ${day(p.quiet_check.to)})`).join('; ')}.
          </p>}
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>It works after a landslide. It cannot warn before one.</li>
          <li>Clouds can delay a clear image by weeks.</li>
          <li>Scars smaller than {m.min_scar_m2.toLocaleString('en-IN')} m² are ignored.</li>
          <li>It was not tested on labelled images from North-East India. An officer must check every mark.</li>
          <li>Scars never change a hazard level or an alert.</li>
        </ul>
      </div>
      <div className="table-scroll"><table className="data-table" style={{ width: '100%', fontSize: 12.5, marginTop: 14 }}>
        <thead><tr><th>Past landslide checked</th><th>Images</th><th>Marked</th><th>Result</th></tr></thead>
        <tbody>
          {places.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td><td>{day(p.before.date)} and {day(p.after.date)}</td><td style={{ whiteSpace: 'nowrap' }}>{ha(p.new_ha)}</td>
              <td style={{ color: OUTCOME[p.outcome][1], fontWeight: 700, whiteSpace: 'nowrap' }}>{OUTCOME[p.outcome][0]}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <div style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 8 }}>
        Results were judged by eye on these images, not by a field survey. Contains modified Copernicus Sentinel data. Images: {data.images}.
      </div>
    </div>
  );
}

export default function SatelliteScars() {
  const [data, setData] = useState(undefined);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState(null);
  const [params, setParams] = useSearchParams();

  const load = () => { setData(undefined); module1Api.getScars().then(setData); };
  useEffect(load, []);

  if (data === undefined) return <div className="card">Loading satellite results…</div>;
  if (!data) return (
    <div className="card" role="alert">
      <h2 className="card-title">Satellite results could not be loaded</h2>
      <button className="btn primary" style={{ marginTop: 14 }} onClick={load}>Retry</button>
    </div>
  );

  const place = data.places.find((p) => p.id === params.get('place')) || data.places[0];

  function open(id) {
    setSelected(null);
    setError(null);
    setParams((prev) => { const next = new URLSearchParams(prev); next.set('place', id); return next; }, { replace: true });
  }

  async function decide(scar, decision) {
    setSaving(scar.id);
    setError(null);
    const saved = await module1Api.decideScar(scar.id, decision);
    setSaving(null);
    if (!saved) { setError('Your choice was not saved. Check the connection and try again.'); return; }
    setData((d) => ({ ...d, places: d.places.map((p) => ({ ...p,
      scars: p.scars.map((s) => (s.id === scar.id ? { ...s, decided_by: null, decided_at: null, ...saved, id: s.id } : s)) })) }));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="workspace-toolbar">
        After a landslide, the model compares satellite images and marks ground that was newly stripped bare.
        Check each mark before it joins the district’s records.
      </div>
      <div className="scar-places" role="group" aria-label="Past landslides">
        {data.places.map((p) => (
          <button key={p.id} aria-pressed={p.id === place.id} onClick={() => open(p.id)}>
            <img src={`${IMAGE_BASE}${p.id}_after.jpg`} alt="" loading="lazy" />
            <span><b>{p.location.split(',')[0]}</b>{p.event_date.slice(0, 4)}</span>
          </button>
        ))}
      </div>
      <div className="grid stack-sm" style={{ gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
        <ScarImage place={place} selected={selected} onSelect={setSelected} />
        <ScarList place={place} check={data.model.confidence_check} selected={selected} onSelect={setSelected}
          onDecide={decide} saving={saving} error={error} />
      </div>
      <About data={data} />
    </div>
  );
}
