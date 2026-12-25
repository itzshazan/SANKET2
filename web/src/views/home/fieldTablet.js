import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeReportScene } from './reportScene.js';
import { width, height } from './terrain.js';

const displayWidth = 2.8,
  displayHeight = 1.708;
const rad = Math.PI / 180;

// A shared outer row on each edge makes the cut sides meet the terrain with no cracks.
function landform(data, compact) {
  const nx = compact ? 112 : 176,
    ny = compact ? 68 : 108;
  const xyz = [],
    tint = [],
    uv = [],
    faces = [];
  const stride = nx + 3;
  for (let y = -1; y <= ny + 1; y++) {
    for (let x = -1; x <= nx + 1; x++) {
      const u = Math.max(0, Math.min(x / nx, 1)),
        v = Math.max(0, Math.min(y / ny, 1));
      const col = Math.round(u * (width - 1)),
        row = Math.round(v * (height - 1));
      const edge = x < 0 || y < 0 || x > nx || y > ny;
      let total = 0;
      for (let dy = -6; dy <= 6; dy += 2) {
        for (let dx = -6; dx <= 6; dx += 2) {
          total +=
            data[
              Math.min(height - 1, Math.max(0, row + dy)) * width +
                Math.min(width - 1, Math.max(0, col + dx))
            ];
        }
      }
      const elevation = total / (49 * 230);
      const py = (0.5 - v) * displayHeight;
      const corner = Math.max(0, Math.abs(py) - displayHeight / 2 + 0.066);
      const inset = 0.066 - Math.sqrt(Math.max(0, 0.066 ** 2 - corner ** 2));
      xyz.push((u - 0.5) * (displayWidth - 2 * inset), py, edge ? 0 : 0.055 + elevation * 0.45);
      uv.push(u, 1 - v);
      if (edge) tint.push(0.19, 0.145, 0.11);
      else tint.push(1, 1, 1);
      if (x < nx + 1 && y < ny + 1) {
        const a = (y + 1) * stride + x + 1;
        faces.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(tint, 3));
  geometry.setIndex(faces);
  return geometry;
}

export function makeTablet({ canvas, map, heights, photo, analysis, compact }) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  // Matched by the CSS perspective and the pin projection in heroMotion.
  const camera = new PerspectiveCamera((2 * Math.atan(2.25 / 9)) / rad, 1, 0.1, 30);
  camera.position.z = 9;
  const body = new Group();
  scene.add(body);
  scene.add(new AmbientLight(0xf2fff9, 1.65));
  const light = new DirectionalLight(0xfffdf6, 2.05);
  light.position.set(-3, 4, 6);
  const rim = new DirectionalLight(0xe7f3ff, 1.25);
  rim.position.set(2, -3, -2);
  scene.add(light, rim);

  const pearl = new MeshStandardMaterial({ color: 0xf9faf7, metalness: 0.18, roughness: 0.3 });
  const silver = new MeshStandardMaterial({ color: 0xc3d2ce, metalness: 0.46, roughness: 0.25 });
  const rubber = new MeshStandardMaterial({ color: 0x18312c, roughness: 0.62 });
  const lens = new MeshStandardMaterial({ color: 0x193b47, roughness: 0.15, metalness: 0.55 });
  const glow = new MeshBasicMaterial({ color: 0x34ea87 });
  const add = (geometry, material, x, y, z, parent = body) => {
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (w, h, d, r, material, x, y, z, parent) =>
    add(new RoundedBoxGeometry(w, h, d, 3, r), material, x, y, z, parent);
  // The front face sits at z = 0. The housing, kickstand, power switch and gasket
  // extend behind it, so their silhouette changes throughout the turn.
  box(2.967, 1.925, 0.12, 0.06, silver, 0, 0, -0.136);
  box(3, 1.95, 0.134, 0.067, pearl, 0, 0, -0.076);
  box(2.835, 1.743, 0.036, 0.018, rubber, 0, 0, -0.009);
  box(0.048, 0.048, 0.015, 0.007, rubber, 0, 0.921, -0.003);
  box(0.028, 0.028, 0.018, 0.009, lens, 0, 0.921, 0);
  box(0.09, 0.015, 0.016, 0.007, glow, 1.16, 0.919, -0.002);
  box(0.21, 0.03, 0.056, 0.014, silver, 0.92, 0.976, -0.094);
  for (let i = -3; i <= 3; i++) box(0.034, 0.01, 0.021, 0.005, rubber, i * 0.053, -0.974, -0.1);
  const stand = new Group();
  stand.position.set(0, 0.76, -0.184);
  body.add(stand);
  box(2.12, 0.81, 0.061, 0.03, pearl, 0, -0.4, 0, stand);
  box(2.05, 0.05, 0.065, 0.02, rubber, 0, -0.79, 0, stand);

  const atlas = new CanvasTexture(map);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const terrain = add(
    landform(heights, compact),
    new MeshBasicMaterial({ map: atlas, vertexColors: true }),
    0,
    0,
    0.012,
  );
  const geoscreen = new PlaneGeometry(displayWidth, displayHeight);
  const photos = [photo, analysis].map((img, i) => {
    const tex = new Texture(img);
    tex.colorSpace = SRGBColorSpace;
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const plane = add(geoscreen, mat, 0, 0, 0.021 + i * 0.003);
    plane.renderOrder = i + 1;
    return plane;
  });
  let resolution = 0;
  let previous = null;
  let reporting;
  return {
    resize(size) {
      const pixels = Math.min(
        compact ? 940 : 1450,
        Math.ceil(size * Math.min(1.65, window.devicePixelRatio)),
      );
      if (resolution !== pixels) {
        resolution = pixels;
        renderer.setSize(pixels, pixels, false);
      }
    },
    setReportScreens(screens) {
      reporting = makeReportScene(body, terrain, screens, { pearl, silver, rubber, lens });
      previous = null;
    },
    render({ tilt, turn, relief, foot, road, wipe, report }) {
      // Pin movement alone doesn't require another GPU draw.
      const pose = [
        resolution,
        tilt,
        turn,
        relief,
        foot,
        road,
        wipe,
        report.progress,
        photo.naturalWidth,
        analysis.naturalWidth,
      ];
      if (previous && pose.every((value, i) => value === previous[i])) return;
      previous = pose;
      body.rotation.set(-tilt * rad, 0, turn * rad, 'XYZ');
      stand.rotation.x = foot * 1.37;
      terrain.scale.z = Math.max(0.001, relief);
      for (const [i, plane] of photos.entries()) {
        const texture = plane.material.map;
        if (!texture.version && texture.image.naturalWidth) texture.needsUpdate = true;
        plane.visible = texture.version > 0 && road > 0 && (!i || wipe > 0);
        plane.material.opacity = road;
        if (i) {
          plane.scale.x = wipe;
          plane.position.x = ((wipe - 1) * displayWidth) / 2;
          texture.repeat.x = wipe;
        }
      }
      reporting?.update(report);
      renderer.render(scene, camera);
    },
    projectPin() {
      return reporting?.projectPin(camera);
    },
    dispose() {
      const resources = new Set();
      body.traverse((node) => {
        if (!node.isMesh) return;
        resources.add(node.geometry);
        resources.add(node.material);
        if (node.material.map) resources.add(node.material.map);
      });
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
    },
  };
}
