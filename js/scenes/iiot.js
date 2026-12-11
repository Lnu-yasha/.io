import * as THREE from '../../vendor/three.module.js';
import {
  MODEL_PALETTE as P,
  chamferBoxGeometry,
  createAccentLight,
  createLightShaft,
  createModelMaterial,
  createModelMesh,
  disposeObject,
  mergeModelParts,
  modelPart
} from '../engine/assets.js';
import { createNetworkOverlay } from '../engine/NetworkOverlay.js';
import { createInstrumentation } from '../engine/instrumentation.js';

const box = (size, position, color, rotation = [0, 0, 0]) => modelPart(
  new THREE.BoxGeometry(...size), color, position, rotation
);
const cylinder = (radiusTop, radiusBottom, height, position, color, rotation = [0, 0, 0], segments = 10) => modelPart(
  new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), color, position, rotation
);
const torus = (radius, tube, position, color, rotation = [0, 0, 0], segments = 24) => modelPart(
  new THREE.TorusGeometry(radius, tube, 5, segments), color, position, rotation
);
const cbox = (size, position, color, rotation = [0, 0, 0], bevel = 0.03) => modelPart(
  chamferBoxGeometry(size[0], size[1], size[2], bevel), color, position, rotation
);

function addStatusLight(group, position, scale = 1) {
  const marker = new THREE.Object3D();
  marker.name = 'status-light';
  marker.position.fromArray(position);
  marker.scale.setScalar(scale);
  marker.userData.statusLight = true;
  group.add(marker);
  return marker;
}

export function createMachineCell() {
  const group = new THREE.Group();
  group.name = 'machine-cell';
  group.userData.kind = 'cnc';

  const body = createModelMesh([
    cbox([1.55, 0.18, 1.25], [0, 0.09, 0], P.metalDark, [0, 0, 0], 0.02),
    cbox([1.28, 1.28, 0.5], [0, 0.8, -0.24], P.body, [0, 0, 0], 0.03),
    cbox([0.16, 1.28, 0.48], [-0.56, 0.8, 0.25], P.body, [0, 0, 0], 0.02),
    cbox([0.16, 1.28, 0.48], [0.56, 0.8, 0.25], P.body, [0, 0, 0], 0.02),
    cbox([0.96, 0.2, 0.48], [0, 1.34, 0.25], P.body, [0, 0, 0], 0.02),
    cbox([0.96, 0.24, 0.48], [0, 0.3, 0.25], P.body, [0, 0, 0], 0.02),
    cbox([1.36, 0.12, 1.04], [0, 1.48, 0], P.metal, [0, 0, 0], 0.02),
    box([0.96, 0.9, 0.04], [0, 0.84, 0.02], P.bodyDark),
    box([0.96, 0.04, 0.44], [0, 0.43, 0.25], P.metalDark),
    cylinder(0.16, 0.16, 0.1, [0, 0.5, 0.14], P.metal, [0, 0, 0], 14),
    cylinder(0.09, 0.09, 0.16, [0, 0.56, 0.26], P.brass, [0, 0, 0], 12),
    cylinder(0.06, 0.08, 0.34, [0, 1.08, 0.28], P.metal, [0, 0, 0], 10),
    cylinder(0.09, 0.09, 0.02, [0, 0.9, 0.28], P.emissiveCyan, [0, 0, 0], 12),
    box([0.7, 0.02, 0.03], [0, 1.22, 0.32], P.emissiveCyan),
    box([0.96, 0.86, 0.02], [0, 0.84, 0.5], P.glass),
    box([0.05, 0.86, 0.06], [-0.5, 0.84, 0.52], P.metal),
    box([0.05, 0.86, 0.06], [0.5, 0.84, 0.52], P.metal),
    box([0.96, 0.05, 0.06], [0, 1.27, 0.52], P.metal),
    box([0.96, 0.05, 0.06], [0, 0.41, 0.52], P.metal),
    cbox([0.3, 0.32, 0.07], [0.56, 1.14, 0.52], P.ivory, [0, 0, 0], 0.012),
    box([0.2, 0.12, 0.02], [0.56, 1.18, 0.565], P.panel),
    cylinder(0.025, 0.025, 0.03, [0.5, 1.05, 0.56], P.brass, [Math.PI / 2, 0, 0], 8),
    cylinder(0.025, 0.025, 0.03, [0.6, 1.05, 0.56], P.bodyDark, [Math.PI / 2, 0, 0], 8),
    box([0.03, 0.03, 0.02], [0.62, 1.08, 0.565], P.emissiveAmber),
    box([0.06, 0.5, 0.7], [-0.67, 0.86, -0.05], P.metalDark),
    box([0.06, 0.5, 0.7], [0.67, 0.86, -0.05], P.metalDark),
    box([0.02, 0.42, 0.5], [-0.705, 0.86, -0.05], P.carbon),
    box([0.02, 0.42, 0.5], [0.705, 0.86, -0.05], P.carbon),
    cylinder(0.07, 0.09, 0.28, [-0.38, 1.66, -0.22], P.metalDark),
    box([0.5, 0.04, 0.08], [0, 0.2, 0.66], P.brass),
    box([0.5, 0.04, 0.08], [0, 0.2, -0.66], P.brass),
    box([1.7, 0.04, 1.38], [0, 0.03, 0], P.metalDark),
    cylinder(0.05, 0.06, 0.07, [-0.7, 0.05, 0.54], P.metal, [0, 0, 0], 8),
    cylinder(0.05, 0.06, 0.07, [0.7, 0.05, 0.54], P.metal, [0, 0, 0], 8),
    cylinder(0.05, 0.06, 0.07, [-0.7, 0.05, -0.54], P.metal, [0, 0, 0], 8),
    cylinder(0.05, 0.06, 0.07, [0.7, 0.05, -0.54], P.metal, [0, 0, 0], 8),
    box([0.022, 0.3, 0.66], [-0.655, 0.62, 0], P.panel),
    box([0.022, 0.3, 0.66], [0.655, 0.62, 0], P.panel),
    box([1.36, 0.05, 0.07], [0, 1.6, 0.42], P.metal),
    box([0.06, 0.14, 0.07], [-0.63, 1.52, 0.42], P.metalDark),
    box([0.06, 0.14, 0.07], [0.63, 1.52, 0.42], P.metalDark),
    box([0.4, 0.03, 0.035], [0, 1.42, 0.585], P.metal),
    cylinder(0.035, 0.035, 1.32, [-0.6, 0.68, -0.56], P.cable, [0, 0, 0], 8),
    box([0.12, 0.05, 0.2], [-0.6, 1.32, -0.5], P.metalDark),
    cylinder(0.016, 0.016, 0.2, [0.55, 1.66, 0.3], P.metal, [0, 0, 0], 6),
    cylinder(0.04, 0.05, 0.06, [0.55, 1.7, 0.3], P.ceramic, [0, 0, 0], 10),
    cylinder(0.03, 0.03, 0.05, [0.55, 1.76, 0.3], P.brass, [0, 0, 0], 8)
  ], 'body');
  group.add(body);

  const spindle = new THREE.Object3D();
  spindle.name = 'spindle';
  spindle.position.set(0, 0.72, 0.72);
  group.add(spindle);
  addStatusLight(group, [0.48, 1.58, 0.28], 1.1);
  return group;
}

export function createRobotArm() {
  const group = new THREE.Group();
  group.name = 'robot-arm';
  group.userData.kind = 'robot-arm';

  const baseParts = [
    cylinder(0.52, 0.56, 0.06, [0, 0.03, 0], P.metalDark, [0, 0, 0], 14),
    cylinder(0.48, 0.52, 0.16, [0, 0.1, 0], P.metalDark, [0, 0, 0], 12),
    cylinder(0.31, 0.38, 0.34, [0, 0.32, 0], P.body, [0, 0, 0], 12),
    torus(0.34, 0.035, [0, 0.49, 0], P.brass, [Math.PI / 2, 0, 0]),
    torus(0.4, 0.012, [0, 0.18, 0], P.metal, [Math.PI / 2, 0, 0]),
    box([0.58, 0.12, 0.52], [0, 0.52, 0], P.metal),
    box([0.16, 0.1, 0.02], [0.22, 0.32, 0.3], P.ivory)
  ];
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    baseParts.push(cylinder(
      0.022, 0.022, 0.03,
      [Math.cos(angle) * 0.44, 0.16, Math.sin(angle) * 0.44],
      P.metal, [0, 0, 0], 6
    ));
  }
  const body = createModelMesh(baseParts, 'body');
  group.add(body);

  const shoulder = new THREE.Group();
  shoulder.name = 'shoulder';
  shoulder.position.set(0, 0.58, 0);
  shoulder.rotation.z = -0.28;
  shoulder.add(createModelMesh([
    cylinder(0.2, 0.2, 0.34, [0, 0, 0], P.metal, [Math.PI / 2, 0, 0], 12),
    cylinder(0.12, 0.12, 0.05, [0, 0, 0.2], P.metal, [Math.PI / 2, 0, 0], 10),
    cylinder(0.12, 0.12, 0.05, [0, 0, -0.2], P.metal, [Math.PI / 2, 0, 0], 10),
    cylinder(0.05, 0.05, 0.02, [0, 0, 0.235], P.brass, [Math.PI / 2, 0, 0], 8),
    box([0.24, 0.82, 0.24], [0, 0.43, 0], P.ivory),
    box([0.08, 0.58, 0.28], [0.15, 0.42, 0], P.body),
    box([0.3, 0.22, 0.3], [-0.26, 0.12, -0.04], P.bodyDark),
    cylinder(0.05, 0.05, 0.18, [-0.26, 0.26, -0.04], P.metal, [0, 0, 0], 8),
    box([0.06, 0.34, 0.2], [0.14, 0.2, 0.1], P.metalDark),
    cylinder(0.035, 0.035, 0.62, [-0.15, 0.42, -0.05], P.cable, [0, 0, 0], 8)
  ], 'upper-arm'));
  group.add(shoulder);

  const elbow = new THREE.Group();
  elbow.name = 'elbow';
  elbow.position.set(0, 0.86, 0);
  elbow.rotation.z = 0.62;
  elbow.add(createModelMesh([
    cylinder(0.17, 0.17, 0.3, [0, 0, 0], P.metal, [Math.PI / 2, 0, 0], 12),
    cylinder(0.09, 0.09, 0.04, [0, 0, 0.17], P.metal, [Math.PI / 2, 0, 0], 10),
    cylinder(0.09, 0.09, 0.04, [0, 0, -0.17], P.metal, [Math.PI / 2, 0, 0], 10),
    box([0.19, 0.7, 0.2], [0, 0.37, 0], P.ivory),
    box([0.07, 0.5, 0.24], [-0.12, 0.36, 0], P.body),
    box([0.12, 0.3, 0.16], [-0.12, 0.1, -0.06], P.metalDark),
    cylinder(0.03, 0.03, 0.52, [0.13, 0.36, -0.04], P.cable, [0, 0, 0], 8)
  ], 'forearm'));
  shoulder.add(elbow);

  const wrist = new THREE.Group();
  wrist.name = 'wrist';
  wrist.userData.lodDetail = true;
  wrist.position.set(0, 0.74, 0);
  wrist.rotation.y = 0.2;
  wrist.add(createModelMesh([
    cylinder(0.13, 0.15, 0.2, [0, 0, 0], P.metal, [0, 0, 0], 10),
    cylinder(0.1, 0.1, 0.04, [0, 0.11, 0], P.brass, [0, 0, 0], 10),
    box([0.26, 0.16, 0.22], [0, 0.16, 0], P.bodyDark),
    box([0.06, 0.24, 0.08], [-0.1, 0.33, 0], P.metal),
    box([0.06, 0.24, 0.08], [0.1, 0.33, 0], P.metal),
    box([0.02, 0.22, 0.06], [-0.1, 0.3, 0.07], P.metalDark),
    box([0.02, 0.22, 0.06], [0.1, 0.3, 0.07], P.metalDark),
    box([0.12, 0.04, 0.05], [0, 0.42, 0.07], P.metalDark)
  ], 'gripper'));
  elbow.add(wrist);

  addStatusLight(group, [0, 0.74, 0.24], 0.9);
  group.userData.robot = { shoulder, elbow, wrist };
  return group;
}

export function createAgv() {
  const group = new THREE.Group();
  group.name = 'agv';
  group.userData.kind = 'agv';

  const body = createModelMesh([
    cbox([1.02, 0.22, 1.38], [0, 0.27, 0], P.metalDark, [0, 0, 0], 0.03),
    cbox([0.86, 0.26, 1.12], [0, 0.49, 0], P.body, [0, 0, 0], 0.03),
    cbox([0.94, 0.08, 1.2], [0, 0.66, 0], P.metal, [0, 0, 0], 0.02),
    box([0.7, 0.02, 0.9], [0, 0.71, 0], P.carbon),
    box([0.1, 0.04, 0.02], [-0.3, 0.42, 0.735], P.emissiveCyan),
    box([0.1, 0.04, 0.02], [0.3, 0.42, 0.735], P.emissiveCyan),
    box([0.9, 0.1, 0.12], [0, 0.34, 0.73], P.rubber),
    box([0.9, 0.1, 0.12], [0, 0.34, -0.73], P.rubber),
    box([0.66, 0.16, 0.06], [0, 0.48, 0.72], P.panel),
    cylinder(0.035, 0.035, 0.04, [-0.22, 0.49, 0.76], P.brass, [Math.PI / 2, 0, 0], 8),
    cylinder(0.035, 0.035, 0.04, [0.22, 0.49, 0.76], P.brass, [Math.PI / 2, 0, 0], 8),
    box([0.12, 0.14, 0.12], [-0.46, 0.2, 0.64], P.rubber),
    box([0.12, 0.14, 0.12], [0.46, 0.2, 0.64], P.rubber),
    box([0.12, 0.14, 0.12], [-0.46, 0.2, -0.64], P.rubber),
    box([0.12, 0.14, 0.12], [0.46, 0.2, -0.64], P.rubber),
    cylinder(0.07, 0.07, 0.12, [-0.55, 0.5, 0.3], P.metalDark, [0, 0, Math.PI / 2], 10),
    cylinder(0.07, 0.07, 0.12, [0.55, 0.5, 0.3], P.metalDark, [0, 0, Math.PI / 2], 10),
    cylinder(0.05, 0.05, 0.1, [-0.55, 0.5, -0.3], P.metalDark, [0, 0, Math.PI / 2], 8),
    cylinder(0.05, 0.05, 0.1, [0.55, 0.5, -0.3], P.metalDark, [0, 0, Math.PI / 2], 8),
    box([0.04, 0.03, 1.1], [-0.44, 0.72, 0], P.metal),
    box([0.04, 0.03, 1.1], [0.44, 0.72, 0], P.metal),
    box([0.2, 0.08, 0.02], [0, 0.34, -0.705], P.brass),
    box([0.58, 0.05, 0.04], [0, 0.58, 0.75], P.metalDark),
    cylinder(0.02, 0.02, 0.03, [-0.2, 0.58, 0.77], P.glass, [Math.PI / 2, 0, 0], 8),
    cylinder(0.02, 0.02, 0.03, [0.2, 0.58, 0.77], P.glass, [Math.PI / 2, 0, 0], 8),
    cylinder(0.012, 0.012, 0.36, [-0.36, 0.84, -0.42], P.metal, [0, 0, 0], 6),
    box([0.035, 0.035, 0.035], [-0.36, 1.03, -0.42], P.brass)
  ], 'body');
  group.add(body);

  const wheelGeometry = new THREE.CylinderGeometry(0.19, 0.19, 0.13, 12);
  const wheelMaterial = createModelMaterial({ vertexColors: false, color: P.rubber, roughness: 0.9, metalness: 0.05 });
  const wheels = new THREE.InstancedMesh(wheelGeometry, wheelMaterial, 4);
  wheels.name = 'wheels';
  wheels.castShadow = true;
  const dummy = new THREE.Object3D();
  let wheelIndex = 0;
  for (const x of [-0.53, 0.53]) {
    for (const z of [-0.44, 0.44]) {
      dummy.position.set(x, 0.2, z);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.updateMatrix();
      wheels.setMatrixAt(wheelIndex, dummy.matrix);
      wheelIndex += 1;
    }
  }
  wheels.instanceMatrix.needsUpdate = true;
  group.add(wheels);

  const cargo = createModelMesh([
    cbox([0.58, 0.36, 0.66], [0, 0.88, -0.05], P.ivory, [0, 0, 0], 0.03),
    box([0.62, 0.05, 0.7], [0, 1.08, -0.05], P.metal),
    box([0.06, 0.38, 0.7], [-0.18, 0.88, -0.05], P.brass),
    box([0.06, 0.38, 0.7], [0.18, 0.88, -0.05], P.brass)
  ], 'cargo');
  cargo.userData.lodDetail = true;
  group.add(cargo);

  const lidar = createModelMesh([
    cylinder(0.12, 0.15, 0.1, [0, 0.76, 0.42], P.bodyDark, [0, 0, 0], 10),
    cylinder(0.1, 0.1, 0.08, [0, 0.85, 0.42], P.glass, [0, 0, 0], 10)
  ], 'lidar');
  lidar.userData.lodDetail = true;
  group.add(lidar);
  addStatusLight(group, [0.34, 0.74, 0.48], 0.85);
  return group;
}

export function createGateway({ gmc = false } = {}) {
  const group = new THREE.Group();
  group.name = 'gateway';
  group.userData.kind = 'gateway';
  group.userData.gmc = gmc;

  const parts = [
    box([0.92, 0.14, 0.72], [0, 0.07, 0], P.metalDark),
    box([1.0, 0.035, 0.8], [0, 0.02, 0], P.metal),
    cbox([0.72, gmc ? 1.55 : 1.28, 0.56], [0, gmc ? 0.86 : 0.72, 0], P.body, [0, 0, 0], 0.03),
    box([0.78, 0.1, 0.62], [0, gmc ? 1.66 : 1.39, 0], P.metal),
    box([0.46, 0.32, 0.035], [0, gmc ? 1.18 : 0.98, 0.3], P.panel),
    box([0.34, 0.2, 0.02], [0, gmc ? 1.18 : 0.98, 0.325], P.glass),
    box([0.5, 0.16, 0.04], [0, 0.58, 0.3], P.ivory),
    box([0.78, 0.14, 0.62], [0, 0.22, 0], P.carbon),
    box([0.05, 0.02, 0.02], [-0.14, 0.62, 0.325], P.emissiveCyan),
    box([0.05, 0.02, 0.02], [0.0, 0.62, 0.325], P.emissiveAmber),
    box([0.36, 0.012, 0.012], [0, 0.75, 0.283], P.metalDark),
    box([0.36, 0.012, 0.012], [0, 0.82, 0.283], P.metalDark),
    box([0.36, 0.012, 0.012], [0, 0.89, 0.283], P.metalDark),
    box([0.02, 0.12, 0.02], [-0.38, 0.86, 0.24], P.metal),
    box([0.02, 0.12, 0.02], [0.38, 0.86, 0.24], P.metal),
    box([0.02, 0.26, 0.34], [-0.365, 0.6, 0], P.panel),
    box([0.02, 0.26, 0.34], [0.365, 0.6, 0], P.panel),
    cylinder(0.035, 0.035, 0.45, [0.24, gmc ? 1.92 : 1.64, -0.12], P.metal, [0, 0, 0], 8),
    torus(0.07, 0.01, [0.24, gmc ? 1.82 : 1.54, -0.12], P.brass, [Math.PI / 2, 0, 0], 16),
    cylinder(0.055, 0.055, 0.08, [0.24, gmc ? 2.16 : 1.88, -0.12], P.brass, [0, 0, 0], 8),
    box([0.06, 0.5, 0.42], [-0.39, 0.78, 0], P.metalDark),
    box([0.06, 0.5, 0.42], [0.39, 0.78, 0], P.metalDark),
    cylinder(0.05, 0.06, 0.08, [-0.44, 0.06, 0.3], P.metal, [0, 0, 0], 8),
    cylinder(0.05, 0.06, 0.08, [0.44, 0.06, 0.3], P.metal, [0, 0, 0], 8)
  ];
  if (gmc) {
    parts.push(
      torus(0.46, 0.035, [0, 1.7, 0], P.brass, [Math.PI / 2, 0, 0]),
      cylinder(0.3, 0.36, 0.12, [0, 0.2, 0], P.brass, [0, 0, 0], 12),
      box([0.56, 0.18, 0.02], [0, 0.42, 0.292], P.panel),
      box([0.56, 0.018, 0.014], [0, 0.47, 0.3], P.metal),
      box([0.56, 0.018, 0.014], [0, 0.37, 0.3], P.metal),
      cylinder(0.02, 0.02, 0.9, [-0.44, 1.5, -0.2], P.metal, [0, 0, 0], 6),
      torus(0.11, 0.012, [-0.44, 1.93, -0.2], P.brass, [Math.PI / 2, 0, 0], 20)
    );
  }
  const body = createModelMesh(parts, 'body');
  group.add(body);
  addStatusLight(group, [0.24, gmc ? 2.24 : 1.96, -0.12], gmc ? 1.35 : 1);
  return group;
}

export function createSensorCabinet() {
  const group = new THREE.Group();
  group.name = 'sensor-cabinet';
  group.userData.kind = 'sensor-cabinet';

  const body = createModelMesh([
    cbox([0.62, 0.1, 0.5], [0, 0.05, 0], P.metalDark, [0, 0, 0], 0.015),
    cbox([0.52, 1.18, 0.3], [0, 0.68, -0.05], P.body, [0, 0, 0], 0.02),
    box([0.44, 1.0, 0.02], [0, 0.7, -0.19], P.bodyDark),
    box([0.36, 0.22, 0.02], [0, 0.45, 0.06], P.carbon),
    box([0.36, 0.22, 0.02], [0, 0.75, 0.06], P.carbon),
    box([0.36, 0.22, 0.02], [0, 1.05, 0.06], P.carbon),
    box([0.05, 0.02, 0.02], [-0.1, 0.47, 0.075], P.emissiveCyan),
    box([0.05, 0.02, 0.02], [0.08, 0.77, 0.075], P.emissiveAmber),
    box([0.05, 0.02, 0.02], [-0.02, 1.07, 0.075], P.emissiveCyan),
    box([0.03, 1.0, 0.1], [-0.235, 0.7, 0.06], P.metalDark),
    box([0.03, 1.0, 0.1], [0.235, 0.7, 0.06], P.metalDark),
    box([0.46, 1.02, 0.018], [0, 0.7, 0.135], P.glass),
    box([0.04, 0.12, 0.03], [0.19, 0.7, 0.155], P.metal),
    cylinder(0.012, 0.012, 0.09, [0.245, 0.45, 0.11], P.metal, [0, 0, 0], 6),
    cylinder(0.012, 0.012, 0.09, [0.245, 0.9, 0.11], P.metal, [0, 0, 0], 6),
    box([0.18, 0.05, 0.012], [0.13, 0.84, 0.15], P.ivory),
    cylinder(0.045, 0.045, 0.34, [-0.16, 1.48, -0.08], P.metal, [0, 0, 0], 8),
    cylinder(0.025, 0.025, 0.16, [-0.16, 1.72, -0.08], P.brass, [0, 0, 0], 8),
    cylinder(0.04, 0.05, 0.06, [0.12, 0.08, 0.2], P.metalDark, [Math.PI / 2, 0, 0], 8),
    cylinder(0.04, 0.05, 0.06, [-0.12, 0.08, 0.2], P.metalDark, [Math.PI / 2, 0, 0], 8),
    box([0.012, 0.02, 0.3], [-0.262, 0.5, -0.05], P.panel),
    box([0.012, 0.02, 0.3], [-0.262, 0.58, -0.05], P.panel),
    box([0.012, 0.02, 0.3], [-0.262, 0.66, -0.05], P.panel),
    box([0.012, 0.02, 0.3], [0.262, 0.5, -0.05], P.panel),
    box([0.012, 0.02, 0.3], [0.262, 0.58, -0.05], P.panel),
    box([0.012, 0.02, 0.3], [0.262, 0.66, -0.05], P.panel),
    box([0.2, 0.06, 0.16], [-0.1, 1.3, -0.04], P.metalDark),
    cylinder(0.02, 0.02, 0.9, [-0.2, 0.9, -0.22], P.cable, [0.1, 0, 0], 6),
    cylinder(0.035, 0.045, 0.05, [-0.24, 0.025, -0.16], P.metalDark, [0, 0, 0], 8),
    cylinder(0.035, 0.045, 0.05, [0.24, 0.025, -0.16], P.metalDark, [0, 0, 0], 8),
    cylinder(0.035, 0.045, 0.06, [0.16, 1.31, -0.04], P.ceramic, [0, 0, 0], 10)
  ], 'body');
  group.add(body);
  addStatusLight(group, [-0.16, 1.82, -0.08], 0.8);
  return group;
}

export function createSensor() {
  const group = new THREE.Group();
  group.name = 'sensor';
  group.userData.kind = 'sensor';

  const body = createModelMesh([
    box([0.42, 0.08, 0.34], [0, 0.04, 0], P.metalDark),
    box([0.5, 0.018, 0.4], [0, 0.012, 0], P.metalDark),
    box([0.3, 0.28, 0.24], [0, 0.22, 0], P.body),
    cylinder(0.08, 0.1, 0.34, [0, 0.5, 0], P.metal, [0, 0, 0], 10),
    cylinder(0.11, 0.11, 0.08, [0, 0.7, 0], P.brass, [0, 0, 0], 10),
    cylinder(0.16, 0.16, 0.018, [0, 0.775, 0], P.metalDark, [0.12, 0, 0], 12),
    cylinder(0.025, 0.025, 0.32, [0.16, 0.24, -0.08], P.cable, [0, 0, -0.18], 8),
    box([0.16, 0.1, 0.02], [0, 0.24, 0.13], P.glass),
    box([0.03, 0.2, 0.03], [-0.13, 0.28, 0.02], P.metal),
    box([0.03, 0.2, 0.03], [0.13, 0.28, 0.02], P.metal),
    box([0.3, 0.025, 0.04], [0, 0.185, 0.02], P.metal),
    cylinder(0.04, 0.05, 0.06, [0.1, 0.06, 0.12], P.metalDark, [Math.PI / 2, 0, 0], 8)
  ], 'body');
  group.add(body);
  addStatusLight(group, [0.1, 0.4, 0.12], 0.65);
  return group;
}

const FACTORIES = {
  cnc: createMachineCell,
  'robot-arm': createRobotArm,
  agv: createAgv,
  gateway: createGateway,
  'sensor-cabinet': createSensorCabinet,
  sensor: createSensor
};

const DOMAIN_PERIODS = [5.8, 5.0, 4.2, 3.4, 2.8];
const AGV_PATH_PERIOD = 18;
const INJECTION_COUNT = 20;
const INJECTION_DURATION = 2.6;
const INJECTION_STAGGER = 0.035;
const TAU = Math.PI * 2;

function createAssetByKind(kind, asset) {
  if (kind === 'gateway') return createGateway({ gmc: asset?.role === 'gmc' });
  const factory = FACTORIES[kind];
  if (!factory) throw new RangeError(`Unsupported IIoT asset kind: ${kind}`);
  return factory();
}

const CONVEYOR = { span: 30, z: 3.5, pallets: 9 };
const FACTORY = { halfX: 19, halfZ: 13 };

function createConveyor() {
  const group = new THREE.Group();
  group.name = 'conveyor';
  const parts = [
    box([CONVEYOR.span, 0.12, 1.25], [0, 0.06, CONVEYOR.z], P.bodyDark),
    box([CONVEYOR.span, 0.04, 1.06], [0, 0.13, CONVEYOR.z], P.metalDark),
    box([CONVEYOR.span, 0.11, 0.06], [0, 0.14, CONVEYOR.z - 0.64], P.metal),
    box([CONVEYOR.span, 0.11, 0.06], [0, 0.14, CONVEYOR.z + 0.64], P.metal)
  ];
  for (let x = -CONVEYOR.span / 2; x <= CONVEYOR.span / 2; x += 0.7) {
    parts.push(box([0.08, 0.03, 1.12], [x, 0.15, CONVEYOR.z], P.metal));
  }
  for (let x = -CONVEYOR.span / 2; x <= CONVEYOR.span / 2; x += 3.5) {
    for (const z of [CONVEYOR.z - 0.52, CONVEYOR.z + 0.52]) {
      parts.push(box([0.1, 0.55, 0.1], [x, -0.17, z], P.metalDark));
    }
  }
  for (const x of [-12, 0, 12]) {
    parts.push(
      box([1.1, 0.06, 1.9], [x, 0.11, CONVEYOR.z], P.ivory),
      box([0.08, 0.03, 1.9], [x - 0.5, 0.16, CONVEYOR.z], P.brass)
    );
  }

  const pallet = new THREE.InstancedMesh(
    mergeModelParts([
      box([0.82, 0.08, 0.66], [0, 0.04, 0], P.metalDark),
      box([0.58, 0.38, 0.5], [0, 0.27, 0], P.ivory),
      box([0.62, 0.04, 0.54], [0, 0.48, 0], P.metal),
      box([0.08, 0.3, 0.52], [-0.22, 0.27, 0], P.brass)
    ]),
    createModelMaterial({ roughness: 0.65, metalness: 0.2 }),
    CONVEYOR.pallets
  );
  pallet.name = 'conveyor-pallets';
  pallet.userData.span = CONVEYOR.span;
  pallet.userData.z = CONVEYOR.z;
  pallet.castShadow = true;
  pallet.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pallet.frustumCulled = false;
  group.add(createModelMesh(parts, 'conveyor-frame'), pallet);
  return group;
}

function appendRectFence(parts, center) {
  const halfX = 3.7;
  const halfZ = 3.5;
  const front = center.z + halfZ;
  const back = center.z - halfZ;
  const left = center.x - halfX;
  const right = center.x + halfX;
  const segments = [
    [[left, back], [right, back]],
    [[left, back], [left, front]],
    [[right, back], [right, front]],
    [[left, front], [center.x - 0.9, front]],
    [[center.x + 0.9, front], [right, front]]
  ];
  for (const [[x1, z1], [x2, z2]] of segments) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    const yaw = -Math.atan2(dx, dz);
    const midX = (x1 + x2) / 2;
    const midZ = (z1 + z2) / 2;
    for (const height of [0.48, 0.92]) {
      parts.push(box([0.035, 0.035, length], [midX, height, midZ], P.metalDark, [0, yaw, 0]));
    }
    const posts = Math.max(1, Math.ceil(length / 1.75));
    for (let index = 0; index <= posts; index += 1) {
      const ratio = index / posts;
      parts.push(
        box([0.055, 1.02, 0.055], [x1 + dx * ratio, 0.51, z1 + dz * ratio], P.metal),
        box([0.09, 0.055, 0.09], [x1 + dx * ratio, 1.04, z1 + dz * ratio], P.brass)
      );
    }
  }
}

function appendSensorMast(parts, x, z, yaw = 0) {
  parts.push(
    cylinder(0.09, 0.12, 0.12, [x, 0.06, z], P.metalDark, [0, 0, 0], 8),
    cylinder(0.035, 0.045, 1.28, [x, 0.7, z], P.metal, [0, 0, 0], 8),
    box([0.42, 0.07, 0.16], [x, 1.36, z], P.ivory, [0, yaw, 0]),
    box([0.09, 0.1, 0.09], [x - Math.sin(yaw) * 0.12, 1.42, z - Math.cos(yaw) * 0.12], P.glass, [0, yaw, 0]),
    box([0.09, 0.1, 0.09], [x, 1.42, z], P.glass, [0, yaw, 0]),
    box([0.09, 0.1, 0.09], [x + Math.sin(yaw) * 0.12, 1.42, z + Math.cos(yaw) * 0.12], P.glass, [0, yaw, 0])
  );
}

function createFactoryEnvironment(definition) {
  const group = new THREE.Group();
  group.name = 'factory-environment';
  const fixtureParts = [];
  const parts = [
    box([FACTORY.halfX * 2, 0.24, FACTORY.halfZ * 2], [0, -0.13, 0], 0x081615),
    box([FACTORY.halfX * 2, 0.05, 0.12], [0, 0.02, -FACTORY.halfZ], P.metalDark),
    box([FACTORY.halfX * 2, 0.05, 0.12], [0, 0.02, FACTORY.halfZ], P.metalDark),
    box([0.12, 0.05, FACTORY.halfZ * 2], [-FACTORY.halfX, 0.02, 0], P.metalDark),
    box([0.12, 0.05, FACTORY.halfZ * 2], [FACTORY.halfX, 0.02, 0], P.metalDark)
  ];

  for (const z of [-2.4, 2.4]) {
    parts.push(box([FACTORY.halfX * 2 - 2, 0.012, 0.05], [0, 0.015, z], P.metal));
  }
  for (let x = -17; x <= 17; x += 2.4) {
    parts.push(box([0.9, 0.012, 0.055], [x, 0.018, 0], x % 4.8 === 0 ? P.brass : P.metalDark));
  }

  const wallHeight = 5;
  parts.push(
    box([FACTORY.halfX * 2, wallHeight, 0.24], [0, wallHeight / 2, -13.15], 0x0d1c1a),
    box([0.24, wallHeight, FACTORY.halfZ * 2], [-19.15, wallHeight / 2, 0], 0x0d1c1a),
    box([0.24, wallHeight, FACTORY.halfZ * 2], [19.15, wallHeight / 2, 0], 0x0d1c1a)
  );
  for (const x of [-15, -9, -3, 3, 9, 15]) {
    parts.push(box([4.2, 0.8, 0.04], [x, 3.7, -13.0], P.glass));
  }
  for (const x of [-18.8, -9.4, 0, 9.4, 18.8]) {
    parts.push(box([0.34, wallHeight, 0.34], [x, wallHeight / 2, -12.8], P.metalDark));
  }

  for (const z of [-9, -3, 3, 9]) {
    parts.push(box([FACTORY.halfX * 2 - 1, 0.12, 0.12], [0, 5.3, z], P.metalDark));
    for (const x of [-14, -7, 0, 7, 14]) {
      parts.push(box([1.8, 0.05, 0.24], [x, 5.12, z], 0x93a19a));
    }
  }

  parts.push(
    box([4.6, 0.06, 3.3], [0, 0.02, 0], P.bodyDark),
    box([4.7, 0.02, 0.06], [0, 0.06, 1.65], P.brass),
    box([4.7, 0.02, 0.06], [0, 0.06, -1.65], P.brass),
    box([0.06, 0.02, 3.3], [2.35, 0.06, 0], P.brass),
    box([0.06, 0.02, 3.3], [-2.35, 0.06, 0], P.brass)
  );

  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const members = definition.scene.assets.filter((asset) => asset.domain === domain && asset.role !== 'gmc');
    if (members.length === 0) continue;
    const center = members.reduce((sum, asset) => sum.add(new THREE.Vector3(...asset.position)), new THREE.Vector3())
      .multiplyScalar(1 / members.length);
    const minX = Math.min(...members.map((asset) => asset.position[0]));
    const maxX = Math.max(...members.map((asset) => asset.position[0]));
    const minZ = Math.min(...members.map((asset) => asset.position[2]));
    const maxZ = Math.max(...members.map((asset) => asset.position[2]));
    const color = new THREE.Color(definition.theme.domainColors[domain] || P.brass).getHex();
    const x0 = minX - 1.3;
    const x1 = maxX + 1.3;
    const z0 = minZ - 1.2;
    const z1 = maxZ + 1.2;
    parts.push(
      box([x1 - x0, 0.012, 0.055], [(x0 + x1) / 2, 0.012, z0], color),
      box([x1 - x0, 0.012, 0.055], [(x0 + x1) / 2, 0.012, z1], color),
      box([0.055, 0.012, z1 - z0], [x0, 0.012, (z0 + z1) / 2], color),
      box([0.055, 0.012, z1 - z0], [x1, 0.012, (z0 + z1) / 2], color)
    );
    for (const asset of members) {
      parts.push(box(
        [1.85 * asset.scale, 0.025, 1.55 * asset.scale],
        [asset.position[0], 0.005, asset.position[2]],
        P.bodyDark,
        [0, asset.rotation[1], 0]
      ));
    }
    const towardAisle = center.z < 0 ? 1 : -1;
    const mastZ = center.z < 0 ? maxZ + 1.6 : minZ - 1.6;
    appendSensorMast(fixtureParts, center.x, mastZ, towardAisle > 0 ? 0 : Math.PI);
    if (domain === 1) appendRectFence(fixtureParts, center);
  }

  // rear mezzanine catwalk, ceiling cable trays and a duct run for depth
  parts.push(
    box([36, 0.12, 1.5], [0, 2.5, -11.6], P.metalDark),
    box([36, 0.05, 0.06], [0, 2.57, -10.9], P.metal),
    box([36, 0.05, 0.06], [0, 2.57, -12.3], P.metal)
  );
  for (const x of [-16, -8, 0, 8, 16]) {
    parts.push(box([0.16, 2.5, 0.16], [x, 1.25, -11.6], P.metalDark));
  }
  for (let x = -17; x <= 17; x += 2.2) {
    parts.push(box([0.05, 0.9, 0.05], [x, 3.05, -10.9], P.metal));
  }
  parts.push(
    box([36, 0.045, 0.045], [0, 3.48, -10.9], P.metal),
    box([36, 0.025, 0.025], [0, 3.2, -10.9], P.metalDark),
    box([36, 0.02, 0.05], [0, 2.58, -10.86], P.brass)
  );
  for (const x of [-14, -7, 0, 7, 14]) {
    parts.push(box([0.6, 0.05, 0.12], [x, 2.36, -10.95], P.ivory));
  }
  for (const z of [-9.6, 9.6]) {
    parts.push(
      box([34, 0.05, 0.44], [0, 4.55, z], P.metalDark),
      box([34, 0.1, 0.03], [0, 4.6, z - 0.22], P.metal),
      box([34, 0.1, 0.03], [0, 4.6, z + 0.22], P.metal)
    );
    for (const x of [-15, -9, -3, 3, 9, 15]) {
      parts.push(box([0.03, 0.68, 0.03], [x, 4.92, z], P.metalDark));
    }
  }
  parts.push(cylinder(0.24, 0.24, 34, [0, 4.35, -10.7], P.metalDark, [0, 0, Math.PI / 2], 12));
  for (const x of [-12, -4, 4, 12]) {
    parts.push(torus(0.27, 0.028, [x, 4.35, -10.7], P.metal, [0, Math.PI / 2, 0], 16));
  }

  // human-scale props: stairs, extinguisher cabinets, HMI stands, carts, reels, bollards
  for (let step = 0; step < 10; step += 1) {
    fixtureParts.push(box(
      [1.0, 0.05, 0.34],
      [-17.4, 2.5 - step * 0.25, -10.75 + step * 0.35],
      P.metalDark
    ));
  }
  fixtureParts.push(
    box([0.05, 0.05, 4.0], [-17.95, 1.35, -9.1], P.metal, [0.6, 0, 0]),
    box([0.05, 0.05, 4.0], [-16.85, 1.35, -9.1], P.metal, [0.6, 0, 0]),
    box([0.06, 2.7, 0.06], [-17.4, 1.35, -7.2], P.metalDark)
  );
  for (const x of [-13, -6.5, 0, 6.5, 13]) {
    fixtureParts.push(
      box([0.36, 0.56, 0.12], [x, 1.15, -12.95], P.warning),
      box([0.26, 0.42, 0.02], [x, 1.15, -12.88], P.panel),
      cylinder(0.03, 0.03, 0.1, [x, 0.78, -12.9], P.metalDark, [0, 0, 0], 8)
    );
  }
  for (const [x, z] of [[-12, -2.9], [0, -2.9], [12, -2.9]]) {
    fixtureParts.push(
      cylinder(0.05, 0.07, 1.05, [x, 0.52, z], P.metalDark, [0, 0, 0], 8),
      cylinder(0.16, 0.2, 0.05, [x, 0.03, z], P.metal, [0, 0, 0], 10),
      box([0.46, 0.3, 0.05], [x, 1.12, z], P.ivory, [-0.35, 0, 0]),
      box([0.36, 0.2, 0.02], [x, 1.13, z + 0.03], P.panel, [-0.35, 0, 0]),
      box([0.04, 0.02, 0.02], [x + 0.12, 1.0, z + 0.05], P.emissiveCyan)
    );
  }
  for (const [x, z] of [[-6.2, -2.6], [5.6, 2.2]]) {
    fixtureParts.push(
      cbox([0.72, 0.42, 0.46], [x, 0.46, z], P.ivory, [0, 0, 0], 0.02),
      box([0.76, 0.04, 0.5], [x, 0.7, z], P.metal),
      box([0.04, 0.36, 0.04], [x + 0.34, 0.86, z], P.metalDark),
      box([0.04, 0.04, 0.44], [x + 0.34, 1.02, z], P.metalDark),
      cylinder(0.06, 0.06, 0.05, [x - 0.26, 0.06, z + 0.16], P.rubber, [Math.PI / 2, 0, 0], 8),
      cylinder(0.06, 0.06, 0.05, [x + 0.26, 0.06, z + 0.16], P.rubber, [Math.PI / 2, 0, 0], 8),
      cylinder(0.06, 0.06, 0.05, [x - 0.26, 0.06, z - 0.16], P.rubber, [Math.PI / 2, 0, 0], 8),
      cylinder(0.06, 0.06, 0.05, [x + 0.26, 0.06, z - 0.16], P.rubber, [Math.PI / 2, 0, 0], 8)
    );
  }
  for (const [x, z] of [[15.8, -9.6], [-16.2, 9.4]]) {
    fixtureParts.push(
      cylinder(0.42, 0.42, 0.5, [x, 0.46, z], P.cable, [0, 0, Math.PI / 2], 14),
      cylinder(0.56, 0.56, 0.05, [x - 0.27, 0.46, z], P.metalDark, [0, 0, Math.PI / 2], 16),
      cylinder(0.56, 0.56, 0.05, [x + 0.27, 0.46, z], P.metalDark, [0, 0, Math.PI / 2], 16)
    );
  }
  for (const x of [-15.6, 15.6]) {
    for (const z of [2.6, 4.4]) {
      fixtureParts.push(
        cylinder(0.09, 0.09, 0.9, [x, 0.45, z], P.warning, [0, 0, 0], 10),
        cylinder(0.11, 0.11, 0.04, [x, 0.9, z], P.metalDark, [0, 0, 0], 10)
      );
    }
  }

  group.add(
    createModelMesh(parts, 'factory-floor', { roughness: 0.46, metalness: 0.12, envMapIntensity: 0.75, flatShading: false }),
    createModelMesh(fixtureParts, 'factory-fixtures')
  );
  group.add(createConveyor());
  const grid = new THREE.GridHelper(40, 40, 0x2a4a47, 0x18302f);
  grid.name = 'factory-grid';
  grid.scale.z = 0.66;
  grid.position.y = 0.002;
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  grid.material.depthWrite = false;
  group.add(grid);
  return group;
}

function createStatusLights(root, definition, assetObjects) {
  const geometry = new THREE.SphereGeometry(0.075, 8, 6);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, definition.scene.assets.length);
  mesh.name = 'status-lights';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const bindings = definition.scene.assets.map((asset, index) => {
    const object = assetObjects.get(asset.id);
    const marker = object.getObjectByName('status-light');
    return {
      asset,
      marker,
      index,
      phase: (index * 0.37) % 1,
      baseColor: new THREE.Color(definition.theme.domainColors[asset.domain % definition.theme.domainColors.length])
    };
  });
  root.add(mesh);
  return { mesh, bindings };
}

const lightPosition = new THREE.Vector3();
const lightScale = new THREE.Vector3();
const lightDummy = new THREE.Object3D();
const lightColor = new THREE.Color();

function updateStatusLights(root, mesh, bindings, time, targetId) {
  root.updateMatrixWorld(true);
  const inverseRoot = root.matrixWorld.clone().invert();
  for (const binding of bindings) {
    binding.marker.getWorldPosition(lightPosition);
    lightPosition.applyMatrix4(inverseRoot);
    binding.marker.getWorldScale(lightScale);
    const period = DOMAIN_PERIODS[binding.asset.domain % DOMAIN_PERIODS.length];
    const pulse = 0.5 + 0.5 * Math.cos((time / period) * TAU + binding.phase * TAU);
    const targeted = binding.asset.id === targetId;
    lightDummy.position.copy(lightPosition);
    lightDummy.scale.setScalar(lightScale.x * (0.78 + pulse * 0.35) * (targeted ? 1.35 : 1));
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

function updateRobots(robots, time) {
  for (const { object, phase } of robots) {
    const { shoulder, elbow, wrist } = object.userData.robot;
    shoulder.rotation.z = -0.28 + (Math.sin(time * 0.75 + phase) - Math.sin(phase)) * 0.32;
    elbow.rotation.z = 0.62 + (Math.sin(time * 1.05 + phase + 1.1) - Math.sin(phase + 1.1)) * 0.38;
    wrist.rotation.y = 0.2 + (Math.sin(time * 1.3 + phase + 2.2) - Math.sin(phase + 2.2)) * 0.55;
  }
}

function updateAgvs(agvs, time) {
  const pathAngle = (time / AGV_PATH_PERIOD) * TAU;
  for (const { object, center, rotationOffset, phase } of agvs) {
    const angle = pathAngle + phase;
    const radiusX = 0.72;
    const radiusZ = 0.52;
    object.position.set(
      center.x + Math.cos(angle) * radiusX,
      center.y,
      center.z + Math.sin(angle) * radiusZ
    );
    object.rotation.y = Math.atan2(-Math.sin(angle) * radiusX, Math.cos(angle) * radiusZ) + rotationOffset;
  }
}

function createArrivalDemo(definition) {
  const group = new THREE.Group();
  group.name = 'arrival-demo';
  group.visible = false;

  const markers = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    INJECTION_COUNT
  );
  markers.name = 'arrival-markers';
  markers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  markers.frustumCulled = false;

  const linkGeometry = new THREE.BufferGeometry();
  linkGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(INJECTION_COUNT * 6), 3));
  linkGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(INJECTION_COUNT * 6), 3));
  const links = new THREE.LineSegments(
    linkGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  links.name = 'arrival-links';
  links.frustumCulled = false;

  const targets = Array.from({ length: INJECTION_COUNT }, (_, index) => {
    const domain = index % 2 === 0 ? 1 : 3;
    const members = definition.scene.assets.filter((asset) => (
      asset.domain === domain && asset.role !== 'gmc' && asset.role !== 'noise'
    ));
    const asset = members[index % members.length];
    const head = members.find((member) => member.role === 'ch') || members[0];
    const angle = (index / INJECTION_COUNT) * TAU;
    const color = new THREE.Color(definition.theme.domainColors[domain] || P.brass);
    markers.setColorAt(index, color);
    for (let vertex = 0; vertex < 2; vertex += 1) {
      links.geometry.attributes.color.setXYZ(index * 2 + vertex, color.r, color.g, color.b);
    }
    return {
      asset,
      head,
      start: new THREE.Vector3(Math.cos(angle) * 8.15, 1.25 + (index % 3) * 0.18, Math.sin(angle) * 8.15)
    };
  });
  if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
  links.geometry.attributes.color.needsUpdate = true;
  group.add(markers, links);
  return { group, markers, links, targets, elapsed: 0, active: false };
}

const arrivalDummy = new THREE.Object3D();
const arrivalPosition = new THREE.Vector3();
const arrivalTarget = new THREE.Vector3();
const arrivalHead = new THREE.Vector3();

function updateArrivalDemo(demo, delta, assetObjects) {
  if (!demo?.active) return;
  demo.elapsed += Math.max(0, delta);
  let complete = true;

  demo.targets.forEach((target, index) => {
    const progress = THREE.MathUtils.clamp(
      (demo.elapsed - index * INJECTION_STAGGER) / INJECTION_DURATION,
      0,
      1
    );
    if (progress < 1) complete = false;
    const eased = 1 - (1 - progress) ** 3;
    const targetObject = assetObjects.get(target.asset.id);
    const headObject = assetObjects.get(target.head.id);
    arrivalTarget.copy(targetObject.position);
    arrivalTarget.y += 0.42;
    arrivalPosition.lerpVectors(target.start, arrivalTarget, eased);
    arrivalPosition.y += Math.sin(progress * Math.PI) * 0.55;

    arrivalDummy.position.copy(arrivalPosition);
    arrivalDummy.rotation.set(demo.elapsed * 1.8 + index, demo.elapsed * 1.2, index * 0.7);
    arrivalDummy.scale.setScalar(0.75 + Math.sin(progress * Math.PI) * 0.65);
    arrivalDummy.updateMatrix();
    demo.markers.setMatrixAt(index, arrivalDummy.matrix);

    arrivalHead.copy(headObject.position);
    arrivalHead.y += 0.14;
    const position = demo.links.geometry.attributes.position;
    position.setXYZ(index * 2, arrivalHead.x, arrivalHead.y, arrivalHead.z);
    position.setXYZ(index * 2 + 1, arrivalPosition.x, arrivalPosition.y, arrivalPosition.z);
  });

  demo.markers.instanceMatrix.needsUpdate = true;
  demo.links.geometry.attributes.position.needsUpdate = true;
  if (complete) {
    demo.active = false;
    demo.group.visible = false;
  }
}

const conveyorDummy = new THREE.Object3D();
const jointRootInverse = new THREE.Matrix4();
const jointWorldMatrix = new THREE.Matrix4();

function createRobotJointRings(robots, definition) {
  const joints = [];
  for (const robot of robots) {
    const parts = robot.object.userData.robot;
    if (!parts) continue;
    const domain = robot.object.userData.domain ?? 0;
    for (const [key, scale] of [['shoulder', 1.12], ['elbow', 1], ['wrist', 0.78]]) {
      const joint = parts[key];
      if (!joint) continue;
      const isWrist = key === 'wrist';
      const rotation = isWrist
        ? new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
        : new THREE.Quaternion();
      const offset = isWrist
        ? new THREE.Vector3(0, 0.11, 0)
        : new THREE.Vector3(0, 0, key === 'shoulder' ? 0.19 : 0.16);
      joints.push({
        joint,
        domain,
        local: new THREE.Matrix4().compose(
          offset,
          rotation,
          new THREE.Vector3(scale, scale, scale)
        )
      });
    }
  }
  if (joints.length === 0) return null;
  const mesh = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.2, 0.011, 4, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    joints.length
  );
  mesh.name = 'robot-joint-rings';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const white = new THREE.Color(0xffffff);
  joints.forEach((item, index) => {
    item.index = index;
    const color = new THREE.Color(definition.theme.domainColors[item.domain % definition.theme.domainColors.length] || '#9fe8ff');
    mesh.setColorAt(index, color.lerp(white, 0.3));
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { mesh, joints };
}

function updateRobotJointRings(root, rings, time) {
  if (!rings) return;
  root.updateMatrixWorld(true);
  jointRootInverse.copy(root.matrixWorld).invert();
  for (const item of rings.joints) {
    jointWorldMatrix.multiplyMatrices(jointRootInverse, item.joint.matrixWorld);
    jointWorldMatrix.multiply(item.local);
    rings.mesh.setMatrixAt(item.index, jointWorldMatrix);
  }
  rings.mesh.instanceMatrix.needsUpdate = true;
  rings.mesh.material.opacity = 0.42 + (0.5 + 0.5 * Math.sin(time * 2.1)) * 0.24;
}

function updateConveyor(mesh, time) {
  if (!mesh) return;
  const span = mesh.userData.span ?? CONVEYOR.span;
  const z = mesh.userData.z ?? CONVEYOR.z;
  for (let index = 0; index < mesh.count; index += 1) {
    const progress = ((time * 0.45 + (index / mesh.count) * span) % span);
    conveyorDummy.position.set(-span / 2 + progress, 0.14, z);
    conveyorDummy.rotation.set(0, 0, 0);
    conveyorDummy.updateMatrix();
    mesh.setMatrixAt(index, conveyorDummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function createConveyorLightFlow() {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.36, 0.014, 0.06),
    new THREE.MeshBasicMaterial({
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    22
  );
  mesh.name = 'conveyor-light-flow';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

function updateConveyorLightFlow(mesh, time) {
  if (!mesh) return;
  const span = CONVEYOR.span;
  for (let index = 0; index < mesh.count; index += 1) {
    const progress = ((time * 2.2 + (index / mesh.count) * span) % span);
    conveyorDummy.position.set(
      -span / 2 + progress,
      0.168,
      CONVEYOR.z + (index % 2 === 0 ? -0.34 : 0.34)
    );
    conveyorDummy.rotation.set(0, 0, 0);
    conveyorDummy.updateMatrix();
    mesh.setMatrixAt(index, conveyorDummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

export function buildIIoTScene(context, definition = context.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('buildIIoTScene requires a scenario definition');
  }

  const root = new THREE.Group();
  root.name = 'iiot-scene';
  const assetObjects = new Map();
  const hitTargets = [];
  const robots = [];
  const agvs = [];

  for (const asset of definition.scene.assets) {
    const object = createAssetByKind(asset.kind, asset);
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

    if (asset.kind === 'robot-arm') robots.push({ object, phase: robots.length * 0.83 });
    if (asset.kind === 'agv') {
      const phase = (asset.domain % 5) * 0.9;
      const radiusX = 0.72;
      const radiusZ = 0.52;
      const center = object.position.clone().sub(new THREE.Vector3(
        Math.cos(phase) * radiusX,
        0,
        Math.sin(phase) * radiusZ
      ));
      const tangent = Math.atan2(-Math.sin(phase) * radiusX, Math.cos(phase) * radiusZ);
      agvs.push({ object, center, rotationOffset: object.rotation.y - tangent, phase });
    }
  }

  context.assetObjects = assetObjects;
  for (const asset of definition.scene.assets) {
    if (asset.kind !== 'sensor' && asset.kind !== 'sensor-cabinet') continue;
    assetObjects.get(asset.id)?.traverse((object) => {
      if (object.isMesh) object.castShadow = false;
    });
  }
  const environment = createFactoryEnvironment(definition);
  environment.traverse((object) => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    if (object.name.startsWith('factory-floor')) object.castShadow = false;
  });
  root.add(environment);
  const conveyorPallets = root.getObjectByName('conveyor-pallets');
  const overlay = createNetworkOverlay(context, definition);
  hitTargets.push(...overlay.pickTargets);
  const domainRings = overlay.root.getObjectByName('domain-rings');
  if (domainRings) domainRings.visible = false;
  root.add(overlay.root);
  const instrumentation = createInstrumentation(context, definition);
  root.add(instrumentation.root);
  const robotJointRings = createRobotJointRings(robots, definition);
  if (robotJointRings) root.add(robotJointRings.mesh);
  const conveyorLightFlow = createConveyorLightFlow();
  environment.add(conveyorLightFlow);
  const shafts = new THREE.Group();
  shafts.name = 'light-shafts';
  for (const x of [-12, 0, 12]) {
    for (const z of [-9, 3]) {
      const shaft = createLightShaft({ radiusTop: 0.6, radiusBottom: 2.6, height: 5, opacity: 0.032 });
      shaft.position.set(x, 5.12, z);
      shafts.add(shaft);
    }
  }
  environment.add(shafts);
  environment.add(createAccentLight({ color: 0xffb070, intensity: 14, distance: 22, position: [0, 2.2, 3.4] }));
  const { mesh: statusLights, bindings: lightBindings } = createStatusLights(root, definition, assetObjects);

  const defaultStateTarget = definition.scene.assets.find((asset) => asset.role === 'cm' && assetObjects.has(asset.id))
    || definition.scene.assets.find((asset) => assetObjects.has(asset.id));
  const lodDetails = [];
  root.traverse((object) => {
    if (object.userData.lodDetail) lodDetails.push(object);
  });
  let quality = 'desktop';
  let actId = 'hero';
  let twinMode = 'fusion';
  let spaceVisible = true;
  let selectedAssetId = null;
  let stateTarget = null;
  let stateTargetId = null;
  let stateTargetRuntimeState = null;
  let stateElapsed = 0;
  let animationTime = 0;
  let arrivalDemo = null;
  let disposed = false;

  function resolveStateTarget() {
    const selected = definition.scene.assets.find((asset) => (
      asset.id === selectedAssetId && asset.visible !== false && assetObjects.has(asset.id)
    ));
    return selected || defaultStateTarget || null;
  }

  function setTargetRuntimeState(state) {
    if (!stateTarget || stateTargetRuntimeState === state) return;
    context.setAssetState?.(stateTarget.id, state);
    stateTargetRuntimeState = state;
  }

  function restoreTargetState() {
    if (!stateTarget) return;
    context.setAssetState?.(stateTarget.id, 'normal');
    stateTargetRuntimeState = 'normal';
  }

  function activateStateTarget() {
    const nextTarget = resolveStateTarget();
    if (nextTarget?.id === stateTarget?.id) return;
    restoreTargetState();
    stateTarget = nextTarget;
    stateTargetId = stateTarget?.id ?? null;
    if (!stateTarget) {
      overlay.setTarget(null);
      return;
    }
    overlay.setTarget(stateTarget);
    overlay.setTemperatureTarget(stateTarget);
    setTargetRuntimeState(context.getReducedMotion?.() || stateElapsed >= 2.2 ? 'isolated' : 'degraded');
  }

  function update(delta, frameState = {}) {
    if (disposed) return;
    const step = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    const stateStep = Number.isFinite(frameState.rawDelta) ? Math.max(0, frameState.rawDelta) : step;
    animationTime += step;
    const time = Number.isFinite(frameState.time) ? frameState.time : animationTime;
    if (actId === 'state' && stateTarget) {
      stateElapsed += stateStep;
      setTargetRuntimeState(context.getReducedMotion?.() || stateElapsed >= 2.2 ? 'isolated' : 'degraded');
    }
    updateRobots(robots, time);
    updateAgvs(agvs, time);
    updateConveyor(conveyorPallets, time);
    updateConveyorLightFlow(conveyorLightFlow, time);
    updateRobotJointRings(root, robotJointRings, time);
    updateStatusLights(root, statusLights, lightBindings, time, stateTargetId);
    updateArrivalDemo(arrivalDemo, step, assetObjects);
    instrumentation.update(step, time);
    overlay.update(step, frameState);
  }

  function setAct(nextActId) {
    if (disposed) return;
    const previousActId = actId;
    actId = nextActId;
    overlay.setAct(nextActId);
    if (nextActId === 'state') {
      if (previousActId !== 'state') stateElapsed = 0;
      activateStateTarget();
    } else {
      restoreTargetState();
      stateTarget = null;
      stateTargetId = null;
    }
  }

  function setSelectedAsset(assetId) {
    if (disposed) return;
    selectedAssetId = assetId || null;
    overlay.setSelectedAsset(selectedAssetId);
    if (actId === 'state') activateStateTarget();
  }

  function setQuality(nextQuality) {
    if (disposed) return;
    quality = nextQuality === 'mobile' ? 'mobile' : 'desktop';
    for (const object of lodDetails) object.visible = quality !== 'mobile';
    overlay.setQuality(quality);
  }

  function setIntervals(values) {
    if (!disposed) overlay.setIntervals(values);
  }

  function setTwinMode(mode) {
    if (disposed) return twinMode;
    twinMode = mode === 'spatial' || mode === 'topology' ? mode : 'fusion';
    environment.visible = spaceVisible && twinMode !== 'topology';
    overlay.setMode(twinMode);
    return twinMode;
  }

  function setLayer(name, visible) {
    if (disposed) return;
    if (name === 'space') {
      spaceVisible = Boolean(visible);
      environment.visible = spaceVisible && twinMode !== 'topology';
      return;
    }
    overlay.setLayer(name, visible);
  }

  function inject(options = {}) {
    if (disposed || arrivalDemo?.active) return false;
    if (!arrivalDemo) {
      arrivalDemo = createArrivalDemo(definition);
      root.add(arrivalDemo.group);
    }
    arrivalDemo.elapsed = options.reducedMotion
      ? INJECTION_DURATION + INJECTION_COUNT * INJECTION_STAGGER
      : 0;
    arrivalDemo.active = true;
    arrivalDemo.group.visible = true;
    updateArrivalDemo(arrivalDemo, 0, assetObjects);
    return true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      overlay.dispose();
    } finally {
      disposeObject(root, context.sharedTextures);
    }
  }

  updateRobots(robots, 0);
  updateStatusLights(root, statusLights, lightBindings, 0, null);
  return {
    root,
    assetObjects,
    hitTargets,
    update,
    setAct,
    setSelectedAsset,
    setQuality,
    setIntervals,
    inject,
    dispose,
    setTwinMode,
    setLayer,
    setSelectedEdge: (edgeId) => overlay.setSelectedEdge(edgeId),
    setTopologyDepth: (depth) => overlay.setTopologyDepth(depth),
    setLinkKindFilter: (kind) => overlay.setLinkKindFilter(kind),
    setFlowSpeed: (value) => overlay.setFlowSpeed(value),
    setFlowPaused: (value) => overlay.setFlowPaused(value),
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
