import { MARK_PATH } from '../../components/brandMark.js';

// 1,000 × 610 Web Mercator grid. See public/home/motion-assets/terrain-source.txt.
// These heights are for the illustration only. Readings come from the district API.
export const width = 1000,
  height = 610;
const north = 102.47716582880702,
  south = 105.64374360658479;
export const districts = [
  ['ramban', 'Ramban', 33.2422, 75.2415],
  ['kullu', 'Kullu', 31.9579, 77.1095],
  ['chamoli', 'Chamoli', 30.5564, 79.567],
].map(([id, name, lat, lon]) => ({
  id,
  name,
  u: (lon - 73.9) / (81.2 - 73.9),
  v: (128 * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) - north) / (south - north),
}));

const ramp = [
  [0, 144, 186, 122],
  [320, 161, 193, 117],
  [610, 101, 161, 97],
  [1250, 57, 130, 83],
  [2200, 27, 100, 77],
  [3150, 63, 123, 101],
  [3850, 124, 151, 134],
  [4300, 165, 177, 158],
  [4950, 217, 224, 211],
  [5500, 249, 251, 245],
  [8192, 254, 255, 255],
];

function palette() {
  return Array.from({ length: 256 }, (_, i) => {
    const metres = i * 32;
    const hi = ramp.findIndex((a) => a[0] > metres);
    const a = ramp[hi - 1],
      b = ramp[hi],
      t = (metres - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map((c) => a[c] * (1 - t) + b[c] * t);
  });
}

// Bake hillshade once so that the ridges stay legible as the surface folds down.
export function shadeRelief(canvas, heights) {
  if (heights.length !== width * height) throw new Error('Incomplete terrain data');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d'),
    pixels = ctx.createImageData(width, height);
  const lut = palette();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = x + y * width;
      const dx = (heights[x ? i - 1 : i] - heights[x < width - 1 ? i + 1 : i]) * 0.065;
      const dy = (heights[y ? i - width : i] - heights[y < height - 1 ? i + width : i]) * 0.065;
      const sun = (0.75 - 0.58 * dx - 0.51 * dy) / Math.sqrt(1 + dx * dx + dy * dy);
      const rgb = lut[heights[i]];
      const intensity = 0.65 + 0.56 * sun;
      for (let c = 0; c < 3; c++) pixels.data[i * 4 + c] = rgb[c] * intensity;
      pixels.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  // Geographic graticule and a north pointer printed on the display texture.
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(16,65,42,.15)';
  ctx.beginPath();
  for (let lon = 74; lon < 82; lon++) {
    const x = ((lon - 73.9) / 7.3) * width;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let lat = 30; lat <= 34; lat++) {
    const y =
      ((128 * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) - north) /
        (south - north)) *
      height;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#113e30';
  ctx.save();
  ctx.translate(46, 522);
  ctx.scale(0.44, 0.44);
  ctx.fill(new Path2D(MARK_PATH), 'evenodd');
  ctx.restore();
}
