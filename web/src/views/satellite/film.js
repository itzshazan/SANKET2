// The scroll story of one landslide: what happens at which point of the scroll (0 = top, 1 = end).
// Everything here is plain numbers, so the 3D hill, the page and the text always agree.
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const part = (p, a, b) => clamp01((p - a) / (b - a));
export const ease = (p, a, b) => { const t = part(p, a, b); return t * t * (3 - 2 * t); };

export const FREE = 0.955;                    // from here the visitor holds the camera

export const CHAPTERS = [
  { id: 'above', label: 'Photo', from: 0, jump: 0 },
  { id: 'rise', label: 'Height', from: 0.1, jump: 0.225 },
  { id: 'scan', label: 'Scan', from: 0.25, jump: 0.385 },
  { id: 'gone', label: 'Loss', from: 0.51, jump: 0.635 },
  { id: 'follow', label: 'Path', from: 0.69, jump: 0.8 },
  { id: 'free', label: 'Explore', from: FREE, jump: 1 },
];
export const chapterAt = (p) => CHAPTERS.findLast((c) => p >= c.from).id;

// When each text is on screen: fades in from a to b, out from c to d.
export const TEXT = {
  above: [-1, -0.5, 0.06, 0.095],
  rise: [0.135, 0.17, 0.225, 0.25],
  scan: [0.265, 0.29, 0.475, 0.5],
  gone: [0.535, 0.565, 0.66, 0.685],
  follow: [0.715, 0.745, 0.865, 0.89],
};
export const textAt = (id, p) => { const [a, b, c, d] = TEXT[id]; return ease(p, a, b) * (1 - ease(p, c, d)); };

// The scan line starts left of the page, crosses the hill (0 to 1) and leaves on the right.
export const SCAN = [0.255, 0.505];
export function scanAt(p) {
  const s = part(p, ...SCAN);
  if (s < 0.22) return -1.5 * (1 - s / 0.22);
  if (s > 0.78) return 1 + 1.5 * ((s - 0.78) / 0.22);
  return (s - 0.22) / 0.56;
}

export function moment(p) {
  return {
    rise: ease(p, 0.085, 0.215),              // the flat photo becomes the hill
    scan: scanAt(p),
    flow: ease(p, 0.52, 0.615),               // the marked areas appear from the ridge down
    lift: ease(p, 0.555, 0.63) * (1 - ease(p, 0.665, 0.71)),
    dim: ease(p, 0.515, 0.57) * (1 - ease(p, 0.67, 0.73)),
    dive: ease(p, 0.675, 0.765) * (1 - ease(p, 0.872, FREE - 0.005)),
    along: part(p, 0.745, 0.872),             // position on the way down the largest area
  };
}

// Camera at each moment: [p, angle from straight above, turn, distance (1 = whole hill), hill to the right, hill up]
const WIDE = [
  [0, 0.02, 0, 1.14, 0.2, 0.035],
  [0.085, 0.02, 0, 1.14, 0.2, 0.035],
  [0.215, 1.06, 0.5, 1.08, 0.15, -0.005],
  [0.265, 1.04, 0.44, 1.08, 0.15, -0.005],
  [0.505, 0.96, 0.1, 1.08, 0.13, 0],
  [0.6, 1.04, -0.3, 1.1, 0.13, -0.05],
  [0.69, 1.0, -0.46, 1.08, 0.12, -0.04],
  [FREE - 0.005, 0.98, 0.46, 1.06, 0.05, 0.02],
];
const TALL = [
  [0, 0.02, 0, 0.9, 0, -0.15],
  [0.085, 0.02, 0, 0.9, 0, -0.15],
  [0.215, 1.0, 0.62, 0.97, 0, 0.14],
  [0.265, 0.98, 0.5, 0.97, 0, 0.14],
  [0.505, 0.9, 0.1, 0.92, 0, 0.12],
  [0.6, 0.94, -0.3, 0.92, 0, 0.09],
  [0.69, 0.88, -0.46, 0.92, 0, 0.09],
  [FREE - 0.005, 0.98, 0.46, 1, 0, 0.085],
];
export function cameraAt(p, tall) {
  const frames = tall ? TALL : WIDE;
  const i = Math.max(0, Math.min(frames.length - 2, frames.findLastIndex((f) => p >= f[0])));
  const [a, b] = [frames[i], frames[i + 1]], t = ease(p, a[0], b[0]);
  const [, polar, turn, zoom, right, up] = a.map((v, k) => v + (b[k] - v) * t);
  return { polar, turn, zoom, right, up };
}

export function dayAt(place, scan) {
  const a = Date.parse(place.before.date), b = Date.parse(place.after.date);
  return new Date(a + Math.round(((b - a) * clamp01(scan)) / 864e5) * 864e5);
}
export const daysBetween = (place) => Math.round((Date.parse(place.after.date) - Date.parse(place.before.date)) / 864e5);
