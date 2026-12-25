import {
  CanvasTexture, CircleGeometry, CylinderGeometry, Group, LinearMipmapLinearFilter, MathUtils,
  Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, SphereGeometry,
  SRGBColorSpace, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  attachment, printWidth, printHeight, printPhotoHeight, reportDistrict,
  drawFocus, drawReceipt, focusArea, receipt,
} from './reportScreens.js';

const { lerp, smoothstep } = MathUtils;

// A rounded screen with UVs covering the entire photo, including when the
// physical print changes aspect ratio to fit its slot in the report.
function roundedFace(w, h, r) {
  const path = new Shape();
  path.moveTo(r, 0);
  path.lineTo(w - r, 0);
  path.quadraticCurveTo(w, 0, w, r);
  path.lineTo(w, h - r);
  path.quadraticCurveTo(w, h, w - r, h);
  path.lineTo(r, h);
  path.quadraticCurveTo(0, h, 0, h - r);
  path.lineTo(0, r);
  path.quadraticCurveTo(0, 0, r, 0);
  const face = new ShapeGeometry(path, 6);
  const uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w, uv.getY(i) / h);
  return face.translate(-w / 2, -h / 2, 0);
}

// A small baked contact shadow follows the handset and then the print.
// Its opacity and size depend on how far the object sits above the display.
function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 220;
  const ctx = canvas.getContext('2d');
  ctx.filter = 'blur(13px)';
  ctx.fillStyle = '#02140e';
  ctx.beginPath();
  ctx.roundRect(32, 32, 256, 156, 12);
  ctx.fill();
  return new CanvasTexture(canvas);
}

// Update just the small overlay while its stroke changes. The photographic
// screens stay on the GPU and the overlays inherit their parent mesh poses.
function animatedDecal(parent, width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.renderOrder = 7;
  parent.add(mesh);
  let previous;
  function paint(value) {
    if (previous === value) return;
    previous = value;
    ctx.clearRect(0, 0, width, height);
    draw(ctx, value);
    map.needsUpdate = true;
  }
  return { mesh, paint };
}

export function makeReportScene(body, terrain, screens, { pearl, silver, rubber, lens }) {
  const [officer, camera, report, printMap] = screens.map(canvas => {
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;
    return map;
  });
  const screen = new PlaneGeometry(2.8, 1.708);
  function overlay(options, z, order) {
    const layer = new Mesh(screen, new MeshBasicMaterial({ ...options, transparent: true, depthWrite: false }));
    layer.position.z = z;
    layer.renderOrder = order;
    body.add(layer);
    return layer;
  }
  const field = overlay({ map: officer }, 0.027, 3);
  const form = overlay({ map: report }, 0.029, 4);
  const shadow = overlay({ map: shadowTexture() }, 0.032, 5);
  const flash = overlay({ color: 0xffffff, depthTest: false }, 0.05, 8);

  // The phone in the officer photo is centred at (755, 588) in the 1122px image.
  // Its shell rises out of that spot and settles flush with the original tablet.
  const phone = new Group();
  body.add(phone);
  function part(w, h, d, r, material, x, y, z) {
    const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 4, r), material);
    mesh.position.set(x, y, z);
    phone.add(mesh);
  }
  part(2.957, 1.857, 0.15, 0.074, silver, 0, 0, -0.096);
  part(2.929, 1.833, 0.135, 0.067, rubber, 0, 0, -0.07);
  part(0.308, 0.042, 0.063, 0.02, silver, -0.65, 0.925, -0.092);
  part(0.155, 0.042, 0.063, 0.02, silver, -0.953, 0.925, -0.092);
  part(0.218, 0.042, 0.063, 0.02, silver, 0.688, -0.925, -0.092);
  const glass = new Mesh(roundedFace(2.8, 1.708, 0.058), new MeshBasicMaterial({ map: camera }));
  phone.add(glass);
  const brackets = animatedDecal(phone, focusArea.width, focusArea.height, drawFocus);
  brackets.mesh.scale.set(focusArea.width / 500, focusArea.height / 500, 1);
  brackets.mesh.position.set(
    (focusArea.x + focusArea.width / 2 - 700) / 500,
    (427 - focusArea.y - focusArea.height / 2) / 500,
    0.002,
  );
  const lensDot = new Mesh(new SphereGeometry(0.018, 16, 10), lens);
  lensDot.position.set(-1.43, 0, -0.005);
  phone.add(lensDot);
  const ripple = new Mesh(new RingGeometry(0.128, 0.141, 64),
    new MeshBasicMaterial({ transparent: true, depthWrite: false }));
  ripple.renderOrder = 7;
  body.add(ripple);

  const x = (reportDistrict.u - 0.5) * 2.8, y = (0.5 - reportDistrict.v) * 1.708;
  const positions = terrain.geometry.attributes.position;
  let closest = Infinity, elevation = 0;
  for (let i = 0; i < positions.count; i++) {
    const d = (positions.getX(i) - x) ** 2 + (positions.getY(i) - y) ** 2;
    if (d < closest) {
      closest = d;
      elevation = positions.getZ(i);
    }
  }

  const marker = new Group();
  body.add(marker);
  const stem = new Mesh(new CylinderGeometry(0.008, 0.008, 0.36, 16), pearl);
  stem.position.y = 0.17;
  const ring = new Mesh(new SphereGeometry(0.068, 32, 16), pearl);
  const core = new Mesh(new CircleGeometry(0.048, 48), new MeshBasicMaterial({ color: 0x23c460 }));
  core.position.z = 0.069;
  const halo = new Mesh(new CircleGeometry(0.13, 48),
    new MeshBasicMaterial({ color: 0x23c460, transparent: true, opacity: 0.32, depthWrite: false }));
  marker.add(stem, ring, core, halo);
  // One object from shutter release through to the label above the map pin.
  const print = new Group();
  body.add(print);
  const { left, top, width, height } = attachment;
  const slot = new Vector3((left + width / 2 - 700) / 500, (427 - top - height / 2) / 500, 0.05);
  const paper = new Mesh(new RoundedBoxGeometry(1, 1, 0.06, 4, 0.03), pearl);
  paper.position.z = -0.032;
  const picture = new Mesh(roundedFace(1, 1, 0.042), new MeshBasicMaterial({ map: printMap }));
  // Sample the caption separately so no letters get cut by the expanding frame.
  const labelMap = printMap.clone();
  labelMap.repeat.y = 1 - printPhotoHeight / printHeight;
  const label = new Mesh(new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: labelMap, transparent: true, depthWrite: false }));
  label.renderOrder = 6;
  print.add(paper, picture, label);

  const check = animatedDecal(print, receipt.size, receipt.size, drawReceipt);
  function update({ opening, focus, lock, shutter, review, expose, send, unfold, travel, pin, confirmed }) {
    const lift = Math.sin(Math.PI * focus);
    field.visible = opening > 0 && focus < 1;
    // Sweep across the screen on the same axis as the road analysis.
    field.scale.x = opening;
    field.position.x = (opening - 1) * 1.4;
    officer.repeat.x = opening;
    field.material.color.setScalar(1 - 0.46 * lift);
    form.visible = review > 0 && unfold < 1;
    form.scale.x = 1 - unfold;
    form.position.x = unfold * 1.4;
    report.offset.x = unfold;
    report.repeat.x = 1 - unfold;
    flash.visible = expose > 0;
    flash.material.opacity = expose;

    shadow.visible = false;
    phone.visible = focus > 0 && review === 0;
    if (phone.visible) {
      brackets.paint(lock);
      const size = lerp(0.142, 1, focus);
      phone.scale.setScalar(size);
      phone.position.set(0.483 * (1 - focus), -0.282 * (1 - focus), 0.038 + 0.35 * lift);
      phone.rotation.set(0.12 * lift, 0.16 * lift, -0.09 * lift);
      shadow.visible = focus < 1;
      shadow.position.set(phone.position.x, phone.position.y - 0.05 * lift, 0.032);
      shadow.scale.setScalar(Math.min(1, size * 1.32));
      shadow.material.opacity = 0.65 * lift;
    }
    const touch = send || shutter;
    ripple.visible = touch > 0 && touch < 1;
    if (ripple.visible) {
      ripple.position.set(send ? 1.145 : 1.12, send ? -0.607 : 0, 0.052);
      ripple.material.color.setHex(send ? 0x23c460 : 0xffffff);
      ripple.material.opacity = Math.sin(Math.PI * touch);
      ripple.scale.setScalar((send ? 0.77 : 1.11) + 0.41 * touch);
    }

    marker.visible = pin > 0;
    print.visible = review > 0;
    if (!print.visible) return;
    marker.position.set(x, y, terrain.position.z + terrain.scale.z * elevation + 0.065);
    marker.quaternion.copy(body.quaternion).invert();
    marker.scale.setScalar(pin);
    halo.scale.setScalar(1 + Math.sin(pin * Math.PI) * 1.1);

    const drop = Math.sin(review * Math.PI);
    const arc = Math.sin(travel * Math.PI);
    print.position.set(0, 0.79, 0).applyQuaternion(marker.quaternion).add(marker.position);
    print.position.lerp(slot, 1 - travel);
    print.position.x *= review;
    print.position.y *= review;
    print.position.z += 0.22 * drop + 0.34 * arc;
    print.quaternion.identity().slerp(marker.quaternion, travel);
    print.rotateX(0.095 * drop - 0.08 * travel);
    print.rotateZ(-0.055 * drop + 0.12 * arc - 0.06 * travel);

    // Restore the full frame before exposing the printed caption. Derive the
    // paper height from the visible texture to keep the road in proportion.
    const frameWidth = lerp(2.8, width / 500, review);
    const frameHeight = lerp(1.708, height / 500, review);
    const cropped = frameWidth / frameHeight * printPhotoHeight / printWidth;
    const u = lerp(cropped, 1, smoothstep(travel, 0, 0.53));
    const w = lerp(frameWidth, 1.12, travel);
    const imageHeight = w * printPhotoHeight / (u * printWidth);
    const labelHeight = w * labelMap.repeat.y * printHeight / printWidth * smoothstep(travel, 0.32, 0.76);
    const h = imageHeight + labelHeight;
    const border = 0.047 * review + 0.03 * travel;
    picture.scale.set(w, imageHeight, 1);
    picture.position.y = labelHeight / 2;
    paper.scale.set(w + border, h + border, 1);
    printMap.repeat.set(u, printPhotoHeight / printHeight);
    printMap.offset.set((1 - u) / 2, labelMap.repeat.y);
    label.visible = travel > 0.76;
    if (label.visible) {
      label.scale.set(w, labelHeight, 1);
      label.position.y = -imageHeight / 2;
      label.material.opacity = smoothstep(travel, 0.76, 0.95);
    }
    check.mesh.visible = confirmed > 0;
    if (check.mesh.visible) {
      const unit = w / printWidth;
      check.mesh.scale.setScalar(receipt.size * unit);
      check.mesh.position.set(
        (receipt.x + receipt.size / 2 - printWidth / 2) * unit,
        h / 2 - (receipt.y + receipt.size / 2) * unit,
        0.003,
      );
      check.paint(confirmed);
    }
    if (unfold < 1) {
      shadow.visible = true;
      shadow.position.set(print.position.x, print.position.y - 0.018 - 0.06 * drop, 0.032);
      shadow.scale.set(w / 2.18, h / 1.18, 1);
      shadow.material.opacity = (0.15 + 0.32 * drop) * review * (1 - unfold);
    }
  }

  // The CSS circle continues from the actual screen position of the 3D pin.
  const center = new Vector3();
  const edge = new Vector3();
  function projectPin(camera) {
    if (!marker.visible) return null;
    core.getWorldPosition(center).project(camera);
    core.localToWorld(edge.set(core.geometry.parameters.radius, 0, 0)).project(camera);
    return { x: center.x, y: center.y, radius: edge.x - center.x };
  }
  return { update, projectPin };
}
