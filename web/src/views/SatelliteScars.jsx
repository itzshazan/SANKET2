import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { IconAlertTriangle, IconDownload, IconHistory, IconRefresh, IconSatellite } from '../components/icons.jsx';
import { canAccess } from '../routes.js';
import FlatMap from './satellite/FlatMap.jsx';
import Hill from './satellite/Hill.jsx';
import SlopeWall from './satellite/SlopeWall.jsx';
import { chapterAt, CHAPTERS, clamp01, daysBetween } from './satellite/film.js';
import { amount, BASE, calm, date, fields, ha, metres, pct, unit } from './satellite/format.js';
import { boundsOf, ringsPath, shapeAt } from './satellite/marks.js';
import { paintCamera, paintStory } from './satellite/paintStory.js';
import './satellite/satellite.css';

// Module 2: landslide scars in satellite images. All data is built by module2/build_places.py.
// The page opens as a scroll story on one real hill (timing in satellite/film.js) and then hands the
// same hill to the visitor. Until the trained model is added there are no scars, and the page says so.
// The images, the ground height and the areas where plants disappeared do not need the model.

const count = (n) => n.toLocaleString('en-IN');
const RESULT = { found: 'Found', partly: 'Partly found', missed: 'Missed', unsure: 'Not confirmed' };
const Area = ({ value }) => <>{amount(value)} <small>{unit(value)}</small></>;

function Silhouette({ rings }) {
  const b = boundsOf(rings), side = Math.max(b.w, b.h) * 1.12;
  return (
    <svg viewBox={`${b.x + b.w / 2 - side / 2} ${b.y + b.h / 2 - side / 2} ${side} ${side}`} aria-hidden="true">
      <path d={ringsPath(rings)} fillRule="evenodd" />
    </svg>
  );
}

/** Adds data-seen once the block has scrolled into view; the CSS does the rest. */
function Reveal({ as: Tag = 'section', children, ...rest }) {
  const el = useRef(null);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.current.dataset.seen = ''; watch.disconnect(); } }, { rootMargin: '0px 0px -14% 0px' });
    watch.observe(el.current);
    return () => watch.disconnect();
  }, []);
  return <Tag ref={el} {...rest}>{children}</Tag>;
}

const DateText = ({ place }) => (
  <>
    <strong data-day="">{date(place.before.date)}</strong>
    <span data-slid="false">{place.event ? 'Before the landslide.' : `Before the ${place.after.date.slice(0, 4)} monsoon.`}</span>
    <span data-slid="true" hidden>{place.event ? `${place.event}, ${date(place.event_date)}.` : `Since the ${place.after.date.slice(0, 4)} monsoon began.`}</span>
    <small>Two satellite photos, {daysBetween(place)} days apart. Satellite not to scale.</small>
  </>
);

export default function SatelliteScars({ role, goTo }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [placeId, setPlaceId] = useState(null);
  const [slopes, setSlopes] = useState(null);          // overview of all watched slopes, once they are scanned
  const [slope, setSlope] = useState(null);            // the one opened from the wall
  const [flat, setFlat] = useState(false);
  const [no3d, setNo3d] = useState(false);
  const [wipe, setWipe] = useState(1);
  const [showLost, setShowLost] = useState(null);      // null = decide from the data
  const [selectedId, setSelectedId] = useState(null);
  const still = no3d || calm();                        // no story: the page opens on the map itself
  const [chapter, setChapter] = useState(still ? 'free' : 'above');
  const hill = useRef(null);
  const sweep = useRef(0);
  const track = useRef(null);
  const stage = useRef(null);
  const story = useRef({ p: still ? 1 : 0 });          // gsap moves p towards the scroll position
  const at = useRef(still ? 1 : 0);
  const live = useRef({});

  const loadData = useCallback(() => {
    setError('');
    fetch(`${BASE}/places.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { setData({ ...d, places: d.places.map((p) => ({ ...p, dir: `${BASE}/${p.id}` })) }); setPlaceId((id) => id || d.places[0]?.id); })
      .catch(() => setError('The satellite images could not be loaded.'));
  }, []);
  useEffect(loadData, [loadData]);
  useEffect(() => {                                    // optional: the page works without it
    fetch(`${BASE}/slopes/index.json`).then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
      .then((d) => setSlopes(d?.slopes?.length ? d : null)).catch(() => {});
  }, []);

  const place = data?.places.find((p) => p.id === placeId) || (slope?.id === placeId ? slope : undefined);
  const hasModel = Boolean(place?.scars);
  const free = still || chapter === 'free';
  const lostOn = free ? showLost ?? !hasModel : !hasModel;

  // The list, the pins and the outlines use scars once the model has run, otherwise the measured plant loss.
  const items = useMemo(() => {
    if (!place) return [];
    const list = place.scars ? [...place.scars].sort((a, b) => b.new - a.new || b.area_ha - a.area_ha) : place.lost_plants.shapes;
    return list.filter((s) => s.rings.length).map((s, i) => ({ ...s, key: s.id || `lost-${i}`, id: s.id || `lost-${i}` }));
  }, [place]);
  // The one the camera follows: with the model the clearest new scar, otherwise the largest patch.
  const hero = useMemo(() => {
    if (!hasModel) return items[0];
    const weight = (s) => s.area_ha * s.confidence;
    return items.filter((s) => s.new).reduce((best, s) => (!best || weight(s) > weight(best) ? s : best), undefined);
  }, [items, hasModel]);
  const total = !place ? 0 : hasModel ? place.features.new_scar_area_ha : place.lost_plants.area_ha;
  const markedId = chapter === 'follow' && !still ? hero?.id : selectedId;
  const marks = useMemo(() => place && ({
    lost: lostOn ? place.lost_plants.shapes : null,
    scars: hasModel ? place.scars : items.filter((s) => s.id === markedId).map((s) => ({ ...s, measured: true })),
    selectedId: markedId,
    solid: !free && chapter !== 'follow',
    follow: !free && chapter === 'follow',
  }), [place, lostOn, hasModel, items, markedId, free, chapter === 'follow']);   // eslint-disable-line react-hooks/exhaustive-deps
  const pinned = useMemo(() => {
    const top = (hasModel ? items.filter((s) => s.new) : items).slice(0, 3), chosen = items.find((s) => s.id === selectedId);
    return hasModel || lostOn ? (chosen ? [chosen, ...top.filter((s) => s !== chosen)] : top) : [];
  }, [items, selectedId, hasModel, lostOn]);

  // ---- the scroll story
  live.current = { place, total, fall: hero?.fall_m || 0 };
  const paintFrame = useCallback(() => {
    if (stage.current) paintCamera(stage.current, at.current, { hill: hill.current, fall: live.current.fall });
  }, []);
  const apply = useCallback((p) => {
    at.current = p;
    hill.current?.film(p);
    if (stage.current && live.current.place) { paintStory(stage.current, p, live.current); if (!hill.current) paintFrame(); }
    setChapter(chapterAt(p));
  }, [paintFrame]);
  const ready = Boolean(place);
  useEffect(() => {
    if (!ready) return undefined;
    if (still) { apply(1); return undefined; }
    const box = track.current.closest('.content');
    const read = () => {
      const t = track.current.getBoundingClientRect(), way = t.height - stage.current.offsetHeight;
      const p = clamp01((box.getBoundingClientRect().top - t.top) / Math.max(1, way));
      gsap.to(story.current, { p, duration: 0.6, ease: 'power3.out', overwrite: true, onUpdate: () => apply(story.current.p) });
    };
    const watch = new ResizeObserver(read);
    watch.observe(box);
    box.addEventListener('scroll', read, { passive: true });
    apply(story.current.p);
    return () => { watch.disconnect(); box.removeEventListener('scroll', read); gsap.killTweensOf(story.current); };
  }, [ready, still, apply]);
  useEffect(() => { if (place) apply(at.current); }, [place, total, apply]);
  const jump = useCallback((to, behavior = 'smooth') => {
    const box = track.current?.closest('.content');
    if (!box) return;
    const way = track.current.offsetHeight - stage.current.offsetHeight;
    const top = box.scrollTop + track.current.getBoundingClientRect().top - box.getBoundingClientRect().top + way * to;
    box.scrollTo({ top, behavior: calm() ? 'instant' : behavior });
  }, []);

  // ---- the map in the visitor's hands
  const scan = useCallback(() => {
    cancelAnimationFrame(sweep.current);
    if (calm()) { setWipe(1); return; }
    const start = performance.now() + 350;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 3200));
      setWipe(t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
      if (t < 1) sweep.current = requestAnimationFrame(step);
    };
    setWipe(0);
    sweep.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(sweep.current), []);
  const setByHand = useCallback((x) => { cancelAnimationFrame(sweep.current); setWipe(x); }, []);
  const choose = useCallback((s) => {
    if (!s) { setSelectedId(null); hill.current?.overview(); return; }
    setSelectedId(s.id);
    setByHand(1);
    jump(1);
    const b = boundsOf(s.rings);
    hill.current?.focus(...s.centre, Math.max(b.w, b.h));
  }, [setByHand, jump]);
  const pick = useCallback((x, y, later) => { const s = later && shapeAt(items, x, y); if (s) choose(s); }, [items, choose]);
  const fail3d = useCallback(() => { setNo3d(true); setFlat(true); }, []);
  const open = (id, fromStart) => {
    setPlaceId(id); setSelectedId(null); setByHand(1);
    if (fromStart) { jump(0, 'instant'); if (!still) { gsap.killTweensOf(story.current); story.current.p = 0; apply(0); } } else if (free) scan();
  };

  const openSlope = (id) => {
    if (id === placeId) { jump(1); return; }
    fetch(`${BASE}/slopes/${id}/data.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        setSlope({ ...d, dir: `${BASE}/slopes/${id}` });
        setPlaceId(id); setSelectedId(null);
        jump(1); scan();
      })
      .catch(() => setError('This slope could not be loaded.'));
  };

  if (error) {
    return (
      <div className="card" role="alert" style={{ margin: 'var(--gutter)' }}>
        <h2 className="card-title"><IconAlertTriangle /> {error}</h2>
        <p style={{ margin: '10px 0 14px' }}>Check the connection and try again.</p>
        <button className="btn primary" onClick={() => { setPlaceId(null); loadData(); }}>Try again</button>
      </div>
    );
  }
  if (!place) return <div className="sat"><div className="sat-stage"><p className="sat-loading" role="status">Loading satellite images…</p></div></div>;

  const model = data.model;
  const fresh = hasModel ? place.scars.filter((s) => s.new) : [];
  const found = hasModel
    ? (fresh.length ? `of new scars in ${fresh.length} ${fresh.length === 1 ? 'place' : 'places'}` : 'of new scars. The model found no fresh slide here.')
    : 'of green ground turned bare';
  const name = <b className="sat-name">{place.name}</b>;
  const off = free ? undefined : '';                   // React 18: inert as a plain attribute
  const flatNow = flat && free;

  return (
    <div className="sat">
      <div className="sat-track" ref={track} data-still={still}>
        <section className="sat-stage" ref={stage} data-free={free} data-flat={flatNow} aria-label={`${place.name}, ${place.state}`} style={{ '--letters': place.name.length }}>
          <div className="sat-world" aria-hidden="true">{name}</div>
          <div className="sat-world sat-after" aria-hidden="true">{name}</div>
          <i className="sat-beam" aria-hidden="true" />

          {!no3d && <Hill place={place} hero={hero} items={items} shapes={pinned} marks={marks} wipe={wipe} free={free} hidden={flatNow} api={hill} at={at} onPick={pick} onFail={fail3d} onFrame={paintFrame} />}
          {flatNow && <FlatMap place={place} shapes={pinned} marks={marks} wipe={wipe} onWipe={setByHand} onPick={pick} />}

          {!still && (
            <div className="sat-story" key={place.id}>
              <div className="sat-say sat-open" data-say="above">
                <h2>{place.name}, from 786 km up.</h2>
                <p>Sentinel-2 took this photo on {date(place.before.date)}. Every pixel is 10 metres of ground. Scroll to see what happened to it.</p>
                <button onClick={() => jump(1, 'instant')}>Skip to the map</button>
              </div>
              <div className="sat-say" data-say="rise">
                <h2>A flat photo of a steep hill.</h2>
                <p>Radar heights turn it into the real slope, from {metres(place.height.min_m)} in the valley to {metres(place.height.max_m)} on the ridge. Nothing is exaggerated.</p>
              </div>
              <div className="sat-before"><div className="sat-say sat-day" data-say="scan"><DateText place={place} /></div></div>
              <div className="sat-after sat-ink"><div className="sat-say sat-day" data-say="scan" aria-hidden="true"><DateText place={place} /></div></div>
              <div className="sat-ink">
                <div className="sat-say sat-day" data-say="gone">
                  <strong><span data-count="">{amount(total)}</span> <small>{unit(total)}</small></strong>
                  <span>{found}.{total > 0 && ` ${fields(total)}.`}</span>
                  {!hasModel && <small>Measured from the two photos. Cut fields and building work are counted too.</small>}
                </div>
                {hero && (
                  <div className="sat-say" data-say="follow">
                    <h2>{hasModel ? 'Down the main slide.' : 'Down the largest one.'}</h2>
                    <p>{ha(hero.area_ha)}. From its top edge to its foot the ground drops {metres(hero.fall_m)}.{hasModel && ` The model is ${pct(hero.confidence)} sure it is a landslide.`}</p>
                  </div>
                )}
              </div>
              <span className="sat-pin sat-way" data-way="" aria-hidden="true" />
            </div>
          )}

          <div className="sat-top">
            <div role="group" aria-label="Landslide">
              {place === slope && <button aria-pressed="true">{slope.name}</button>}
              {data.places.map((p) => (
                <button key={p.id} aria-pressed={p.id === placeId} onClick={() => p.id !== placeId && open(p.id)}>
                  {p.name} <small>{p.event_date.slice(0, 4)}</small>
                </button>
              ))}
            </div>
            <div className="sat-ui" role="group" aria-label="View" inert={off}>
              <button aria-pressed={!flat} disabled={no3d} title={no3d ? '3D is not available on this device' : undefined} onClick={() => setFlat(false)}>3D hill</button>
              <button aria-pressed={flat} onClick={() => setFlat(true)}>Flat</button>
              <button aria-pressed={lostOn} onClick={() => setShowLost(!lostOn)}><i className="sat-key lost" /> Plants gone</button>
            </div>
          </div>

          <div className="sat-found sat-ui" inert={off}>
            <strong><Area value={total} /></strong>
            <span>{found}{total > 0 && `. ${fields(total)}`}</span>
            <small>{place.event && `${place.event}, ${date(place.event_date)}. `}{place.location}</small>
            {hasModel && <small className="sat-legend"><i className="sat-key new" /> New scar <i className="sat-key old" /> Already bare</small>}
          </div>
          {!flat && (
            <div className="sat-zoom sat-ui" role="group" aria-label="Camera" inert={off}>
              <button aria-label="Zoom in" onClick={() => hill.current?.zoom(0.78)}>+</button>
              <button aria-label="Zoom out" onClick={() => hill.current?.zoom(1.28)}>−</button>
              <button aria-label="Show the whole hill" onClick={() => choose(null)}><IconRefresh /></button>
            </div>
          )}
          <div className="sat-scan sat-ui" inert={off}>
            <span><small>Before</small>{date(place.before.date)}</span>
            <input type="range" min="0" max="1000" value={Math.round(wipe * 1000)} style={{ '--at': wipe }}
              aria-label="Scan line between the image from before and the image from after"
              aria-valuetext={`${pct(wipe)} of the hill shows the later image`}
              onChange={(e) => setByHand(e.target.value / 1000)} />
            <span><small>After</small>{date(place.after.date)}</span>
            <button onClick={scan}><IconSatellite /> Scan again</button>
          </div>

          {!still && (
            <nav className="sat-steps" aria-label="Story" inert={free ? '' : undefined}>
              {CHAPTERS.map((c) => (
                <button key={c.id} data-step="" aria-current={c.id === chapter ? 'step' : undefined} onClick={() => jump(c.jump)}>{c.label}</button>
              ))}
            </nav>
          )}
        </section>
      </div>

      <div className="sat-below">
        <Reveal className="sat-part" key={place.id}>
          <header>
            <h2>{hasModel ? 'Every scar, in its real outline.' : 'Every patch, in its real outline.'}</h2>
            <p>{hasModel ? 'Choose one and the camera flies to it.'
              : 'These lost their plants between the two photos. That can be a landslide, but also a cut field, a burnt slope or building work. Choose one and the camera flies to it.'}</p>
          </header>
          {items.length === 0 ? <p className="sat-none">The model found no scars in this image.</p> : (
            <ul className="sat-shapes">
              {items.slice(0, 9).map((s, i) => (
                <li key={s.key} style={{ '--i': i }}>
                  <button aria-pressed={s.id === selectedId} data-kind={!hasModel ? 'lost' : s.new ? 'new' : 'old'} onClick={() => choose(s.id === selectedId ? null : s)}>
                    <Silhouette rings={s.rings} />
                    <span className="sr-only">{hasModel ? 'Scar' : 'Area'} {i + 1}: </span>
                    <b><Area value={s.area_ha} /></b>
                    <span>{fields(s.area_ha)}</span>
                    <span>{metres(s.fall_m)} from top to foot{s.slope_deg != null && `, ${s.slope_deg}° slope`}</span>
                    {hasModel && <span>{pct(s.confidence)} sure. {s.new ? 'New' : 'Already bare'}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="sat-links">
            {items.length > 9 && <p className="sat-none">{hasModel ? 'Smaller scars' : 'Smaller areas'} on the hill, not shown here: {items.length - 9}.</p>}
            {canAccess('history', role) && <button className="btn" onClick={() => goTo('history')}><IconHistory /> Rainfall before past landslides</button>}
            {hasModel && place.scars.length > 0 && <a className="btn" href={`${place.dir}/scars.geojson`} download={`${place.id}-scars.geojson`}><IconDownload /> Scars for GIS (GeoJSON)</a>}
          </div>
        </Reveal>

        <Reveal className="sat-handoff">
          <div>
            <h2>Four numbers for each hillside.</h2>
            {hasModel && <p>Ready for other parts of SANKET to read. The rainfall risk model does not use them yet. The model often marks bare soil and rock as well, so look at the new scars first.</p>}
            {!model && <p>Scar detection is not added yet. The model that tells landslides apart from fields, roads and river beds is being trained on Landslide4Sense. These four values appear here when it is ready.</p>}
          </div>
          <dl>
            <div><dt>Scar present</dt><dd>{hasModel ? (place.features.scar_present ? 'Yes' : 'No') : 'Waiting'}</dd></div>
            <div><dt>Marked in total</dt><dd>{hasModel ? ha(place.features.scar_area_ha) : 'Waiting'}</dd></div>
            <div><dt>New since {date(place.before.date)}</dt><dd>{hasModel ? ha(place.features.new_scar_area_ha) : 'Waiting'}</dd></div>
            <div><dt>Highest confidence</dt><dd>{hasModel ? (place.features.scar_confidence == null ? 'None' : pct(place.features.scar_confidence)) : 'Waiting'}</dd></div>
          </dl>
        </Reveal>

        {slopes && (
          <Reveal className="sat-slopes">
            <SlopeWall index={slopes} openId={placeId} onOpen={openSlope} />
          </Reveal>
        )}

        {model && (
          <Reveal className="sat-score">
            <header>
              <h2>How often is it right?</h2>
              <p>Tested on {count(model.training_data.test)} satellite images that were kept out of the training. They come from the Landslide4Sense dataset, which covers slides in Japan, Nepal, Taiwan and Kodagu in Karnataka.</p>
            </header>
            <dl>
              <div><dt>of the real landslides were found, at least in part</dt><dd>{pct(model.test_scars.found / model.test_scars.real)}<small>{count(model.test_scars.found)} of {count(model.test_scars.real)}</small></dd></div>
              <div><dt>of its marks were real landslides</dt><dd>{pct(model.test_scars.reported_real / model.test_scars.reported)}<small>{count(model.test_scars.reported_real)} of {count(model.test_scars.reported)}</small></dd></div>
              <div><dt>F1 score, pixel by pixel. The starter model for this dataset gets {model.published_reference.starter_unet_f1.toFixed(2)}, the competition winner {model.published_reference.competition_winner_f1.toFixed(2)}.</dt><dd>{model.test.f1.toFixed(2)}</dd></div>
            </dl>
            <div className="sat-trust">
              <h3>The surer it is, the more often it is right</h3>
              <ul>
                {model.confidence_check.map((r) => (
                  <li key={r.confidence}><span>{r.confidence} sure</span><i style={{ '--share': r.really_landslides }} /><b>{pct(r.really_landslides)} real</b></li>
                ))}
              </ul>
            </div>
          </Reveal>
        )}

        {hasModel && data.checked?.length > 0 && (
          <Reveal className="sat-tried">
            <header>
              <h2>Where it worked, and where it did not.</h2>
              <p>The same model on {data.checked.length} recorded landslides in India, none of them used for training. We compared every result with the two photos by eye.</p>
            </header>
            <ul>
              {data.checked.map((c, i) => (
                <li key={c.id} data-result={c.result} style={{ '--i': i }}>
                  <b>{c.name}</b>
                  <span>{c.state}, {date(c.date)}</span>
                  <strong>{RESULT[c.result]}</strong>
                  <p>{c.note}</p>
                </li>
              ))}
            </ul>
          </Reveal>
        )}

        <Reveal className="sat-next">
          {data.places.filter((p) => p.id !== placeId).map((p) => (
            <button key={p.id} onClick={() => open(p.id, true)}>
              <img src={`${p.dir}/before.webp`} alt="" loading="lazy" />
              <img src={`${p.dir}/after.webp`} alt="" loading="lazy" />
              <span><b>{p.name}</b>{p.state}, {date(p.event_date)}</span>
            </button>
          ))}
        </Reveal>

        <p className="sat-source">
          Images: {data.sources.images}. Height: {data.sources.height}, shown at true scale.
          Each view covers {(place.size_m / 1000).toFixed(1)} × {(place.size_m / 1000).toFixed(1)} km.
          The satellite is our simplified model of Sentinel-2 and is not to scale.
          Check on the ground before acting.
        </p>
      </div>
    </div>
  );
}
