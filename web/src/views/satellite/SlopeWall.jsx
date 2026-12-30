import React, { useMemo, useState } from 'react';
import { BASE, date, ha, pct } from './format.js';
import { ringsPath } from './marks.js';

// Two windows can show the same ground: keep the clearer mark of any two within 300 m.
function toCheck(slopes) {
  const weight = (s) => s.check.area_ha * s.check.confidence;
  const near = (a, b) => Math.hypot((a.lat - b.lat) * 110.6, (a.lon - b.lon) * 111.3 * Math.cos((a.lat * Math.PI) / 180)) < 0.3;
  return slopes.filter((s) => s.check).sort((a, b) => weight(b) - weight(a))
    .reduce((kept, s) => (kept.some((k) => near(k.check, s.check)) ? kept : [...kept, s]), []);
}

// Every slope SANKET watches, as one small satellite photo each. New scars are outlined in red.
export default function SlopeWall({ index, openId, onOpen }) {
  const [onlyNew, setOnlyNew] = useState(false);
  const { districts, fresh, latest, first } = useMemo(() => {
    const by = new Map();
    for (const s of index.slopes) by.set(s.district, [...(by.get(s.district) || []), s]);
    const sum = (list) => list.reduce((t, s) => t + s.new_scar_area_ha + (s.check ? 100 : 0), 0);
    return {
      districts: [...by].sort((a, b) => sum(b[1]) - sum(a[1])),
      fresh: index.slopes.filter((s) => s.new_scar_count > 0),
      first: toCheck(index.slopes),
      latest: index.slopes.map((s) => s.after.date).sort().at(-1),
    };
  }, [index]);

  return (
    <>
      <header>
        <h2>{index.slopes.length} watched slopes, one year apart.</h2>
        <p>
          The same steep slopes SANKET watches for rain. We compared a photo from after the {latest.slice(0, 4) - 1} monsoon with one from after the {latest.slice(0, 4)} monsoon, the latest from {date(latest)}. The model marked something new on {fresh.length} of them.
        </p>
      </header>
      {first.length > 0 && (
        <div className="sat-first">
          <h3>Check these {first.length} first</h3>
          <p>New marks on ground steeper than {index.steep_deg}°. The others lie on gentler ground or are weak, and the ones we looked at were road work, fields and bare soil. None of these is a confirmed landslide yet.</p>
          <ul>
            {first.map((s) => (
              <li key={s.id}>
                <button onClick={() => onOpen(s.id)}>
                  <span className="sat-pair">
                    {['before', 'after'].map((k) => (
                      <span key={k}><img src={`${BASE}/slopes/${s.id}/close-${k}.webp`} alt="" width="360" height="360" loading="lazy" /><i>{date(s[k].date)}</i></span>
                    ))}
                  </span>
                  <b>{s.name}</b>
                  <span className="sat-numbers">{ha(s.check.area_ha)}, {s.check.slope_deg}° slope, model {pct(s.check.confidence)} sure</span>
                  {s.check.seen && <span>{s.check.seen}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="sat-filter" role="group" aria-label="Slopes shown">
        <button aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>All {index.slopes.length}</button>
        <button aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>With new marks {fresh.length}</button>
      </div>
      <div className="sat-wall">
        {districts.map(([name, slopes]) => {
          const shown = onlyNew ? slopes.filter((s) => s.new_scar_count > 0) : slopes;
          return shown.length > 0 && (
            <section key={name}>
              <h3>{name} <span>{slopes[0].state}</span></h3>
              <ul>
                {shown.map((s) => (
                  <li key={s.id}>
                    <button aria-pressed={s.id === openId} onClick={() => onOpen(s.id)}
                      aria-label={`${s.name}, ${s.new_scar_count ? `${ha(s.new_scar_area_ha)} of new marks` : 'nothing new'}. Open in 3D`}>
                      <img src={`${BASE}/slopes/${s.id}/small.webp`} alt="" width="192" height="192" loading="lazy" />
                      <svg viewBox={`0 0 ${s.size_px} ${s.size_px}`} aria-hidden="true"><path d={ringsPath(s.outlines)} /></svg>
                      {s.new_scar_count > 0 && <b data-first={Boolean(s.check)}>{ha(s.new_scar_area_ha)}</b>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
