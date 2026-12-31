// The hillside in 3D: real ground height (Copernicus GLO-30) with the real satellite images on top.
// A scan line moves across it. Behind the line is the later image, ahead of it the earlier one.
// film(p) plays the scroll story; from FREE on, the visitor turns the hill with OrbitControls.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, Group, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshBasicMaterial, PerspectiveCamera, Raycaster, Scene, ShaderMaterial, SRGBColorSpace, TextureLoader, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraAt, clamp01, ease, FREE, moment, SCAN } from './film.js';
import { boundsOf, shapeAt } from './marks.js';

const SPAN = 10;                 // scene units for the width of the window
const BASE = 0.55;               // thickness of the block under the lowest point

const vertexShader = `
varying vec2 vUv; varying vec3 vN; varying float vH;
void main() { vUv = uv; vN = normal; vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const fragmentShader = `
uniform sampler2D uBefore, uAfter, uMarks; uniform float uWipe, uRise, uEdge, uLift, uDim, uReveal; uniform vec3 uLine;
varying vec2 vUv; varying vec3 vN; varying float vH;
void main() {
  float ahead = uReveal - vUv.x;             // the satellite has not passed here yet: only a faint pane
  if (ahead < 0.0) { gl_FragColor = vec4(0.02, 0.18, 0.09, 1.0) * 0.07; return; }
  float d = vUv.x - uWipe;
  float later = 1.0 - smoothstep(-0.0012, 0.0012, d);
  vec3 col = mix(texture2D(uBefore, vUv).rgb, texture2D(uAfter, vUv).rgb, later);
  vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), normalize(vN), uRise));
  col *= 0.86 + 0.26 * clamp(dot(n, normalize(vec3(-0.5, 0.75, -0.45))), 0.0, 1.0);
  col = mix(col, vec3(0.32, 0.72, 0.46) * dot(col, vec3(0.3, 0.59, 0.11)) * 0.62, uDim);
  vec4 m = texture2D(uMarks, vUv);
  float shown = m.a * later * smoothstep(uEdge - 0.02, uEdge + 0.02, vH);
  col = mix(col, mix(pow(m.rgb / max(m.a, 0.001), vec3(2.2)), col * 0.22, uLift), shown);
  float moving = step(0.001, uWipe) * step(uWipe, 0.999);
  col += uLine * moving * (exp(-abs(d) * 900.0) * 1.0 + step(d, 0.0) * exp(d * 42.0) * 0.20);
  col += uLine * step(uReveal, 0.9999) * (exp(-ahead * 260.0) + 0.35 * exp(-ahead * 26.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// The marked areas alone, lifted off the ground like the mask they are.
const sheetShader = `
uniform sampler2D uMarks; uniform float uEdge, uLift, uAlpha;
varying vec2 vUv; varying vec3 vN; varying float vH;
void main() {
  vec4 m = texture2D(uMarks, vUv);
  float a = m.a * smoothstep(uEdge - 0.02, uEdge + 0.02, vH) * smoothstep(0.0, 0.12, uLift) * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(pow(m.rgb / max(m.a, 0.001), vec3(2.2)) * 1.12, a);
  #include <colorspace_fragment>
}`;
const LIFT = 1.5;
const LAYERS = 14;               // faint copies between the ground and the mask, which read as columns of light

const load = (url) => new Promise((resolve, reject) => new TextureLoader().load(url, resolve, undefined, reject));

async function loadHeight(url, { grid, min_m, max_m }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Height data: HTTP ${res.status}`);
  const raw = new Uint16Array(await res.arrayBuffer());
  if (raw.length !== grid * grid) throw new Error('Height data has the wrong size');
  return Float32Array.from(raw, (v) => min_m + (v / 65535) * (max_m - min_m));
}

export function createHill(canvas, { reducedMotion = false, craftUrl, onPick, onFrame }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: !reducedMotion, dampingFactor: 0.09, enablePan: false, enableZoom: false,
    minPolarAngle: 0.25, maxPolarAngle: 1.32, rotateSpeed: 0.55 });
  canvas.style.touchAction = 'pan-y';          // a vertical swipe still scrolls the page

  const marksCanvas = document.createElement('canvas');
  marksCanvas.width = marksCanvas.height = 2048;
  const marks = new CanvasTexture(marksCanvas);
  marks.premultiplyAlpha = true;               // clean edges; the shader turns it back into plain colour
  marks.anisotropy = 4;
  const uniforms = { uBefore: { value: null }, uAfter: { value: null }, uMarks: { value: marks }, uWipe: { value: 0 },
    uLine: { value: new Color('#58eda2') }, uRise: { value: 1 }, uEdge: { value: -99 }, uLift: { value: 0 }, uDim: { value: 0 }, uReveal: { value: 1 } };
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader });
  const [sheetMaterial, glowMaterial] = [1, 0.13].map((value) => new ShaderMaterial({ uniforms: { ...uniforms, uAlpha: { value } }, vertexShader, fragmentShader: sheetShader, transparent: true, depthWrite: false }));
  const pathMaterial = new MeshBasicMaterial({ color: '#ffffff' });
  const sideMaterial = new MeshBasicMaterial({ vertexColors: true });
  const block = new Group();
  scene.add(block);

  let place = null, height = null, scale = 1, middle = 0, raf = 0, dirty = true, disposed = false, fly = null, distance = 21.5;
  let width = 1, high = 1, at = null, wipe = 1, pending = null, enter = null, way = null, band = [0, 1];
  let sheets = [], trail = null;
  const filming = () => at !== null && at < FREE;
  let craft = null, pass = null;              // the satellite, and the start time of its first pass over the photo
  const craftReady = reducedMotion || !craftUrl ? null : import('./craft.js').then(({ loadCraft }) => loadCraft(craftUrl, renderer)).then((c) => {
    if (disposed) { c.dispose(); return; }
    craft = c;
    c.hide();
    scene.add(c.group, c.beam);
  }).catch((err) => console.warn('Satellite model:', err));
  const v = new Vector3();
  const invalidate = () => { dirty = true; if (!raf && !disposed) raf = requestAnimationFrame(tick); };

  function tick() {
    raf = 0;
    if (disposed) return;
    let more = false;
    if (filming()) more = playFilm(); else more = controls.update();
    if (fly) {
      const t = Math.min(1, (performance.now() - fly.start) / fly.ms), e = 1 - (1 - t) ** 3;
      controls.target.lerpVectors(fly.fromT, fly.toT, e);
      camera.position.lerpVectors(fly.fromP, fly.toP, e);
      camera.lookAt(controls.target);
      if (t >= 1) { fly = null; controls.enabled = true; controls.update(); }
      more = true;
    }
    if (dirty || more) {
      renderer.render(scene, camera);
      onFrame?.(at);
      dirty = false;
    }
    if (more) invalidate();
  }
  controls.addEventListener('change', invalidate);

  // pixel position in the image -> point on the hill
  function onHill(px, py, lift = 0) {
    const n = place.height.grid, u = px / place.size_px, w = py / place.size_px;
    const gx = Math.min(n - 1.001, Math.max(0, u * (n - 1))), gy = Math.min(n - 1.001, Math.max(0, w * (n - 1)));
    const c = Math.floor(gx), r = Math.floor(gy), fx = gx - c, fy = gy - r;
    const h = height[r * n + c] * (1 - fx) * (1 - fy) + height[r * n + c + 1] * fx * (1 - fy)
      + height[(r + 1) * n + c] * (1 - fx) * fy + height[(r + 1) * n + c + 1] * fx * fy;
    return new Vector3((u - 0.5) * SPAN, (h - middle) * scale * block.scale.y + lift, (w - 0.5) * SPAN);
  }

  function buildSurface() {
    const n = place.height.grid, pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), index = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        pos.set([(c / (n - 1) - 0.5) * SPAN, (height[i] - middle) * scale, (r / (n - 1) - 0.5) * SPAN], i * 3);
        uv.set([c / (n - 1), 1 - r / (n - 1)], i * 2);
        if (r < n - 1 && c < n - 1) index.push(i, i + n, i + 1, i + 1, i + n, i + n + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  // The four cut sides, darker towards the bottom, with a thin line every 100 m of height.
  function buildSides() {
    const n = place.height.grid, floor = (place.height.min_m - middle) * scale - BASE, pos = [], col = [];
    const top = new Color('#1d6b45'), low = new Color('#04251a'), line = new Color('#3f9a6b'), t = new Color();
    const edge = (r, c) => [(c / (n - 1) - 0.5) * SPAN, (height[r * n + c] - middle) * scale, (r / (n - 1) - 0.5) * SPAN];
    const step = 100 * scale;
    const shade = (y) => t.copy(low).lerp(top, Math.min(1, Math.max(0, (y - floor) / (BASE + (place.height.max_m - place.height.min_m) * scale))));
    const quad = (a, b, y0a, y1a, y0b, y1b, fixed) => {
      const p = [[a[0], y1a, a[2]], [a[0], y0a, a[2]], [b[0], y1b, b[2]], [b[0], y1b, b[2]], [a[0], y0a, a[2]], [b[0], y0b, b[2]]];
      for (const q of p) { pos.push(...q); const k = fixed || shade(q[1]); col.push(k.r, k.g, k.b); }
    };
    const run = (at, axis, out) => {          // height lines sit just outside the wall
      const lift = (p) => { const q = [...p]; q[axis] += out; return q; };
      for (let i = 0; i < n - 1; i++) {
        const a = at(i), b = at(i + 1), a2 = lift(a), b2 = lift(b);
        quad(a, b, floor, a[1], floor, b[1]);
        for (let y = floor + step; y < Math.min(a[1], b[1]) - 0.02; y += step) quad(a2, b2, y, y + 0.014, y, y + 0.014, line);
      }
    };
    const m = n - 1;
    run((i) => edge(m, i), 2, 0.012);
    run((i) => edge(0, m - i), 2, -0.012);
    run((i) => edge(m - i, m), 0, 0.012);
    run((i) => edge(i, 0), 0, -0.012);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    return g;
  }

  // The way down one marked area: its ground sorted from high to low, then the middle of each step.
  function buildWay(shape) {
    if (!shape || !place) return null;
    const b = boundsOf(shape.rings), step = Math.max(0.8, Math.sqrt(b.w * b.h) / 70), cells = [];
    for (let y = b.y + step / 2; y < b.y + b.h; y += step) {
      for (let x = b.x + step / 2; x < b.x + b.w; x += step) if (shapeAt([shape], x, y)) cells.push([x, y, onHill(x, y).y]);
    }
    if (cells.length < 8) return null;
    cells.sort((p, q) => q[2] - p[2]);
    const steps = Math.min(20, Math.max(3, Math.round(cells.length / 14)));
    let mid = Array.from({ length: steps }, (_, i) => {
      const some = cells.slice(Math.floor((i * cells.length) / steps), Math.floor(((i + 1) * cells.length) / steps));
      return some.reduce((s, c) => [s[0] + c[0] / some.length, s[1] + c[1] / some.length], [0, 0]);
    });
    mid = mid.map((c, i) => (i === 0 || i === steps - 1 ? c : [0, 1].map((k) => (mid[i - 1][k] + 2 * c[k] + mid[i + 1][k]) / 4)));
    const flat = new CatmullRomCurve3(mid.map(([x, y]) => new Vector3(x, y, 0)));
    const curve = new CatmullRomCurve3(flat.getSpacedPoints(48).map((q) => onHill(q.x, q.y, 0.035)));
    const top = curve.getPointAt(0), foot = curve.getPointAt(1);
    return { curve, top, foot, length: curve.getLength(), turn: Math.atan2(foot.x - top.x, foot.z - top.z) };
  }

  const shift = (right, up) => camera.setViewOffset(width, high, -right * width, up * high, width, high);
  const last = () => cameraAt(1, width <= 760);      // the view the story ends on
  const home = () => { const c = last(); shift(c.right, c.up); };
  const nearest = (a, b) => b + Math.atan2(Math.sin(a - b), Math.cos(a - b));     // same angle, closest to b

  function playFilm() {
    if (!place) return false;
    const m = moment(at), tall = width <= 760, c = cameraAt(at, tall);
    block.scale.y = Math.max(m.rise, 0.0005);
    uniforms.uRise.value = m.rise;
    uniforms.uWipe.value = clamp01(m.scan);
    uniforms.uLift.value = m.lift; uniforms.uDim.value = m.dim;
    uniforms.uEdge.value = band[1] + 0.05 - m.flow * (band[1] - band[0] + 0.15);
    sheets.forEach((s, i) => { s.visible = m.lift > 0.001; s.position.y = (m.lift * LIFT * (i + 1)) / LAYERS; });

    const target = new Vector3(0, distance * 0.034 * m.rise, 0);
    let { polar, turn } = c, dist = distance * c.zoom;
    if (way && m.dive > 0) {                  // from the whole hill down to the ground, along the area
      const look = new Vector3();
      for (const d of [-0.1, 0, 0.1]) look.addScaledVector(way.curve.getPointAt(clamp01(m.along + d)), 1 / 3);
      const side = Math.min(1.2, Math.max(-1.2, nearest(way.turn + 0.5, turn) - turn)) + 0.35 * (m.along - 0.5);
      target.lerp(look, m.dive);
      turn += side * m.dive;
      polar += (0.86 - polar) * m.dive;
      dist *= (Math.min(7.4, Math.max(5, way.length * 1.15)) * (tall ? 1.45 : 1) / dist) ** m.dive;
    }
    if (trail) { trail.visible = m.dive > 0.35; trail.geometry.setDrawRange(0, Math.floor(m.along * 200) * 36); }
    const passing = flyOver(m);
    shift(c.right, c.up);
    const spot = viewFrom(target, dist, turn, polar);
    if (enter) {                              // coming back from a view the visitor chose
      const t = Math.min(1, (performance.now() - enter.start) / 650), e = 1 - (1 - t) ** 3;
      spot.lerpVectors(enter.spot, spot, e); target.lerpVectors(enter.target, target, e);
      if (t >= 1) enter = null;
    }
    camera.position.copy(spot);
    camera.lookAt(target);
    controls.target.copy(target);
    camera.updateMatrixWorld();
    dirty = true;
    return Boolean(enter) || passing;
  }

  // On opening the satellite crosses the flat photo and draws it. Later it carries the scan line over the hill.
  function flyOver(m) {
    let line = 1;
    if (pass !== null) {
      const t = (performance.now() - pass) / 2700;
      if (t >= 1 || at > 0.08) pass = null;
      else line = -1.5 + 2.5 * (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
    }
    uniforms.uReveal.value = clamp01(line);
    if (!craft) return pass !== null;
    const half = SPAN / 2, y = 4.3;
    if (at < 0.2) {
      const away = ease(at, 0.015, 0.19);
      const slow = 0.13 * ease(line, 0.55, 1);                         // it stops just inside the photo's edge
      craft.fly((line - slow + away * 2 - 0.5) * SPAN, y + away * 3, -1.1, half, 0.01, pass === null ? 0 : clamp01(line * 8) * clamp01((1 - line) * 8));
    } else if (at > SCAN[0] && at < SCAN[1]) {
      const edge = clamp01(1 + 6 * Math.min(m.scan, 1 - m.scan));       // the light goes out beside the hill
      craft.fly((m.scan - 0.5) * SPAN, y, 0, half, (place.height.min_m - middle) * scale, edge);
    } else craft.hide();
    return pass !== null;
  }

  function setFree() {                        // whole hill, both images available, marks on the ground
    block.scale.y = 1;
    uniforms.uRise.value = 1; uniforms.uEdge.value = -99; uniforms.uLift.value = 0; uniforms.uDim.value = 0;
    uniforms.uWipe.value = wipe;
    for (const s of sheets) s.visible = false;
    if (trail) trail.visible = false;
    uniforms.uReveal.value = 1; pass = null;
    craft?.hide();
    home();
  }

  function setWay(shape) {
    if (trail) { block.remove(trail); trail.geometry.dispose(); trail = null; }
    const was = block.scale.y;
    block.scale.y = 1;
    way = buildWay(shape);
    block.scale.y = was;
    if (!way) return;
    trail = new Mesh(new TubeGeometry(way.curve, 200, 0.014, 6), pathMaterial);
    trail.visible = false;
    block.add(trail);
  }

  function moveCamera(toTarget, toPosition, ms = 900) {
    if (reducedMotion || !ms) {
      controls.target.copy(toTarget); camera.position.copy(toPosition); fly = null; controls.enabled = true;
      controls.update(); invalidate(); return;
    }
    controls.enabled = false;
    fly = { start: performance.now(), ms, fromT: controls.target.clone(), toT: toTarget.clone(), fromP: camera.position.clone(), toP: toPosition.clone() };
    invalidate();
  }

  const viewFrom = (target, dist, azimuth = 0.46, polar = 0.98) => new Vector3().setFromSphericalCoords(dist, polar, azimuth).add(target);
  function overview(ms) {
    const target = new Vector3(0, distance * 0.034, 0);
    const c = last();
    moveCamera(target, viewFrom(target, distance * c.zoom, c.turn, c.polar), ms);
  }

  const ray = new Raycaster(), pointer = new Vector2();
  let down = null;
  const onDown = (e) => { down = [e.clientX, e.clientY]; };
  const onUp = (e) => {
    if (filming() || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || !block.children[0]) return;
    const b = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(block.children[0])[0];
    if (hit) onPick?.(hit.uv.x * place.size_px, (1 - hit.uv.y) * place.size_px, hit.uv.x <= uniforms.uWipe.value);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  return {
    async show(next, base) {
      const patience = new Promise((done) => { setTimeout(done, 2500); });
      const [before, after, h] = await Promise.all([load(`${base}/before.webp`), load(`${base}/after.webp`), loadHeight(`${base}/height.bin`, next.height), Promise.race([craftReady, patience])]);
      if (disposed) { before.dispose(); after.dispose(); return; }
      for (const tex of [before, after]) {
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter;
      }
      uniforms.uBefore.value?.dispose(); uniforms.uAfter.value?.dispose();
      uniforms.uBefore.value = before; uniforms.uAfter.value = after;
      place = next; height = h; scale = SPAN / next.size_m; middle = (next.height.min_m + next.height.max_m) / 2;
      for (const child of [...block.children]) { child.geometry.dispose(); block.remove(child); }
      way = trail = null;
      const surface = buildSurface();
      sheets = Array.from({ length: LAYERS }, (_, i) => new Mesh(surface, i === LAYERS - 1 ? sheetMaterial : glowMaterial));
      sheets.forEach((s, i) => { s.renderOrder = i + 1; });
      block.add(new Mesh(surface, material), new Mesh(buildSides(), sideMaterial), ...sheets);
      if (filming()) { enter = null; if (at < 0.05 && !reducedMotion) pass = performance.now() + 250; invalidate(); } else { setFree(); overview(0); }
    },
    /** draw(ctx, k): paints the marked areas; k turns image pixels into canvas pixels. */
    setMarks(draw) {
      const ctx = marksCanvas.getContext('2d');
      ctx.clearRect(0, 0, 2048, 2048);
      if (place) draw(ctx, 2048 / place.size_px);
      marks.needsUpdate = true;
      invalidate();
    },
    /** The area the story follows, and all areas it lights up. */
    setStory(hero, shapes) {
      if (!place) return;
      const was = block.scale.y;
      block.scale.y = 1;
      const ys = shapes.flatMap((s) => s.rings[0].map(([x, y]) => onHill(x, y).y));
      block.scale.y = was;
      band = ys.length ? [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))] : [0, 1];
      setWay(hero);
      invalidate();
    },
    /** Position in the scroll story, 0 to 1. */
    film(p) {
      const was = filming(), first = at === null;
      at = p;
      if (filming()) {
        if (!was && !first && !reducedMotion) enter = { start: performance.now(), spot: camera.position.clone(), target: controls.target.clone() };
        fly = null; controls.enabled = false;
      } else if (was || first) {
        enter = null;
        setFree();
        controls.enabled = true;
        overview(0);
        pending?.(); pending = null;
      }
      invalidate();
    },
    /** The scan line drawn on to the edges of the page: x at the top and x at the bottom, in CSS pixels. */
    cut() {
      if (!place || at === null) return null;
      const u = moment(at).scan, x = (u - 0.5) * SPAN, n = place.height.grid;
      const back = (height[Math.round(clamp01(u) * (n - 1))] - middle) * scale;
      const a = new Vector3(x, back, -SPAN / 2).project(camera), b = new Vector3(x, (place.height.min_m - middle) * scale - BASE, SPAN / 2).project(camera);
      const xAt = (y) => (((a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) + 1) / 2) * width;
      return [xAt(1), xAt(-1)];
    },
    /** Where the story is on its way down: screen position and the share of the height already lost. */
    onWay() {
      if (!way || at === null) return null;
      const m = moment(at), q = way.curve.getPointAt(m.along);
      const fallen = clamp01((way.top.y - q.y) / Math.max(0.001, way.top.y - way.foot.y));
      q.project(camera);
      return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * high, fallen, near: m.dive };
    },
    setWipe(x) { wipe = x; if (!filming()) uniforms.uWipe.value = x; invalidate(); },
    focus(px, py, sizePx) {
      if (filming()) { pending = () => this.focus(px, py, sizePx); return; }
      const target = onHill(px, py);
      const dist = Math.min(distance * 0.8, Math.max(5.2, (sizePx / place.size_px) * SPAN * 3.4));
      const s = v.subVectors(camera.position, controls.target);
      moveCamera(target, viewFrom(target, dist, Math.atan2(s.x, s.z), 0.8));
    },
    overview() { if (filming()) pending = null; else overview(900); },
    zoom(factor) {
      if (filming()) return;
      const s = camera.position.clone().sub(controls.target);
      s.setLength(Math.min(distance * 1.25, Math.max(4, s.length() * factor)));
      moveCamera(controls.target, controls.target.clone().add(s), 260);
    },
    /** screen position of an image pixel, in CSS pixels */
    project(px, py) {
      if (!place) return null;
      const p = onHill(px, py, 0.05).project(camera);
      return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight };
    },
    resize(w, h) {
      renderer.setSize(w, h, false);
      width = w; high = h;
      camera.aspect = w / h;
      // leave room for the finding on the left and the scan line at the bottom
      if (!filming()) home();
      const old = distance;
      distance = Math.max(21.5, 25 / Math.max(camera.aspect, 0.5));
      camera.updateProjectionMatrix();
      if (place && !filming() && Math.abs(old - distance) > 0.5) overview(0);
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp);
      controls.dispose(); craft?.dispose();
      block.children.forEach((c) => c.geometry.dispose());
      uniforms.uBefore.value?.dispose(); uniforms.uAfter.value?.dispose();
      marks.dispose(); material.dispose(); sheetMaterial.dispose(); glowMaterial.dispose(); pathMaterial.dispose(); sideMaterial.dispose(); renderer.dispose();
    },
  };
}
