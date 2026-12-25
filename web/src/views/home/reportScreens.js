import { MARK_PATH } from '../../components/brandMark.js';
import { districts } from './terrain.js';

export const reportDistrict = districts.find(d => d.id === 'chamoli');
export const printWidth = 1400, printHeight = 1150, printPhotoHeight = 854;
export const attachment = { left: 65, top: 275, width: 658, height: 516 };

// Draw once at double resolution. The tablet and raised photo share these
// textures throughout the sequence without a per-frame upload.
export function makeReportScreens(officer, road) {
  function panel(width = 1400, height = 854) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  }
  const ink = '#052e16', green = '#23c460', muted = '#456350';
  function fill(ctx, x, y, w, h, radius, color) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function photo(ctx, source, x, y, width, height, radius = 0, top = 0.5) {
    const ratio = Math.max(width / source.naturalWidth, height / source.naturalHeight);
    const w = source.naturalWidth * ratio, h = source.naturalHeight * ratio;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.clip();
    ctx.drawImage(source, x + (width - w) / 2, y + (height - h) * top, w, h);
    ctx.restore();
  }
  function label(ctx, content, x, y, size, weight = 550, color = ink) {
    ctx.font = weight + ' ' + size + 'px "SN Outfit", Arial, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(content, x, y);
  }
  function stroke(ctx, path, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(new Path2D(path));
  }

  const field = panel();
  photo(field, officer, 0, 0, 1400, 854, 0, 0.185);

  const camera = panel();
  photo(camera, road, 0, 0, 1400, 854);
  const shade = camera.createLinearGradient(0, 0, 1400, 0);
  shade.addColorStop(0, '#071f2038');
  shade.addColorStop(0.4, '#00000000');
  shade.addColorStop(1, '#03191944');
  fill(camera, 0, 0, 1400, 854, 0, shade);
  camera.shadowBlur = 5;
  camera.shadowColor = '#0005';
  fill(camera, 45, 43, 82, 82, 41, '#091e1899');
  stroke(camera, 'M72 70L100 98 M72 98L100 70', 'white', 4);
  fill(camera, 656, 728, 88, 88, 44, '#04191499');
  label(camera, '1×', 678, 785, 38, 550, 'white');
  fill(camera, 1186, 353, 148, 148, 74, '#0004');
  camera.strokeStyle = 'white';
  camera.lineWidth = 7;
  camera.stroke();
  fill(camera, 1199, 366, 122, 122, 61, 'white');

  const report = panel();
  fill(report, 0, 0, 1400, 854, 0, '#f5fcf7');
  report.save();
  report.translate(66, 49);
  report.scale(0.47, 0.47);
  report.fillStyle = green;
  report.fill(new Path2D(MARK_PATH), 'evenodd');
  report.restore();
  label(report, 'GPS captured', 1122, 84, 33, 510, muted);
  stroke(report, 'M1067 72L1079 84L1101 60', '#098745', 5);
  label(report, 'New field report', 65, 212, 79, 690);
  const { left, top, width, height } = attachment;
  // The live attachment is the moving photo mesh, so its slot stays empty underneath.
  fill(report, left, top, width, height, 36, '#e0f2e9');
  function input(name, value, y) {
    label(report, name, 784, y, 34, 480, muted);
    fill(report, 780, y + 19, 555, 104, 24, '#d5e9dc');
    fill(report, 782, y + 21, 551, 100, 22, 'white');
    label(report, value, 814, y + 87, 43, 550);
    stroke(report, 'M1263 ' + (y + 63) + 'l14 14 14-14', '#087b27', 4);
  }
  input('Location', reportDistrict.name, 306);
  input('Incident type', 'Road blockage', 490);
  fill(report, 780, 670, 555, 121, 61, ink);
  label(report, 'Send report', 831, 746, 44, 600, 'white');
  fill(report, 1224, 682, 97, 97, 49, green);
  stroke(report, 'M1254 749L1291 712 M1258 712H1291V745', ink, 6);

  const print = panel(printWidth, printHeight);
  fill(print, 0, 0, printWidth, printHeight, 0, 'white');
  photo(print, road, 0, 0, printWidth, printPhotoHeight);
  label(print, 'Road blockage', 46, 993, 110, 670);
  label(print, reportDistrict.name, 48, 1110, 88, 500, muted);
  return [field, camera, report, print].map(ctx => ctx.canvas);
}

// Drawing in display pixels lets the phone mesh and canvas fallback target
// the same boulder. Keep the bracket length fixed while the frame contracts.
export const focusArea = { x: 544, y: 221, width: 640, height: 536 };
export function drawFocus(ctx, lock) {
  const { x, y } = focusArea;
  const halfWidth = 225 - 47 * lock;
  const halfHeight = 182 - 44 * lock;
  const settle = Math.sin(lock * Math.PI) * 9;
  ctx.save();
  ctx.translate(802 + 148 * lock - x, 464 + 71 * lock - y);
  ctx.beginPath();
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const right = (halfWidth - settle) * dx;
      const bottom = (halfHeight - settle) * dy;
      ctx.moveTo(right - 50 * dx, bottom);
      ctx.lineTo(right - 11 * dx, bottom);
      ctx.quadraticCurveTo(right, bottom, right, bottom - 11 * dy);
      ctx.lineTo(right, bottom - 50 * dy);
    }
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.shadowColor = '#001c10cc';
  ctx.shadowBlur = 7;
  ctx.strokeStyle = 'white';
  ctx.stroke();
  ctx.globalAlpha = Math.max(0, (lock - 0.68) / 0.32);
  ctx.strokeStyle = '#43ff8d';
  ctx.stroke();
  ctx.restore();
}

export const receipt = { x: 1120, y: 880, size: 244 };
export function drawReceipt(ctx, progress) {
  const r = receipt.size / 2;
  const grow = Math.min(1, progress * 2.4);
  const stroke = Math.max(0, (progress - 0.25) / 0.75);
  ctx.save();
  ctx.translate(r, r);
  const scale = 1 - (1 - grow) ** 3 + 0.06 * Math.sin(Math.PI * grow);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, r - 10, 0, 2 * Math.PI);
  ctx.fillStyle = '#d9f8e5';
  ctx.fill();
  if (stroke > 0) {
    ctx.beginPath();
    ctx.moveTo(-51, 0);
    ctx.lineTo(-15, 36);
    ctx.lineTo(56, -40);
    ctx.lineWidth = 25;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.setLineDash([156 * stroke, 160]);
    ctx.strokeStyle = '#098745';
    ctx.stroke();
  }
  ctx.restore();
}

// The CSS tablet can still display the report on the original district map
// if the browser has no WebGL context or loses it during the animation.
export function drawReportFallback(canvas, screens, index, map, { lock = 1, confirmed = 1 } = {}) {
  canvas.width = 1400;
  canvas.height = 854;
  const ctx = canvas.getContext('2d');
  if (index < 3) {
    ctx.drawImage(screens[index], 0, 0);
    if (index === 1) {
      ctx.translate(focusArea.x, focusArea.y);
      drawFocus(ctx, lock);
    }
    if (index === 2) {
      const { left, top, width, height } = attachment;
      const crop = width * printPhotoHeight / height;
      ctx.beginPath();
      ctx.roundRect(left, top, width, height, 36);
      ctx.clip();
      ctx.drawImage(screens[3], (printWidth - crop) / 2, 0, crop, printPhotoHeight, left, top, width, height);
    }
    return;
  }
  ctx.drawImage(map, 0, 0, canvas.width, canvas.height);
  const x = reportDistrict.u * canvas.width, y = reportDistrict.v * canvas.height;
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x, y - 82);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 24, 0, Math.PI * 2);
  ctx.fillStyle = '#23c460';
  ctx.fill();
  ctx.stroke();
  ctx.shadowColor = '#052e1655';
  ctx.shadowBlur = 30;
  ctx.translate(x - 224, y - 450);
  ctx.scale(448 / printWidth, 448 / printWidth);
  ctx.drawImage(screens[index], 0, 0);
  ctx.shadowBlur = 0;
  ctx.translate(receipt.x, receipt.y);
  drawReceipt(ctx, confirmed);
}
