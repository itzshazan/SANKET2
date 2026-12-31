import React, { useEffect, useRef, useState } from 'react';
import { module1Api } from '../services/module1Api.js';
import { IconCamera } from '../components/icons.jsx';

// Module 3: how much of a road is blocked, from one photo.
// Main answer: a U-Net trained on drone photos marks the road and the blocked part of it.

const SEVERITY_COLOR = {
  Clear: 'var(--hazard-normal)', Minor: 'var(--hazard-watch)', Moderate: 'var(--hazard-warning)',
  Severe: 'var(--hazard-danger)', Critical: 'var(--hazard-danger)',
};
const SAMPLE_BASE = `${import.meta.env.BASE_URL || '/'}module3-samples/`;
const SAMPLES = ['drone_1', 'drone_2', 'drone_3', 'drone_4', 'drone_5', 'drone_6', 'us30', 'kentucky', 'clear_nh7'];
const OUTCOME = { pass: ['✓ correct', 'var(--hazard-normal)'], fail: ['✗ wrong', 'var(--hazard-danger)'], no_road: ['no road found', 'var(--text-dim)'], error: ['error', 'var(--hazard-danger)'] };

export default function RoadBlockage() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(undefined);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => { module1Api.getRoadBlockageModel().then(setInfo); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(f) {
    if (!f) return;
    if (!f.type.startsWith('image/')) { setResult({ error: 'Please choose an image file.' }); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
  }

  async function analyze(f = file) {
    if (!f) return;
    setBusy(true);
    setResult(await module1Api.analyzeRoadBlockage(f));
    setBusy(false);
  }

  async function trySample(name) {
    const blob = await (await fetch(`${SAMPLE_BASE}${name}.jpg`)).blob();
    const f = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
    choose(f);
    analyze(f);
  }

  const ok = result && !result.error && result.status === 'ok';
  const pct = ok ? result.blockage_percentage : null;
  const sevColor = ok ? SEVERITY_COLOR[result.severity] || 'var(--text-primary)' : undefined;
  const val = info?.validation;
  const vs = val?.summary;
  const gs = val?.ground;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="workspace-toolbar">
        Use a drone photo taken from above. The model was not trained on photos taken from the ground and misses blocked
        roads in them. A result of 0% does not prove a road is clear. Confirm on the ground before acting.
      </div>

      <div className="grid stack-sm" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
        {/* Photo */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="card-title">Road photo</div>
          <button className={`upload-zone ${drag ? 'dragging' : ''}`} aria-label="Choose road photo"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }}
          >
            {preview ? <img src={preview} alt="Selected road" style={{ maxWidth: '100%', maxHeight: 360, display: 'block' }} />
              : <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  <IconCamera width={28} height={28} /><div style={{ marginTop: 6 }}>Click or drop a photo of the road</div>
                </div>}
          </button>
          <input ref={inputRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => choose(e.target.files?.[0])} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={!file || busy} onClick={() => analyze()}>{busy ? 'Checking…' : 'Check blockage'}</button>
            <button className="btn" onClick={() => inputRef.current?.click()}>Choose photo</button>
          </div>
          <div>
            <div className="section-label" style={{ marginBottom: 6 }}>Or try a real photo</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SAMPLES.map((s) => (
                <button key={s} className="road-sample" title={val?.photos?.find((p) => p.file === `${s}.jpg`)?.label || s}
                  onClick={() => trySample(s)}>
                  <img src={`${SAMPLE_BASE}${s}.jpg`} alt={s.replaceAll('_', ' ')} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Result */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card-title">Result</div>
          {!result && !busy && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Choose a photo and press “Check blockage”.</div>}
          {busy && <div style={{ fontSize: 13 }}>Checking the visible road…</div>}
          {result?.error && <div style={{ fontSize: 13, color: 'var(--hazard-danger)' }}>{result.error}</div>}
          {result?.status === 'unavailable' && <div style={{ fontSize: 13, color: 'var(--hazard-danger)' }}>Model unavailable: {result.reason}</div>}
          {result?.status === 'no_road' && (
            <div style={{ fontSize: 13 }}>
              <b>No road found.</b> {result.reason}
            </div>
          )}
          {ok && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
                <span style={{ fontSize: 44, fontWeight: 700, fontFamily: 'var(--font-display)', color: sevColor }}>{Math.round(pct)}%</span>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>estimated share of the visible road blocked</span>
                <span style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 12, padding: '3px 10px', borderRadius: 20, color: sevColor, background: `color-mix(in srgb, ${sevColor} 12%, var(--surface))` }}>
                  {result.severity.toUpperCase()}
                </span>
              </div>
              <div style={{ height: 10, background: 'var(--surface-2)', borderRadius: 5, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: sevColor }} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{result.summary}</div>

              {result.overlay && (
                <figure style={{ margin: 0 }}>
                  <img src={result.overlay} alt="What the model saw" style={{ width: '100%', borderRadius: 6, display: 'block' }} />
                  <figcaption style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    What the model saw: <b style={{ color: '#1f9d55' }}>green</b> open road, <b style={{ color: '#d6382c' }}>red</b> blocked road.
                  </figcaption>
                </figure>
              )}

              <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                {result.inference_time_ms} ms · photo {result.image_size?.join(' × ')} px
              </div>
            </>
          )}
        </div>
      </div>

      {/* About + validation */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: 8 }}>About this model</div>
        {info === undefined ? <div style={{ fontSize: 12 }}>Loading…</div> : !info ? (
          <div style={{ fontSize: 12, color: 'var(--hazard-danger)' }}>Backend unreachable.</div>
        ) : (
          <div style={{ fontSize: 12.5, lineHeight: 1.6 }}>
            {!info.available && <div style={{ color: 'var(--hazard-danger)' }}>{info.error}</div>}

            {val && (
              <>
                <div style={{ fontWeight: 700 }}>
                  On {vs.blocked_total + vs.clear_total} drone photos it had not seen before, the model found {vs.blocked_detected} of {vs.blocked_total} blocked
                  roads and gave {vs.clear_total - vs.clear_correct} false alarms on {vs.clear_total} clear ones. The percentage was off by {vs.mean_error} points on average.
                </div>
                <div style={{ fontWeight: 700, marginTop: 6 }}>
                  On {gs.blocked_total + gs.clear_total} photos taken from the ground, it found {gs.blocked_detected} of {gs.blocked_total} blocked roads.
                </div>
                <div style={{ marginTop: 6 }}>
                  {info.model.name}, by {info.model.author}. {info.model.trained_on}.
                </div>
                <div className="table-scroll"><table className="data-table" style={{ width: '100%', fontSize: 11.5, marginTop: 6 }}>
                  <thead><tr><th>Photo</th><th>Actually</th><th>Model</th><th /><th>Credit</th></tr></thead>
                  <tbody>
                    {val.photos.map((p) => {
                      const [txt, col] = OUTCOME[p.outcome] || [p.outcome, undefined];
                      return (
                        <tr key={p.file}>
                          <td style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <img src={`${SAMPLE_BASE}${p.file}`} alt="" style={{ width: 48, height: 32, objectFit: 'cover', borderRadius: 3 }} />{p.label}
                          </td>
                          <td>{p.true_percentage == null ? p.expected : `${Math.round(p.true_percentage)}% blocked`}</td>
                          <td style={{ fontFamily: 'var(--font-mono)' }}>{p.blockage_percentage == null ? '—' : `${Math.round(p.blockage_percentage)}%`}</td>
                          <td style={{ color: col, fontWeight: 700, whiteSpace: 'nowrap' }}>{txt}</td>
                          <td style={{ fontSize: 10.5 }}>
                            <a href={p.source_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>{p.author || 'Wikimedia Commons'}</a>, {p.license}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table></div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 6 }}>
                  Drone photos: RescueNet test set (CC0), with the blocked share measured from its hand-drawn labels. Ground photos only have a blocked or clear label.
                </div>
              </>
            )}

          </div>
        )}
      </div>
    </div>
  );
}
