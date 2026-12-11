import * as THREE from '../../vendor/three.module.js';
import {
  MODEL_PALETTE as P,
  chamferBoxGeometry,
  createModelMaterial,
  createModelMesh,
  disposeObject,
  modelPart
} from '../engine/assets.js';
import { createNetworkOverlay } from '../engine/NetworkOverlay.js';
import { createInstrumentation } from '../engine/instrumentation.js';

const TAU = Math.PI * 2;
const ACOUSTIC_INTERVALS = [14, 12, 10, 8, 6];
const VESSEL_PATH_RADIUS_X = 13.8;
const VESSEL_PATH_RADIUS_Z = 12.6;
const VESSEL_PATH_PERIOD = 56;
const SHORE_OFFSET_Z = -2.8;

const box = (size, position, color, rotation = [0, 0, 0]) => modelPart(
  new THREE.BoxGeometry(...size), color, position, rotation
);
const cylinder = (radiusTop, radiusBottom, height, position, color, rotation = [0, 0, 0], segments = 10) => modelPart(
  new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), color, position, rotation
);
const torus = (radius, tube, position, color, rotation = [0, 0, 0], segments = 28) => modelPart(
  new THREE.TorusGeometry(radius, tube, 5, segments), color, position, rotation
);
const sphere = (radius, position, color, scale = [1, 1, 1]) => modelPart(
  new THREE.SphereGeometry(radius, 10, 7), color, position, [0, 0, 0], scale
);
const cbox = (size, position, color, rotation = [0, 0, 0], bevel = 0.03) => modelPart(
  chamferBoxGeometry(size[0], size[1], size[2], bevel), color, position, rotation
);

function addStatusLight(group, position, renderStatusLight, scale = 1) {
  const light = renderStatusLight
    ? new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 6),
      new THREE.MeshBasicMaterial({ color: P.brass, toneMapped: false })
    )
    : new THREE.Object3D();
  light.name = 'status-light';
  light.position.fromArray(position);
  light.scale.setScalar(scale);
  light.userData.statusLight = true;
  group.add(light);
  return light;
}

function addPickProxy(group, assetId, size, position = [0, 0, 0]) {
  const proxy = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  proxy.name = 'pick-proxy';
  proxy.position.fromArray(position);
  proxy.userData.assetId = assetId;
  proxy.userData.kind = 'pick-proxy';
  group.add(proxy);
  return proxy;
}

function createHullGeometry() {
  const top = [
    [-0.72, 0.42, -1.25],
    [0.72, 0.42, -1.25],
    [0.82, 0.42, 0.65],
    [0, 0.42, 1.55],
    [-0.82, 0.42, 0.65]
  ];
  const bottom = top.map(([x, , z]) => [x * 0.55, -0.18, z * 0.84]);
  const positions = [...top, ...bottom, [0, 0.42, 0], [0, -0.18, 0]];
  const indices = [];

  for (let index = 0; index < 5; index += 1) {
    const next = (index + 1) % 5;
    indices.push(5, next, index);
    indices.push(11, 6 + index, 6 + next);
    indices.push(index, 6 + next, 6 + index);
    indices.push(index, next, 6 + next);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createBuoy({ renderStatusLight = true } = {}) {
  const group = new THREE.Group();
  group.name = 'buoy';
  group.userData.kind = 'buoy';

  const floatingBody = new THREE.Group();
  floatingBody.name = 'floating-body';
  floatingBody.add(createModelMesh([
    cylinder(0.34, 0.46, 0.42, [0, 0.2, 0], P.brass, [0, 0, 0], 12),
    cylinder(0.24, 0.34, 0.24, [0, 0.5, 0], P.body, [0, 0, 0], 12),
    torus(0.43, 0.045, [0, 0.31, 0], P.metalDark, [Math.PI / 2, 0, 0], 24),
    torus(0.1, 0.02, [0, -0.06, 0], P.metalDark, [Math.PI / 2, 0, 0], 16),
    cylinder(0.16, 0.16, 0.22, [0, -0.18, 0], P.metalDark, [0, 0, 0], 10),
    box([0.02, 0.22, 0.2], [-0.16, -0.18, 0], P.metalDark),
    box([0.02, 0.22, 0.2], [0.16, -0.18, 0], P.metalDark),
    box([0.52, 0.035, 0.34], [0, 0.65, -0.02], P.panel, [-0.18, 0, 0]),
    box([0.4, 0.012, 0.25], [0, 0.674, -0.02], P.glass, [-0.18, 0, 0]),
    box([0.54, 0.012, 0.012], [0, 0.671, 0.15], P.brass, [-0.18, 0, 0]),
    box([0.54, 0.012, 0.012], [0, 0.671, -0.19], P.brass, [-0.18, 0, 0]),
    box([0.012, 0.012, 0.34], [-0.26, 0.671, -0.02], P.brass, [-0.18, 0, 0]),
    box([0.012, 0.012, 0.34], [0.26, 0.671, -0.02], P.brass, [-0.18, 0, 0]),
    box([0.05, 0.05, 0.36], [0, 0.03, 0.32], P.metalDark),
    cylinder(0.06, 0.08, 0.16, [0, 0.08, 0], P.metalDark, [0, 0, 0], 8)
  ], 'body'));
  group.add(floatingBody);

  const mast = createModelMesh([
    cylinder(0.028, 0.038, 0.72, [0, 0.36, 0], P.metal, [0, 0, 0], 8),
    box([0.42, 0.028, 0.035], [0, 0.58, 0], P.metalDark),
    box([0.16, 0.05, 0.12], [0.16, 0.61, 0], P.ivory),
    cylinder(0.018, 0.018, 0.24, [-0.16, 0.69, 0], P.brass, [0, 0, 0], 6)
  ], 'mast');
  mast.position.y = 0.62;
  group.add(mast);

  group.add(createModelMesh([
    box([0.02, 0.22, 0.22], [0.12, 0.82, 0], P.metal),
    box([0.22, 0.22, 0.02], [0.12, 0.82, 0], P.metal),
    box([0.16, 0.016, 0.016], [0.12, 0.95, 0], P.metalDark),
    cylinder(0.055, 0.075, 0.1, [-0.16, 0.9, 0], P.metalDark, [0, 0, 0], 10),
    sphere(0.06, [-0.16, 0.97, 0], P.glass),
    box([0.05, 0.03, 0.05], [0.12, 0.86, 0], P.emissiveAmber),
    cylinder(0.012, 0.012, 0.2, [0.2, 0.8, 0], P.metal, [0, 0, 0], 5)
  ], 'beacon'));

  const sensorRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.31, 0.028, 5, 28),
    createModelMaterial({ vertexColors: false, color: P.brass, roughness: 0.4, metalness: 0.55 })
  );
  sensorRing.name = 'sensor-ring';
  sensorRing.position.set(0, 0.96, 0);
  sensorRing.rotation.x = Math.PI / 2;
  group.add(sensorRing);

  addStatusLight(group, [0, 1.38, 0], renderStatusLight, 0.9);
  group.userData.sensorRing = sensorRing;
  return group;
}

export function createVessel({ renderStatusLight = true } = {}) {
  const group = new THREE.Group();
  group.name = 'vessel';
  group.userData.kind = 'vessel';

  const hull = createModelMesh([
    modelPart(createHullGeometry(), P.body),
    box([1.18, 0.045, 1.72], [0, 0.44, -0.12], P.metalDark),
    box([0.06, 0.16, 1.6], [-0.74, 0.5, -0.1], P.brass),
    box([0.06, 0.16, 1.6], [0.74, 0.5, -0.1], P.brass)
  ], 'hull');
  group.add(hull);

  const cabin = createModelMesh([
    cbox([0.94, 0.48, 1.0], [0, 0.72, -0.32], P.ivory, [0, 0, 0], 0.03),
    box([1.02, 0.08, 1.08], [0, 1.0, -0.32], P.metal),
    box([0.72, 0.2, 0.035], [0, 0.8, 0.195], P.glass),
    box([0.035, 0.2, 0.62], [-0.48, 0.8, -0.28], P.glass),
    box([0.035, 0.2, 0.62], [0.48, 0.8, -0.28], P.glass),
    box([0.34, 0.18, 0.3], [0, 1.12, -0.52], P.bodyDark),
    cylinder(0.025, 0.025, 0.46, [0.34, 1.25, -0.68], P.metal, [0, 0, 0], 8)
  ], 'cabin');
  group.add(cabin);

  const mast = createModelMesh([
    cylinder(0.026, 0.036, 0.88, [0, 0.44, 0], P.metal, [0, 0, 0], 8),
    box([0.62, 0.03, 0.035], [0, 0.66, 0], P.metalDark),
    box([0.2, 0.06, 0.1], [0.22, 0.7, 0], P.ivory)
  ], 'mast');
  mast.position.set(0, 1.02, -0.42);
  group.add(mast);

  const radarRing = new THREE.Group();
  radarRing.name = 'radar-ring';
  radarRing.position.set(0, 1.92, -0.42);
  radarRing.userData.radarRing = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.022, 5, 28),
    createModelMaterial({ vertexColors: false, color: P.brass, roughness: 0.38, metalness: 0.62 })
  );
  ring.rotation.x = Math.PI / 2;
  radarRing.add(ring);
  group.add(radarRing);

  addStatusLight(group, [0, 2.08, -0.42], renderStatusLight, 1);

  group.add(createModelMesh([
    cylinder(0.012, 0.012, 0.24, [-0.45, 0.6, 0.6], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.24, [0.45, 0.6, 0.6], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.24, [-0.35, 0.6, 1.05], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.24, [0.35, 0.6, 1.05], P.metal, [0, 0, 0], 6),
    box([1.0, 0.014, 0.014], [0, 0.74, 0.6], P.metal),
    box([0.78, 0.014, 0.014], [0, 0.74, 1.05], P.metal),
    cylinder(0.09, 0.11, 0.3, [0, 1.28, -0.55], P.metalDark, [0, 0, 0], 10),
    torus(0.1, 0.014, [0, 1.44, -0.55], P.brass, [Math.PI / 2, 0, 0], 18),
    cylinder(0.07, 0.07, 0.02, [0, 1.45, -0.55], P.panel, [0, 0, 0], 10),
    box([0.035, 0.7, 0.035], [-0.32, 0.9, -1.02], P.metal, [0.3, 0, 0]),
    box([0.035, 0.7, 0.035], [0.32, 0.9, -1.02], P.metal, [0.3, 0, 0]),
    box([0.7, 0.035, 0.035], [0, 1.24, -1.12], P.metalDark),
    cylinder(0.1, 0.1, 0.3, [0, 0.56, -0.85], P.metalDark, [0, 0, Math.PI / 2], 12),
    cylinder(0.13, 0.13, 0.02, [-0.16, 0.56, -0.85], P.brass, [0, 0, Math.PI / 2], 12),
    cylinder(0.13, 0.13, 0.02, [0.16, 0.56, -0.85], P.brass, [0, 0, Math.PI / 2], 12),
    torus(0.09, 0.02, [0.52, 0.72, -0.1], P.ivory, [0, 0, Math.PI / 2], 16),
    box([0.62, 0.014, 0.014], [0, 0.47, 0.5], P.metalDark),
    box([0.62, 0.014, 0.014], [0, 0.47, 0.92], P.metalDark),
    box([0.014, 0.014, 0.42], [-0.31, 0.47, 0.71], P.metalDark),
    box([0.014, 0.014, 0.42], [0.31, 0.47, 0.71], P.metalDark),
    cylinder(0.012, 0.012, 0.5, [0, 0.72, 1.3], P.metal, [0, 0, 0], 5),
    sphere(0.03, [0, 0.99, 1.3], P.brass)
  ], 'deck-details'));

  group.userData.radar = radarRing;
  return group;
}

export function createAuv({ renderStatusLight = true } = {}) {
  const group = new THREE.Group();
  group.name = 'auv';
  group.userData.kind = 'auv';

  const body = createModelMesh([
    cylinder(0.27, 0.27, 1.42, [0, 0, 0], P.ivory, [Math.PI / 2, 0, 0], 12),
    sphere(0.27, [0, 0, 0.71], P.ivory, [1, 1, 1.15]),
    sphere(0.27, [0, 0, -0.71], P.body, [1, 1, 1.15]),
    torus(0.275, 0.025, [0, 0, 0.42], P.brass, [0, 0, 0], 24),
    box([0.12, 0.08, 0.52], [0, 0.27, -0.05], P.bodyDark)
  ], 'body');
  group.add(body);

  const fins = createModelMesh([
    box([1.08, 0.055, 0.3], [0, 0, -0.38], P.metalDark),
    box([0.055, 0.62, 0.3], [0, 0, -0.38], P.metalDark),
    box([0.72, 0.045, 0.22], [0, 0.08, 0.28], P.brass)
  ], 'fins');
  group.add(fins);

  const propeller = new THREE.Group();
  propeller.name = 'propeller';
  propeller.position.set(0, 0, -0.98);
  propeller.add(createModelMesh([
    cylinder(0.07, 0.09, 0.16, [0, 0, 0], P.metal, [Math.PI / 2, 0, 0], 10),
    box([0.46, 0.055, 0.025], [0, 0, -0.09], P.brass),
    box([0.055, 0.46, 0.025], [0, 0, -0.09], P.brass)
  ], 'propeller-blades'));
  group.add(propeller);

  const sensorDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 8),
    createModelMaterial({ vertexColors: false, color: P.glass, roughness: 0.2, metalness: 0.35 })
  );
  sensorDome.name = 'sensor-dome';
  sensorDome.position.set(0, -0.02, 0.94);
  sensorDome.scale.z = 0.65;
  group.add(sensorDome);

  addStatusLight(group, [0, 0.31, 0.12], renderStatusLight, 0.75);

  group.add(createModelMesh([
    torus(0.3, 0.02, [0, 0, -0.99], P.metalDark, [0, 0, 0], 24),
    cylinder(0.09, 0.11, 0.6, [-0.33, -0.02, -0.1], P.body, [Math.PI / 2, 0, 0], 10),
    sphere(0.09, [-0.33, -0.02, 0.21], P.body),
    cylinder(0.09, 0.11, 0.6, [0.33, -0.02, -0.1], P.body, [Math.PI / 2, 0, 0], 10),
    sphere(0.09, [0.33, -0.02, 0.21], P.body),
    torus(0.2, 0.012, [0, 0, 0.95], P.brass, [0, 0, 0], 18),
    box([0.46, 0.02, 0.02], [0, 0.38, -0.05], P.metal),
    box([0.02, 0.16, 0.02], [-0.21, 0.3, -0.05], P.metal),
    box([0.02, 0.16, 0.02], [0.21, 0.3, -0.05], P.metal),
    box([0.07, 0.04, 1.0], [0, -0.3, 0], P.metalDark),
    box([0.1, 0.08, 0.12], [0, 0.2, -0.45], P.metalDark)
  ], 'auv-details'));
  group.userData.propeller = propeller;
  return group;
}

function createCoastalStation({ renderStatusLight = true } = {}) {
  const group = new THREE.Group();
  group.name = 'coastal-station';
  group.userData.kind = 'coastal-station';

  group.add(createModelMesh([
    box([2.3, 0.18, 1.8], [0, 0.09, 0], P.metalDark),
    cbox([1.12, 0.72, 0.84], [0, 0.52, -0.12], P.body, [0, 0, 0], 0.03),
    box([0.05, 0.02, 0.02], [0.55, 0.45, 0.52], P.emissiveCyan),
    box([0.05, 0.02, 0.02], [0.7, 0.45, 0.52], P.emissiveAmber),
    box([1.2, 0.08, 0.92], [0, 0.92, -0.12], P.metal),
    box([0.62, 0.26, 0.035], [0, 0.62, 0.315], P.glass),
    box([0.34, 0.16, 0.04], [0.28, 0.4, 0.32], P.ivory),
    cylinder(0.055, 0.075, 1.08, [-0.32, 1.46, -0.2], P.metal, [0, 0, 0], 8),
    cylinder(0.02, 0.02, 0.62, [0.38, 1.22, -0.24], P.brass, [0, 0, 0], 8),
    box([0.7, 0.04, 0.06], [-0.32, 1.82, -0.2], P.metalDark)
  ], 'body'));

  const radarDome = createModelMesh([
    modelPart(new THREE.SphereGeometry(0.27, 12, 8, 0, TAU, 0, Math.PI / 2), P.ivory, [0, 0, 0]),
    box([0.52, 0.035, 0.055], [0, 0.02, 0], P.brass)
  ], 'radar-dome');
  radarDome.position.set(-0.32, 1.98, -0.2);
  group.add(radarDome);

  group.add(createModelMesh([
    box([2.6, 0.08, 2.1], [0, 0.02, 0], P.metalDark),
    cylinder(0.06, 0.075, 0.06, [-1.0, 0.07, 0.8], P.metal, [0, 0, 0], 8),
    cylinder(0.06, 0.075, 0.06, [1.0, 0.07, 0.8], P.metal, [0, 0, 0], 8),
    cylinder(0.06, 0.075, 0.06, [-1.0, 0.07, -0.8], P.metal, [0, 0, 0], 8),
    cylinder(0.06, 0.075, 0.06, [1.0, 0.07, -0.8], P.metal, [0, 0, 0], 8),
    cylinder(0.012, 0.012, 0.34, [-0.52, 1.13, 0.26], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.34, [0.52, 1.13, 0.26], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.34, [-0.52, 1.13, -0.5], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.34, [0.52, 1.13, -0.5], P.metal, [0, 0, 0], 6),
    box([1.04, 0.014, 0.014], [0, 1.3, 0.26], P.metal),
    box([1.04, 0.014, 0.014], [0, 1.3, -0.5], P.metal),
    box([0.014, 0.014, 0.76], [-0.52, 1.3, -0.12], P.metal),
    box([0.014, 0.014, 0.76], [0.52, 1.3, -0.12], P.metal),
    box([0.5, 0.4, 0.3], [0.7, 0.32, 0.36], P.panel),
    box([0.44, 0.012, 0.012], [0.7, 0.24, 0.516], P.metalDark),
    box([0.44, 0.012, 0.012], [0.7, 0.28, 0.516], P.metalDark),
    box([0.44, 0.012, 0.012], [0.7, 0.32, 0.516], P.metalDark),
    box([0.05, 0.5, 0.05], [-0.4, 1.3, -0.1], P.metalDark, [0, 0, 0.45]),
    box([0.05, 0.5, 0.05], [-0.24, 1.3, -0.1], P.metalDark, [0, 0, -0.45]),
    cylinder(0.02, 0.02, 0.8, [-0.44, 0.96, -0.28], P.cable, [0, 0, 0.1], 6)
  ], 'station-details'));

  addStatusLight(group, [0.38, 1.56, -0.24], renderStatusLight, 1);
  group.userData.radar = radarDome;
  return group;
}

function createDistantShore() {
  const group = new THREE.Group();
  group.name = 'distant-shore';
  group.position.z = SHORE_OFFSET_Z;
  const parts = [];
  const ridge = [
    [-13.4, 3.6, 1.2], [-9.8, 3.2, 0.9], [-6.4, 3.8, 1.4],
    [-2.8, 3.0, 0.8], [0.8, 3.4, 1.1], [4.4, 3.6, 1.5],
    [8.2, 3.2, 0.9], [12.0, 3.4, 1.2], [14.8, 2.8, 0.7]
  ];
  for (const [x, width, height] of ridge) {
    parts.push(box([width, height * 0.55, 2.2], [x, height * 0.275 - 0.18, -13.6], 0x04100d, [0, 0.04 * (x % 3), 0]));
  }
  parts.push(box([30, 0.5, 1.0], [0, -0.05, -12.55], 0x071512));
  parts.push(
    cylinder(0.5, 0.78, 3.3, [-10.4, 1.6, -12.3], P.ivory, [0, 0, 0], 14),
    torus(0.6, 0.05, [-10.4, 0.55, -12.3], P.metalDark, [Math.PI / 2, 0, 0], 18),
    cylinder(0.62, 0.62, 0.16, [-10.4, 3.25, -12.3], P.metalDark, [0, 0, 0], 14),
    cylinder(0.4, 0.4, 0.9, [-10.4, 3.75, -12.3], P.glass, [0, 0, 0], 12),
    cylinder(0.48, 0.48, 0.1, [-10.4, 4.24, -12.3], P.brass, [0, 0, 0], 12),
    cylinder(0.04, 0.04, 0.5, [-10.4, 4.55, -12.3], P.metal, [0, 0, 0], 6)
  );
  group.add(createModelMesh(parts, 'shore'));
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe9b5, toneMapped: false })
  );
  beacon.name = 'shore-beacon';
  beacon.position.set(-10.4, 4.62, -12.3);
  group.add(beacon);
  return group;
}

function waveHeight(x, z, time) {
  return Math.sin(x * 0.62 + time * 0.85) * 0.09
    + Math.sin(z * 0.88 - time * 0.62) * 0.055
    + Math.sin((x + z) * 1.35 + time * 1.1) * 0.025;
}

function createOcean() {
  const geometry = new THREE.PlaneGeometry(40, 36, 56, 50);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -4);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x041c26) },
      uShallowColor: { value: new THREE.Color(0x0f4d55) }
    },
    vertexShader: `
      uniform float uTime;
      varying float vElevation;
      varying vec3 vWorldPosition;
      void main() {
        vec3 transformed = position;
        float wave = sin(position.x * 0.62 + uTime * 0.85) * 0.09
          + sin(position.z * 0.88 - uTime * 0.62) * 0.055
          + sin((position.x + position.z) * 1.35 + uTime * 1.1) * 0.025;
        transformed.y += wave;
        vElevation = wave;
        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      varying float vElevation;
      varying vec3 vWorldPosition;
      void main() {
        float mixValue = clamp(vElevation * 3.2 + 0.48, 0.0, 1.0);
        vec3 color = mix(uDeepColor, uShallowColor, mixValue);
        float glint = smoothstep(0.94, 1.0, sin(vWorldPosition.x * 2.4 + vWorldPosition.z * 1.7 + uTime * 0.5) * 0.5 + 0.5);
        color += vec3(0.025, 0.055, 0.06) * glint;
        gl_FragColor = vec4(color, 0.76);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    forceSinglePass: true
  });
  const ocean = new THREE.Mesh(geometry, material);
  ocean.name = 'ocean';
  ocean.renderOrder = -1;
  ocean.frustumCulled = false;
  return ocean;
}

const pathPointA = { x: 0, z: 0 };
const pathPointB = { x: 0, z: 0 };
const vesselPoint = { x: 0, z: 0 };

function createVesselPath(vesselAsset) {
  const baseAngle = Math.atan2(vesselAsset.position[2] / VESSEL_PATH_RADIUS_Z, vesselAsset.position[0] / VESSEL_PATH_RADIUS_X);
  const centerX = vesselAsset.position[0] - Math.cos(baseAngle) * VESSEL_PATH_RADIUS_X;
  const centerZ = vesselAsset.position[2] - Math.sin(baseAngle) * VESSEL_PATH_RADIUS_Z;

  const pointAt = (angle, target) => {
    const radius = 1 / Math.sqrt(
      (Math.cos(angle) / VESSEL_PATH_RADIUS_X) ** 2 + (Math.sin(angle) / VESSEL_PATH_RADIUS_Z) ** 2
    );
    target.x = centerX + Math.cos(angle) * radius;
    target.z = centerZ + Math.sin(angle) * radius;
    return target;
  };

  const headingAt = (angle) => {
    pointAt(angle - 1e-3, pathPointA);
    pointAt(angle + 1e-3, pathPointB);
    return Math.atan2(pathPointB.x - pathPointA.x, pathPointB.z - pathPointA.z);
  };

  const samples = 360;
  const lengths = new Float32Array(samples + 1);
  const previous = pointAt(baseAngle, { x: 0, z: 0 });
  const current = { x: 0, z: 0 };
  for (let index = 1; index <= samples; index += 1) {
    pointAt(baseAngle + (index / samples) * TAU, current);
    lengths[index] = lengths[index - 1] + Math.hypot(current.x - previous.x, current.z - previous.z);
    previous.x = current.x;
    previous.z = current.z;
  }
  const totalLength = lengths[samples];

  const angleAtFraction = (fraction) => {
    const travelled = (((fraction % 1) + 1) % 1) * totalLength;
    let low = 0;
    let high = samples;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (lengths[middle] <= travelled) low = middle;
      else high = middle;
    }
    const span = lengths[high] - lengths[low];
    const ratio = span > 0 ? (travelled - lengths[low]) / span : 0;
    return baseAngle + ((low + ratio) / samples) * TAU;
  };

  return { baseAngle, pointAt, headingAt, angleAtFraction };
}

function createVesselPathLine(path) {
  const points = [];
  const point = { x: 0, z: 0 };
  for (let index = 0; index < 180; index += 1) {
    path.pointAt((index / 180) * TAU, point);
    points.push(new THREE.Vector3(point.x, 0.045, point.z));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x71d6d0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const line = new THREE.LineLoop(geometry, material);
  line.name = 'vessel-path';
  line.frustumCulled = false;
  return line;
}

function createStatusLights(definition, assetObjects) {
  const geometry = new THREE.SphereGeometry(0.075, 8, 6);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, definition.scene.assets.length);
  mesh.name = 'status-lights';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const bindings = definition.scene.assets.map((asset, index) => ({
    asset,
    index,
    marker: assetObjects.get(asset.id).getObjectByName('status-light'),
    phase: (index * 0.37) % 1,
    baseColor: new THREE.Color(definition.theme.domainColors[asset.domain % definition.theme.domainColors.length])
  }));
  return { mesh, bindings };
}

const rootInverse = new THREE.Matrix4();
const lightDummy = new THREE.Object3D();
const lightPosition = new THREE.Vector3();
const lightScale = new THREE.Vector3();
const lightColor = new THREE.Color();

function updateStatusLights(root, mesh, bindings, time, targetId) {
  root.updateMatrixWorld(true);
  rootInverse.copy(root.matrixWorld).invert();
  for (const binding of bindings) {
    binding.marker.getWorldPosition(lightPosition);
    lightPosition.applyMatrix4(rootInverse);
    binding.marker.getWorldScale(lightScale);
    const period = ACOUSTIC_INTERVALS[binding.asset.domain % ACOUSTIC_INTERVALS.length];
    const pulse = 0.5 + 0.5 * Math.cos((time / period) * TAU + binding.phase * TAU);
    const targeted = binding.asset.id === targetId;
    lightDummy.position.copy(lightPosition);
    lightDummy.scale.copy(lightScale).multiplyScalar((0.78 + pulse * 0.35) * (targeted ? 1.35 : 1));
    lightDummy.updateMatrix();
    mesh.setMatrixAt(binding.index, lightDummy.matrix);
    if (targeted) {
      lightColor.set(P.warning).multiplyScalar(1.1 + pulse * 0.5);
    } else {
      lightColor.copy(binding.baseColor).multiplyScalar(0.55 + pulse * 0.8);
    }
    mesh.setColorAt(binding.index, lightColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function createAcousticPulses(definition, assetObjects) {
  const gateway = definition.scene.assets.find((asset) => asset.role === 'gmc');
  const auv = definition.scene.assets.find((asset) => asset.kind === 'auv');
  const bindings = [];
  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const head = definition.scene.assets.find((asset) => asset.domain === domain && asset.role === 'ch');
    if (!gateway || !head) continue;
    bindings.push({
      startObject: assetObjects.get(gateway.id),
      endObject: assetObjects.get(head.id),
      startLift: new THREE.Vector3(0, 0.14, 0),
      endLift: new THREE.Vector3(0, 0.14, 0),
      domain,
      phase: domain * 0.17,
      color: new THREE.Color(definition.theme.domainColors[domain])
    });
  }
  if (auv) {
    const head = definition.scene.assets.find((asset) => asset.domain === auv.domain && asset.role === 'ch');
    if (head) {
      bindings.push({
        startObject: assetObjects.get(auv.id),
        endObject: assetObjects.get(head.id),
        startLift: new THREE.Vector3(),
        endLift: new THREE.Vector3(0, 0.08, 0),
        domain: auv.domain,
        phase: 0.63,
        color: new THREE.Color(0x7fb7ff)
      });
    }
  }

  const geometry = new THREE.TorusGeometry(0.16, 0.018, 4, 20);
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const mesh = new THREE.InstancedMesh(geometry, material, bindings.length);
  mesh.name = 'acoustic-pulses';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  bindings.forEach((binding, index) => mesh.setColorAt(index, binding.color));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { mesh, bindings };
}

const acousticDummy = new THREE.Object3D();
const acousticColor = new THREE.Color();
const acousticStart = new THREE.Vector3();
const acousticEnd = new THREE.Vector3();

function updateAcousticPulses(mesh, bindings, intervals, time) {
  bindings.forEach((binding, index) => {
    const period = intervals[binding.domain] || ACOUSTIC_INTERVALS[binding.domain % ACOUSTIC_INTERVALS.length];
    const progress = ((time / period) + binding.phase) % 1;
    acousticStart.copy(binding.startObject.position).add(binding.startLift);
    acousticEnd.copy(binding.endObject.position).add(binding.endLift);
    acousticDummy.position.lerpVectors(acousticStart, acousticEnd, progress);
    acousticDummy.position.y += Math.sin(progress * Math.PI) * 0.08;
    acousticDummy.rotation.set(Math.PI / 2, 0, 0);
    acousticDummy.scale.setScalar(0.65 + progress * 1.8);
    acousticDummy.updateMatrix();
    mesh.setMatrixAt(index, acousticDummy.matrix);
    acousticColor.copy(binding.color).multiplyScalar(0.4 + Math.sin(progress * Math.PI) * 0.9);
    mesh.setColorAt(index, acousticColor);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function createDegradedLink() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xffb35c,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const link = new THREE.Line(geometry, material);
  link.name = 'degraded-acoustic-link';
  link.frustumCulled = false;
  link.visible = false;
  return link;
}

const linkStart = new THREE.Vector3();
const linkEnd = new THREE.Vector3();

function updateDegradedLink(link, degradedAsset, headAsset, assetObjects) {
  if (!degradedAsset || !headAsset) return;
  const degradedObject = assetObjects.get(degradedAsset.id);
  const headObject = assetObjects.get(headAsset.id);
  if (!degradedObject || !headObject) return;
  linkStart.copy(degradedObject.position);
  linkStart.y += 0.16;
  linkEnd.copy(headObject.position);
  linkEnd.y += 0.16;
  const position = link.geometry.attributes.position;
  position.setXYZ(0, linkStart.x, linkStart.y, linkStart.z);
  position.setXYZ(1, linkEnd.x, linkEnd.y, linkEnd.z);
  position.needsUpdate = true;
  link.geometry.computeBoundingSphere();
}

export function buildMaritimeScene(context, definition = context?.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('buildMaritimeScene requires a scenario definition');
  }

  const buildContext = context || {};
  const sharedTextures = buildContext.sharedTextures
    || new Set(buildContext.glowTexture ? [buildContext.glowTexture] : []);
  const root = new THREE.Group();
  root.name = 'maritime-scene';
  const assetObjects = new Map();
  const hitTargets = [];
  const buoys = [];
  const radarBindings = [];
  const intervals = [...ACOUSTIC_INTERVALS];
  let vesselBinding = null;
  let auvBinding = null;

  for (const asset of definition.scene.assets) {
    let object;
    if (asset.kind === 'buoy') {
      object = createBuoy({ renderStatusLight: false });
      addPickProxy(object, asset.id, [1.25, 1.8, 1.25], [0, 0.68, 0]);
    } else if (asset.kind === 'vessel') {
      object = createVessel({ renderStatusLight: false });
      addPickProxy(object, asset.id, [2.2, 2.3, 4.0], [0, 0.9, 0]);
    } else if (asset.kind === 'auv') {
      object = createAuv({ renderStatusLight: false });
      addPickProxy(object, asset.id, [1.5, 1.2, 3.0]);
    } else if (asset.kind === 'coastal-station') {
      object = createCoastalStation({ renderStatusLight: false });
      addPickProxy(object, asset.id, [2.5, 2.6, 2.1], [0, 1.1, 0]);
    } else {
      throw new RangeError(`Unsupported maritime asset kind: ${asset.kind}`);
    }

    object.name = asset.id;
    object.position.fromArray(asset.position);
    object.rotation.fromArray(asset.rotation);
    object.scale.setScalar(asset.scale);
    object.userData.assetId = asset.id;
    object.userData.role = asset.role;
    object.userData.domain = asset.domain;
    root.add(object);
    assetObjects.set(asset.id, object);
    hitTargets.push(object);

    if (asset.kind === 'buoy') {
      buoys.push({
        asset,
        object,
        basePosition: object.position.clone(),
        baseRotation: object.rotation.clone(),
        phase: buoys.length * 0.73
      });
    } else if (asset.kind === 'vessel') {
      const path = createVesselPath(asset);
      vesselBinding = {
        asset,
        object,
        path,
        basePosition: object.position.clone(),
        baseRotation: object.rotation.clone()
      };
    } else if (asset.kind === 'auv') {
      auvBinding = {
        asset,
        object,
        basePosition: object.position.clone(),
        baseRotation: object.rotation.clone(),
        phase: 0.8,
        propeller: object.getObjectByName('propeller')
      };
    }

    const radar = object.getObjectByName('radar-ring') || object.getObjectByName('radar-dome');
    if (radar) radarBindings.push({ object: radar, speed: asset.kind === 'vessel' ? 0.55 : 0.32 });
  }

  const ocean = createOcean();
  const distantShore = createDistantShore();
  const vesselPath = vesselBinding ? createVesselPathLine(vesselBinding.path) : null;
  const { mesh: statusLights, bindings: lightBindings } = createStatusLights(definition, assetObjects);
  const { mesh: acousticPulses, bindings: acousticBindings } = createAcousticPulses(definition, assetObjects);
  const degradedLink = createDegradedLink();
  distantShore.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });
  root.add(ocean, distantShore);
  if (vesselPath) root.add(vesselPath);
  root.add(statusLights, acousticPulses, degradedLink);

  buildContext.assetObjects = assetObjects;
  for (const asset of definition.scene.assets) {
    if (asset.kind !== 'buoy') continue;
    assetObjects.get(asset.id)?.traverse((object) => {
      if (object.isMesh) object.castShadow = false;
    });
  }
  const overlay = createNetworkOverlay(buildContext, definition);
  hitTargets.push(...overlay.pickTargets);
  const temperatureWave = overlay.root.getObjectByName('temperature-wave');
  if (temperatureWave) temperatureWave.visible = false;
  const overlayPulses = overlay.root.getObjectByName('pulses');
  if (overlayPulses) {
    overlayPulses.material.size = 0.4;
    overlayPulses.userData.linkType = 'acoustic';
  }
  const overlayRingPulses = overlay.root.getObjectByName('ring-pulses');
  if (overlayRingPulses) overlayRingPulses.visible = false;
  overlay.setIntervals(intervals);
  root.add(overlay.root);
  const instrumentation = createInstrumentation(buildContext, definition);
  root.add(instrumentation.root);

  const anomalousBuoy = definition.scene.assets.find((asset) => asset.kind === 'buoy' && asset.state === 'isolated')
    || definition.scene.assets.find((asset) => asset.kind === 'buoy' && asset.state === 'degraded')
    || definition.scene.assets.find((asset) => asset.kind === 'buoy');
  const degradedBuoy = definition.scene.assets.find((asset) => asset.kind === 'buoy' && asset.state === 'degraded') || null;
  const degradedHead = degradedBuoy
    ? definition.scene.assets.find((asset) => asset.domain === degradedBuoy.domain && asset.role === 'ch')
    : null;

  let actId = 'hero';
  let animationTime = 0;
  let stateTargetId = null;
  let disposed = false;

  function updateBuoys(time) {
    for (const buoy of buoys) {
      const { object, basePosition, baseRotation, phase } = buoy;
      const wave = waveHeight(basePosition.x, basePosition.z, time);
      const waveAtStart = waveHeight(basePosition.x, basePosition.z, 0);
      const slopeX = waveHeight(basePosition.x + 0.3, basePosition.z, time)
        - waveHeight(basePosition.x - 0.3, basePosition.z, time);
      const slopeXAtStart = waveHeight(basePosition.x + 0.3, basePosition.z, 0)
        - waveHeight(basePosition.x - 0.3, basePosition.z, 0);
      const slopeZ = waveHeight(basePosition.x, basePosition.z + 0.3, time)
        - waveHeight(basePosition.x, basePosition.z - 0.3, time);
      const slopeZAtStart = waveHeight(basePosition.x, basePosition.z + 0.3, 0)
        - waveHeight(basePosition.x, basePosition.z - 0.3, 0);
      object.position.set(
        basePosition.x + (Math.sin(time * 0.18 + phase) - Math.sin(phase)) * 0.035,
        basePosition.y + (wave - waveAtStart),
        basePosition.z + (Math.cos(time * 0.16 + phase) - Math.cos(phase)) * 0.035
      );
      object.rotation.set(
        baseRotation.x + (slopeX - slopeXAtStart) * 0.16,
        baseRotation.y + (Math.sin(time * 0.22 + phase) - Math.sin(phase)) * 0.025,
        baseRotation.z + (slopeZ - slopeZAtStart) * 0.16
      );
    }
  }

  function updateVessel(time) {
    if (!vesselBinding) return;
    const { object, path, basePosition, baseRotation } = vesselBinding;
    const angle = path.angleAtFraction(time / VESSEL_PATH_PERIOD);
    path.pointAt(angle, vesselPoint);
    const pathX = vesselPoint.x;
    const pathZ = vesselPoint.z;
    const wave = waveHeight(pathX, pathZ, time);
    const waveAtStart = waveHeight(basePosition.x, basePosition.z, 0);
    const slopeX = waveHeight(pathX + 0.4, pathZ, time) - waveHeight(pathX - 0.4, pathZ, time);
    const slopeXAtStart = waveHeight(basePosition.x + 0.4, basePosition.z, 0)
      - waveHeight(basePosition.x - 0.4, basePosition.z, 0);
    const slopeZ = waveHeight(pathX, pathZ + 0.4, time) - waveHeight(pathX, pathZ - 0.4, time);
    const slopeZAtStart = waveHeight(basePosition.x, basePosition.z + 0.4, 0)
      - waveHeight(basePosition.x, basePosition.z - 0.4, 0);
    object.position.set(pathX, basePosition.y + (wave - waveAtStart), pathZ);
    object.rotation.set(
      baseRotation.x + (slopeX - slopeXAtStart) * 0.08,
      path.headingAt(angle),
      baseRotation.z + (slopeZ - slopeZAtStart) * 0.08
    );
  }

  function updateAuv(time) {
    if (!auvBinding) return;
    const { object, basePosition, baseRotation, phase, propeller } = auvBinding;
    object.position.set(
      basePosition.x + (Math.sin(time * 0.12 + phase) - Math.sin(phase)) * 1.25,
      basePosition.y + (Math.sin(time * 0.24 + phase * 1.4) - Math.sin(phase * 1.4)) * 0.16,
      basePosition.z + (Math.sin(time * 0.22 + phase * 1.3) - Math.sin(phase * 1.3)) * 0.62
    );
    object.rotation.set(
      baseRotation.x + (Math.sin(time * 0.18 + phase) - Math.sin(phase)) * 0.035,
      baseRotation.y + (Math.sin(time * 0.16 + phase) - Math.sin(phase)) * 0.22,
      baseRotation.z + (Math.sin(time * 0.2 + phase * 1.2) - Math.sin(phase * 1.2)) * 0.03
    );
    if (propeller) propeller.rotation.z = time * 8.5;
  }

  function update(delta, frameState = {}) {
    if (disposed) return;
    const step = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    animationTime += step;
    const time = Number.isFinite(frameState.time) ? frameState.time : animationTime;
    const stateActive = actId === 'state';

    ocean.material.uniforms.uTime.value = time;
    updateBuoys(time);
    updateVessel(time);
    updateAuv(time);
    radarBindings.forEach((binding) => { binding.object.rotation.y = time * binding.speed; });
    updateStatusLights(root, statusLights, lightBindings, time, stateTargetId);
    updateAcousticPulses(acousticPulses, acousticBindings, intervals, time);

    degradedLink.visible = stateActive && Boolean(degradedBuoy && degradedHead);
    if (degradedLink.visible) updateDegradedLink(degradedLink, degradedBuoy, degradedHead, assetObjects);
    instrumentation.update(step, time);
    overlay.update(step, frameState);
  }

  function setAct(nextActId) {
    if (disposed) return;
    actId = nextActId;
    overlay.setAct(nextActId);
    stateTargetId = nextActId === 'state' ? anomalousBuoy?.id ?? null : null;
    degradedLink.visible = nextActId === 'state' && Boolean(degradedBuoy && degradedHead);
    if (nextActId === 'state' && anomalousBuoy) overlay.setTarget(anomalousBuoy);
  }

  function setSelectedAsset(assetId) {
    if (!disposed) overlay.setSelectedAsset(assetId || null);
  }

  function setIntervals(values) {
    if (disposed || !Array.isArray(values)) return;
    values.forEach((value, index) => {
      if (Number.isFinite(value) && value > 0) intervals[index] = value;
    });
    overlay.setIntervals(intervals);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      overlay.dispose();
    } finally {
      disposeObject(root, sharedTextures);
    }
  }

  update(0, { actId: 'hero', time: 0 });
  return {
    root,
    assetObjects,
    hitTargets,
    update,
    setAct,
    setSelectedAsset,
    setIntervals,
    dispose,
    setTwinMode: (mode) => overlay.setMode(mode),
    setLayer: (name, visible) => overlay.setLayer(name, visible),
    setSelectedEdge: (edgeId) => overlay.setSelectedEdge(edgeId),
    setTopologyDepth: (depth) => overlay.setTopologyDepth(depth),
    setLinkKindFilter: (kind) => overlay.setLinkKindFilter(kind),
    setFlowSpeed: (value) => overlay.setFlowSpeed(value),
    setFlowPaused: (value) => overlay.setFlowPaused(value),
    setQuality: (value) => overlay.setQuality(value),
    traceNodePath: (id) => overlay.traceNodePath(id),
    clearTrace: () => overlay.clearTrace(),
    setHistoryHighlight: (payload) => overlay.setHistoryHighlight(payload),
    clearHistoryHighlight: () => overlay.clearHistoryHighlight(),
    injectDisturbance: (edgeId, duration) => overlay.injectDisturbance(edgeId, duration),
    getTwinSummary: () => overlay.getSummary(),
    getNodeRelations: (id) => overlay.getNodeRelations(id),
    getNodeHealth: (id) => overlay.getNodeHealth(id),
    getNodeQuality: (id) => overlay.getNodeQuality(id),
    getEffectiveState: (id) => overlay.getEffectiveState(id),
    getNodeAnchor: (id) => overlay.getNodeAnchor(id),
    getEdgeInfo: (id) => overlay.getEdgeInfo(id)
  };
}
