import React, { useEffect, useRef } from 'react';
import { date, ha } from './format.js';
import { drawMarks } from './marks.js';

// The two images one over the other, for a straight look down and for devices without 3D.
export default function FlatMap({ place, shapes, marks, wipe, onWipe, onPick }) {
  const overlay = useRef(null);
  const from = useRef(null);
  useEffect(() => {
    const c = overlay.current, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    drawMarks(ctx, c.width / place.size_px, marks);
  }, [place, marks]);
  const at = (e) => { const b = e.currentTarget.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  return (
    <div className="sat-flat"
      onPointerDown={(e) => { from.current = [e.clientX, false]; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!from.current) return;
        if (Math.abs(e.clientX - from.current[0]) > 5) from.current[1] = true;
        if (from.current[1]) onWipe(Math.min(1, Math.max(0, at(e)[0])));
      }}
      onPointerUp={(e) => { const [x, y] = at(e); if (from.current && !from.current[1]) onPick(x * place.size_px, y * place.size_px, x <= wipe); from.current = null; }}
      onPointerCancel={() => { from.current = null; }}>
      <img src={`${place.dir}/before.webp`} alt={`Satellite image of ${place.name}, ${date(place.before.date)}`} draggable="false" />
      <div style={{ clipPath: `inset(0 ${(1 - wipe) * 100}% 0 0)` }}>
        <img src={`${place.dir}/after.webp`} alt={`Satellite image of ${place.name}, ${date(place.after.date)}`} draggable="false" />
        <canvas ref={overlay} width="1536" height="1536" />
      </div>
      <i style={{ left: `${wipe * 100}%` }} />
      {shapes.map((s) => s.centre[0] / place.size_px <= wipe && (
        <span className="sat-pin" key={s.key} style={{ left: `${(s.centre[0] / place.size_px) * 100}%`, top: `${(s.centre[1] / place.size_px) * 100}%` }}>{ha(s.area_ha)}</span>
      ))}
    </div>
  );
}
