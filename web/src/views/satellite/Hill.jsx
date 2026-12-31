import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BASE, calm, ha } from './format.js';
import { drawMarks } from './marks.js';

// The 3D canvas and the area labels that stick to the hill. `at` is a ref with the scroll position.
export default function Hill({ place, hero, items, shapes, marks, wipe, free, hidden, api, at, onPick, onFail, onFrame }) {
  const canvas = useRef(null);
  const pins = useRef([]);
  const live = useRef({});
  const [scene, setScene] = useState(null);
  const [shown, setShown] = useState(null);      // id of the place that is on the hill now
  live.current = { shapes, wipe, free, onPick, onFrame, place };

  const placePins = useCallback(() => {
    const { shapes: list, wipe: w, place: p, free: on3d } = live.current;
    const used = [];                          // a label that would cover an earlier one stays hidden
    for (let i = 0; i < list.length; i++) {
      const s = list[i], el = pins.current[i], q = api.current?.project(...s.centre);
      if (!el || !q) continue;
      const clear = !used.some((u) => Math.abs(u.x - q.x) < 112 && Math.abs(u.y - q.y) < 32);
      const on = on3d && clear && s.centre[0] / p.size_px <= w;
      if (on) used.push(q);
      el.style.transform = `translate(${q.x}px, ${q.y}px)`;
      el.dataset.on = String(on);
    }
    live.current.onFrame?.();
  }, [api]);

  useEffect(() => {                           // one scene for the life of the page
    let alive = true, watch;
    import('./hillScene.js')
      .then(({ createHill }) => {
        if (!alive) return;                   // a second renderer on the same canvas would turn its background black
        const hill = createHill(canvas.current, {
          reducedMotion: calm(), craftUrl: `${BASE}/satellite.glb`, onFrame: placePins,
          onPick: (x, y, later) => live.current.onPick(x, y, later),
        });
        api.current = hill;
        hill.film(at.current);
        setScene(hill);
        watch = new ResizeObserver(([e]) => hill.resize(Math.max(1, e.contentRect.width), Math.max(1, e.contentRect.height)));
        watch.observe(canvas.current.parentElement);
      })
      .catch((err) => { console.warn('3D hill:', err); if (alive) onFail(); });
    return () => { alive = false; watch?.disconnect(); api.current?.dispose(); api.current = null; setScene(null); setShown(null); };
  }, [api, at, onFail, placePins]);

  useEffect(() => {
    if (!scene) return undefined;
    let alive = true;
    setShown(null);
    scene.show(place, place.dir)
      .then(() => { if (alive) setShown(place.id); })
      .catch((err) => { console.warn('3D hill:', err); if (alive) onFail(); });
    return () => { alive = false; };
  }, [scene, place, onFail]);
  const ready = shown === place.id;
  useEffect(() => { if (ready) scene?.setStory(hero, items.some((s) => s.new) ? items.filter((s) => s.new) : items); }, [ready, scene, hero, items]);
  useEffect(() => { if (ready) scene?.setMarks((ctx, k) => drawMarks(ctx, k, marks)); }, [ready, scene, marks]);
  useEffect(() => { scene?.setWipe(wipe); placePins(); }, [scene, wipe, ready, shapes, free, placePins]);

  return (
    <div className="sat-hill" data-loading={!ready} data-free={free} style={hidden ? { visibility: 'hidden' } : undefined}>
      <canvas ref={canvas} role="img" aria-label={`3D view of the hills at ${place.name}.${free ? ' Drag to turn it.' : ''}`} />
      {ready && shapes.map((s, i) => (
        <span className="sat-pin" key={s.key} ref={(el) => { pins.current[i] = el; }} data-on="false">{ha(s.area_ha)}</span>
      ))}
      {!ready && <p className="sat-loading" role="status">Loading the hill…</p>}
    </div>
  );
}
