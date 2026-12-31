// Drawing and hit-testing of the marked areas. Shared by the 3D hill and the flat map.
export const SCAR = '#ff4d3d';
export const SCAR_OLD = '#ffd166';
export const LOST = '#ff9f43';

const trace = (ctx, rings, k) => {
  ctx.beginPath();
  for (const ring of rings) ring.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
  ctx.closePath();
};

let hatch = null;
function hatchTile() {
  if (hatch) return hatch;
  hatch = document.createElement('canvas');
  hatch.width = hatch.height = 14;
  const c = hatch.getContext('2d');
  c.strokeStyle = LOST; c.lineWidth = 2.6;
  for (const d of [-14, 0, 14]) { c.beginPath(); c.moveTo(d - 2, 16); c.lineTo(d + 16, -2); c.stroke(); }
  return hatch;
}

/** solid: plain colour, for the columns of light. follow: outline only, so the ground stays visible. */
export function drawMarks(ctx, k, { lost, scars, selectedId, solid = false, follow = false }) {
  ctx.lineJoin = 'round';
  if (lost) {
    const fill = ctx.createPattern(hatchTile(), 'repeat');
    for (const s of lost) { trace(ctx, s.rings, k); if (follow && s.rings === lost[0].rings) continue; ctx.globalAlpha = 0.9; ctx.fillStyle = solid ? LOST : fill; ctx.fill('evenodd'); ctx.globalAlpha = 1; ctx.strokeStyle = LOST; ctx.lineWidth = 0.55 * k; ctx.stroke(); }
  }
  for (const s of scars || []) {
    if (solid && !s.new && !s.measured) continue;          // the story counts new scars only
    const on = s.id === selectedId, colour = s.measured ? LOST : s.new ? SCAR : SCAR_OLD;
    trace(ctx, s.rings, k);
    ctx.globalAlpha = solid ? 0.95 : follow ? (on ? 0.12 : 0.06) : on ? 0.55 : 0.3; ctx.fillStyle = colour; ctx.fill('evenodd');
    ctx.globalAlpha = 1; ctx.strokeStyle = on ? '#ffffff' : colour; ctx.lineWidth = (follow && on ? 0.8 : on ? 1.5 : 0.9) * k; ctx.stroke();
  }
}

export function ringsPath(rings) {
  return rings.map((r) => `M${r.map((p) => p.join(' ')).join('L')}Z`).join('');
}

export function boundsOf(rings) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings.flat()) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function shapeAt(shapes, px, py) {
  return shapes.find(({ rings }) => {
    let inside = false;
    for (const r of rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > py) !== (r[j][1] > py) && px < ((r[j][0] - r[i][0]) * (py - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      }
    }
    return inside;
  }) || null;
}
