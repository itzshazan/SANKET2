// The satellite over the hill and the fan of light under its camera. The model is a simplified Sentinel-2,
// built by module2/satellite_model.py with sculta. Its size and height above the ground are not to scale.
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Group, Mesh, PMREMGenerator, ShaderMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const SIZE = 0.52;                            // scene units for one metre of satellite
const LENS = [0.65 * SIZE, -1.5 * SIZE];      // where the camera sits, ahead of and below the middle

export async function loadCraft(url, renderer) {
  const { scene: model } = await new GLTFLoader().loadAsync(url);
  const pmrem = new PMREMGenerator(renderer), room = new RoomEnvironment();
  const light = pmrem.fromScene(room, 0.03);
  room.dispose(); pmrem.dispose();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.material.envMap = light.texture;
    o.material.envMapIntensity = 0.8;
    if (o.material.name === 'foil') {
      o.material.flatShading = true;          // every crease catches the light
      o.material.color.set('#d58a2c');
    }
    if (o.material.name === 'cell') o.material.color.set('#16356f');
  });
  model.scale.setScalar(SIZE);
  const wing = model.getObjectByName('wing');
  if (wing) wing.rotation.z = -0.6;           // cells towards the sun and the camera
  const sun = new DirectionalLight('#fff4dd', 1.5);
  sun.position.set(5, 5.5, 7);
  const group = new Group();
  group.add(model, sun, sun.target);

  const fan = new BufferGeometry(), points = new BufferAttribute(new Float32Array(9), 3);
  fan.setAttribute('position', points);
  fan.setAttribute('aFar', new BufferAttribute(new Float32Array([0, 1, 1]), 1));
  const fanMaterial = new ShaderMaterial({
    uniforms: { uColor: { value: new Color('#58eda2') }, uPower: { value: 1 } },
    vertexShader: 'attribute float aFar; varying float vFar; void main() { vFar = aFar; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; varying float vFar; void main() { gl_FragColor = vec4(uColor, uPower * mix(0.62, 0.16, sqrt(vFar)));\n#include <colorspace_fragment>\n}',
    transparent: true, depthWrite: false, side: DoubleSide,
  });
  const beam = new Mesh(fan, fanMaterial);
  beam.frustumCulled = false;
  beam.renderOrder = 40;

  return {
    group, beam,
    hide() { group.visible = beam.visible = false; },
    /** x of the scan line, height, sideways position, half width and level of the ground, strength of the light */
    fly(x, y, z, half, ground, power) {
      group.visible = true;
      group.position.set(x - LENS[0], y, z);
      group.rotation.set(0.03 * Math.sin(x * 0.7), 0, 0.045 * Math.cos(x * 0.45));
      beam.visible = power > 0.01;
      fanMaterial.uniforms.uPower.value = power;
      points.array.set([x, y + LENS[1], z, x, ground, -half, x, ground, half]);
      points.needsUpdate = true;
    },
    dispose() {
      model.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      light.dispose(); fan.dispose(); fanMaterial.dispose();
    },
  };
}
