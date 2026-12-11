import * as THREE from '../../vendor/three.module.js';
import {
  MODEL_PALETTE as P,
  chamferBoxGeometry,
  createAccentLight,
  createModelMaterial,
  createModelMesh,
  createSeededRandom,
  disposeObject,
  mergeModelParts,
  modelPart
} from '../engine/assets.js';
import { createNetworkOverlay } from '../engine/NetworkOverlay.js';
import { createInstrumentation } from '../engine/instrumentation.js';

const TAU = Math.PI * 2;
const ROTOR_POSITIONS = [
  [-0.92, 0.16, -0.68],
  [0.92, 0.16, -0.68],
  [-0.92, 0.16, 0.68],
  [0.92, 0.16, 0.68]
];
const NAVIGATION_COLORS = [0xff7166, 0x83e6b5, 0xd9a45b, 0xe7eee9];
const DEGRADED_COLOR = 0xffb35c;
const ISOLATED_COLOR = 0xff6257;

const box = (size, position, color, rotation = [0, 0, 0]) => modelPart(
  new THREE.BoxGeometry(...size), color, position, rotation
);
const cylinder = (radiusTop, radiusBottom, height, position, color, rotation = [0, 0, 0], segments = 10) => modelPart(
  new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), color, position, rotation
);
const torus = (radius, tube, position, color, rotation = [0, 0, 0], segments = 32) => modelPart(
  new THREE.TorusGeometry(radius, tube, 5, segments), color, position, rotation
);
const cbox = (size, position, color, rotation = [0, 0, 0], bevel = 0.03) => modelPart(
  chamferBoxGeometry(size[0], size[1], size[2], bevel), color, position, rotation
);

function sectorAngle(domain) {
  return -Math.PI / 2 + (domain / 5) * TAU;
}

function createRotorGeometry() {
  return mergeModelParts([
    cylinder(0.09, 0.11, 0.08, [0, 0, 0], P.metal, [0, 0, 0], 10),
    cylinder(0.045, 0.045, 0.03, [0, 0.055, 0], P.brass, [0, 0, 0], 10),
    box([0.82, 0.018, 0.075], [0, 0.045, 0], P.metalDark),
    box([0.075, 0.018, 0.82], [0, 0.045, 0], P.metalDark),
    box([0.15, 0.024, 0.1], [0.13, 0.046, 0], P.metal),
    box([0.1, 0.024, 0.15], [0, 0.046, 0.13], P.metal),
    box([0.12, 0.02, 0.085], [0.37, 0.046, 0], P.brass),
    box([0.085, 0.02, 0.12], [0, 0.046, 0.37], P.brass)
  ]);
}

function createAirframeParts() {
  const parts = [
    cbox([0.84, 0.22, 0.58], [0, 0, 0], P.body, [0, 0, 0], 0.03),
    cbox([0.58, 0.16, 0.44], [0, 0.16, 0], P.metalDark, [0, 0, 0], 0.02),
    cbox([0.4, 0.16, 0.34], [0, 0.28, -0.04], P.ivory, [0, 0, 0], 0.03),
    box([0.36, 0.05, 0.28], [0, 0.375, -0.02], P.carbon),
    box([0.3, 0.06, 0.26], [0, 0.38, 0.02], P.bodyDark, [-0.18, 0, 0]),
    cylinder(0.06, 0.06, 0.03, [0, 0.42, -0.04], P.metal, [0, 0, 0], 10),
    torus(0.05, 0.008, [0, 0.437, -0.04], P.brass, [Math.PI / 2, 0, 0], 16),
    box([0.34, 0.12, 0.075], [0, 0.015, 0.325], P.glass),
    box([0.5, 0.035, 0.06], [0, 0.105, 0.31], P.brass),
    cylinder(0.07, 0.08, 0.12, [0, 0.39, -0.08], P.bodyDark, [0, 0, 0], 8),
    box([0.14, 0.12, 0.12], [0, -0.15, 0.22], P.metalDark),
    cylinder(0.055, 0.055, 0.05, [0, -0.17, 0.29], P.glass, [Math.PI / 2, 0, 0], 10),
    cylinder(0.028, 0.028, 0.02, [0, -0.17, 0.317], P.brass, [Math.PI / 2, 0, 0], 8),
    box([0.5, 0.02, 0.36], [0, -0.115, 0], P.metalDark),
    cylinder(0.008, 0.008, 0.22, [-0.33, 0.3, -0.2], P.metal, [0, 0, 0.2], 5),
    box([0.03, 0.03, 0.03], [-0.35, 0.41, -0.21], P.brass)
  ];

  ROTOR_POSITIONS.forEach(([x, , z]) => {
    const length = Math.hypot(x, z);
    const angle = Math.atan2(x, z);
    parts.push(
      box([0.11, 0.085, length], [x / 2, 0.025, z / 2], P.metalDark, [0, angle, 0]),
      cylinder(0.1, 0.12, 0.16, [x, 0.06, z], P.metal, [0, 0, 0], 10),
      torus(0.125, 0.01, [x, 0.14, z], P.brass, [Math.PI / 2, 0, 0], 16),
      box([0.18, 0.03, 0.06], [x * 0.82, 0.05, z * 0.82], P.metal, [0, angle, 0]),
      box([0.03, 0.02, 0.03], [x * 0.86, 0.1, z * 0.86], P.emissiveCyan)
    );
  });

  parts.push(
    box([0.055, 0.055, 0.82], [-0.34, -0.33, 0], P.metal),
    box([0.055, 0.055, 0.82], [0.34, -0.33, 0], P.metal),
    cylinder(0.03, 0.03, 0.1, [-0.34, -0.27, 0.37], P.metalDark, [0.6, 0, 0], 8),
    cylinder(0.03, 0.03, 0.1, [-0.34, -0.27, -0.37], P.metalDark, [0.6, 0, 0], 8),
    cylinder(0.03, 0.03, 0.1, [0.34, -0.27, 0.37], P.metalDark, [0.6, 0, 0], 8),
    cylinder(0.03, 0.03, 0.1, [0.34, -0.27, -0.37], P.metalDark, [0.6, 0, 0], 8),
    box([0.05, 0.28, 0.05], [-0.25, -0.19, -0.24], P.metalDark, [0, 0, -0.28]),
    box([0.05, 0.28, 0.05], [0.25, -0.19, -0.24], P.metalDark, [0, 0, 0.28]),
    box([0.05, 0.28, 0.05], [-0.25, -0.19, 0.24], P.metalDark, [0, 0, 0.28]),
    box([0.05, 0.28, 0.05], [0.25, -0.19, 0.24], P.metalDark, [0, 0, -0.28])
  );
  return parts;
}

export function createQuadrotor({ renderRotors = true, renderNavigationLights = true } = {}) {
  const group = new THREE.Group();
  group.name = 'quadrotor';
  group.userData.kind = 'quadrotor';
  group.add(createModelMesh(createAirframeParts(), 'body'));

  const arms = new THREE.Group();
  arms.name = 'arms';
  const landingSkids = new THREE.Group();
  landingSkids.name = 'landing-skids';
  group.add(arms, landingSkids);

  const rotorGeometry = renderRotors ? createRotorGeometry() : null;
  const rotorMaterial = renderRotors ? createModelMaterial({ roughness: 0.42, metalness: 0.58 }) : null;
  const lightGeometry = renderNavigationLights ? new THREE.SphereGeometry(0.07, 8, 6) : null;

  ROTOR_POSITIONS.forEach(([x, y, z], index) => {
    const arm = new THREE.Object3D();
    arm.name = `arm-${index + 1}`;
    arm.position.set(x / 2, 0.025, z / 2);
    arm.rotation.y = Math.atan2(x, z);
    arms.add(arm);

    const rotor = new THREE.Group();
    rotor.name = `rotor-${index + 1}`;
    rotor.position.set(x, y, z);
    rotor.userData.spinDirection = index % 2 === 0 ? 1 : -1;
    if (renderRotors) {
      const blades = new THREE.Mesh(rotorGeometry, rotorMaterial);
      blades.name = 'rotor-blades';
      rotor.add(blades);
    }
    group.add(rotor);

    if (index < 2) {
      const skid = new THREE.Object3D();
      skid.name = index === 0 ? 'landing-skid-left' : 'landing-skid-right';
      skid.position.set(index === 0 ? -0.34 : 0.34, -0.33, 0);
      landingSkids.add(skid);
    }

    const color = NAVIGATION_COLORS[index];
    let light;
    if (renderNavigationLights) {
      light = new THREE.Mesh(
        lightGeometry,
        new THREE.MeshBasicMaterial({ color, toneMapped: false })
      );
    } else {
      light = new THREE.Object3D();
    }
    light.name = `nav-light-${index + 1}`;
    light.position.set(x * 0.94, 0.04, z * 0.94);
    light.userData.navLight = true;
    light.userData.navColor = color;
    group.add(light);
  });

  group.userData.rotorCount = 4;
  group.userData.navigationLightCount = 4;
  return group;
}

function createPickProxy(assetId) {
  const proxy = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 1.05, 2.9),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  proxy.name = 'pick-proxy';
  proxy.position.y = -0.01;
  proxy.userData.assetId = assetId;
  proxy.userData.kind = 'pick-proxy';
  return proxy;
}

function createGroundStation() {
  const group = new THREE.Group();
  group.name = 'ground-station';
  group.userData.kind = 'ground-station';

  group.add(createModelMesh([
    cylinder(1.0, 1.08, 0.12, [0, 0.06, 0], P.metalDark, [0, 0, 0], 24),
    cylinder(0.08, 0.1, 0.08, [-0.8, 0.04, 0.6], P.metal, [0, 0, 0], 8),
    cylinder(0.08, 0.1, 0.08, [0.8, 0.04, 0.6], P.metal, [0, 0, 0], 8),
    cylinder(0.08, 0.1, 0.08, [-0.8, 0.04, -0.6], P.metal, [0, 0, 0], 8),
    cylinder(0.08, 0.1, 0.08, [0.8, 0.04, -0.6], P.metal, [0, 0, 0], 8),
    cbox([1.18, 0.72, 0.72], [0, 0.48, 0], P.body, [0, 0, 0], 0.03),
    box([0.05, 0.02, 0.02], [-0.2, 0.9, 0.365], P.emissiveCyan),
    box([0.05, 0.02, 0.02], [-0.1, 0.9, 0.365], P.emissiveAmber),
    box([1.24, 0.08, 0.78], [0, 0.88, 0], P.metal),
    box([0.98, 0.12, 0.56], [0, 0.96, 0.34], P.metalDark, [-0.28, 0, 0]),
    box([0.62, 0.34, 0.055], [0, 1.13, 0.43], P.panel, [-0.28, 0, 0]),
    box([0.5, 0.24, 0.025], [0, 1.14, 0.47], P.glass, [-0.28, 0, 0]),
    box([0.28, 0.42, 0.5], [-0.76, 0.52, -0.04], P.bodyDark),
    box([0.28, 0.42, 0.5], [0.76, 0.52, -0.04], P.bodyDark),
    box([0.5, 0.2, 0.06], [0, 0.32, -0.4], P.panel),
    box([0.44, 0.012, 0.012], [0, 0.26, -0.434], P.metalDark),
    box([0.44, 0.012, 0.012], [0, 0.3, -0.434], P.metalDark),
    box([0.44, 0.012, 0.012], [0, 0.34, -0.434], P.metalDark),
    cylinder(0.13, 0.13, 0.12, [0.6, 0.26, 0.3], P.metalDark, [Math.PI / 2, 0, 0], 12),
    cylinder(0.16, 0.16, 0.02, [0.6, 0.26, 0.37], P.brass, [Math.PI / 2, 0, 0], 12),
    box([0.5, 0.025, 0.025], [-0.36, 1.86, -0.16], P.metal),
    box([0.5, 0.025, 0.025], [-0.36, 2.1, -0.16], P.metal),
    cylinder(0.045, 0.055, 1.05, [-0.36, 1.43, -0.16], P.metal, [0, 0, 0], 8),
    cylinder(0.05, 0.06, 0.08, [-0.36, 0.96, -0.16], P.ceramic, [0, 0, 0], 10),
    cylinder(0.025, 0.025, 1.15, [0.43, 1.47, -0.2], P.metal, [0, 0, 0], 8),
    cylinder(0.055, 0.055, 0.1, [0.43, 2.08, -0.2], P.brass, [0, 0, 0], 8),
    torus(0.82, 0.025, [0, 0.14, 0], P.brass, [Math.PI / 2, 0, 0], 40)
  ], 'body'));

  const antenna = new THREE.Object3D();
  antenna.name = 'antenna';
  antenna.position.set(0.43, 1.47, -0.2);
  group.add(antenna);

  const radar = new THREE.Group();
  radar.name = 'radar';
  radar.position.set(-0.36, 1.98, -0.16);
  radar.add(createModelMesh([
    box([0.72, 0.08, 0.24], [0, 0, 0], P.metal),
    box([0.56, 0.02, 0.06], [0, 0.05, 0], P.brass),
    cylinder(0.06, 0.08, 0.12, [0, -0.08, 0], P.metalDark, [0, 0, 0], 8)
  ], 'radar-panel'));
  group.add(radar);

  const statusLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 8, 6),
    new THREE.MeshBasicMaterial({ color: P.brass, toneMapped: false })
  );
  statusLight.name = 'status-light';
  statusLight.position.set(0.43, 2.16, -0.2);
  group.add(statusLight);
  group.userData.radar = radar;
  return group;
}

function createSatellite() {
  const group = new THREE.Group();
  group.name = 'satellite';
  group.userData.kind = 'satellite';

  const parts = [
    cbox([1.2, 0.95, 0.95], [0, 0, 0], P.ivory, [0, 0, 0], 0.03),
    box([1.22, 0.38, 0.97], [0, -0.04, 0], P.brass),
    box([1.26, 0.07, 1.01], [0, 0.52, 0], P.metalDark),
    box([0.72, 0.06, 0.72], [0, 0.57, 0], P.metal),
    cylinder(0.17, 0.26, 0.24, [0, -0.6, 0], P.metalDark, [0, 0, 0], 12),
    torus(0.19, 0.018, [0, -0.73, 0], P.brass, [Math.PI / 2, 0, 0], 20),
    box([0.06, 0.1, 0.62], [0.18, 0.62, 0], P.metalDark),
    box([0.05, 0.55, 0.05], [-0.46, 0.8, -0.28], P.metal),
    cylinder(0.035, 0.035, 0.18, [-0.46, 1.12, -0.28], P.brass, [0, 0, 0], 8),
    box([0.03, 0.7, 0.02], [-0.2, 0, 0.48], P.metalDark),
    box([0.03, 0.7, 0.02], [0, 0, 0.48], P.metalDark),
    box([0.03, 0.7, 0.02], [0.2, 0, 0.48], P.metalDark),
    cylinder(0.03, 0.07, 0.1, [-0.42, -0.42, 0.32], P.metalDark, [0, 0, 0], 8),
    cylinder(0.03, 0.07, 0.1, [0.42, -0.42, 0.32], P.metalDark, [0, 0, 0], 8),
    cylinder(0.03, 0.07, 0.1, [-0.42, -0.42, -0.32], P.metalDark, [0, 0, 0], 8),
    cylinder(0.03, 0.07, 0.1, [0.42, -0.42, -0.32], P.metalDark, [0, 0, 0], 8),
    cylinder(0.06, 0.06, 0.12, [0.3, 0.58, -0.3], P.metal, [0, 0, 0], 8),
    cylinder(0.04, 0.04, 0.03, [0.3, 0.65, -0.3], P.glass, [0, 0, 0], 8),
    cylinder(0.06, 0.06, 0.12, [-0.1, 0.58, -0.3], P.metal, [0, 0, 0], 8),
    cylinder(0.04, 0.04, 0.03, [-0.1, 0.65, -0.3], P.glass, [0, 0, 0], 8)
  ];

  for (const side of [-1, 1]) {
    const panelX = side * 2.28;
    parts.push(
      box([0.48, 0.05, 0.16], [side * 0.82, 0, 0], P.metal),
      box([3.1, 0.055, 1.22], [panelX, 0, 0], P.panel),
      box([3.12, 0.02, 0.045], [panelX, 0.04, 0], P.brass),
      box([0.045, 0.02, 1.24], [panelX - 0.78, 0.04, 0], P.metalDark),
      box([0.045, 0.02, 1.24], [panelX + 0.78, 0.04, 0], P.metalDark)
    );
  }

  group.add(createModelMesh(parts, 'body'));

  const dish = new THREE.Group();
  dish.name = 'dish';
  dish.position.set(0, 0.73, 0.08);
  dish.rotation.x = -0.32;
  dish.add(createModelMesh([
    cylinder(0.18, 0.58, 0.26, [0, 0.1, 0], P.ivory, [0, 0, 0], 20),
    torus(0.57, 0.025, [0, 0.22, 0], P.brass, [Math.PI / 2, 0, 0], 28),
    cylinder(0.025, 0.025, 0.45, [0, 0.32, 0], P.metal, [0, 0, 0], 8),
    box([0.1, 0.1, 0.1], [0, 0.56, 0], P.metalDark)
  ], 'dish'));
  group.add(dish);

  const statusLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 8, 6),
    new THREE.MeshBasicMaterial({ color: P.brass, toneMapped: false })
  );
  statusLight.name = 'status-light';
  statusLight.position.set(0, 0.64, 0.48);
  group.add(statusLight);
  group.userData.dish = dish;
  group.userData.statusLight = statusLight;
  return group;
}

const MISSION_LANES = [-10, -5, 0, 5, 10];
const MISSION_SPAN = 14.4;
const SPRAY_PER_DRONE = 9;

function createGcsUplink(definition, assetObjects) {
  const gcsAsset = definition.scene.assets.find((asset) => asset.kind === 'ground-station');
  const satelliteAsset = definition.scene.assets.find((asset) => asset.kind === 'satellite');
  const gcs = gcsAsset ? assetObjects.get(gcsAsset.id) : null;
  const satellite = satelliteAsset ? assetObjects.get(satelliteAsset.id) : null;
  const group = new THREE.Group();
  group.name = 'gcs-uplink';
  if (!gcs || !satellite) return { group, update() {} };

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 1, 6, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7fe7ff,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    })
  );
  beam.name = 'gcs-beam';
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.022, 4, 24),
    new THREE.MeshBasicMaterial({
      color: 0xa9f0ff,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    })
  );
  ring.name = 'gcs-uplink-ring';
  ring.rotation.x = Math.PI / 2;
  const halos = [0, 1].map((index, offset) => {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.02, 4, 36),
      new THREE.MeshBasicMaterial({
        color: 0x7fe7ff,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      })
    );
    halo.name = `gcs-halo-${index + 1}`;
    halo.rotation.x = Math.PI / 2;
    halo.userData.phase = offset * 0.5;
    return halo;
  });
  group.add(beam, ring, ...halos);

  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function update(time) {
    start.set(gcs.position.x, gcs.position.y + 1.72, gcs.position.z);
    end.copy(satellite.position);
    direction.copy(end).sub(start);
    const length = direction.length();
    beam.position.copy(start).add(end).multiplyScalar(0.5);
    beam.scale.set(1, Math.max(0.001, length), 1);
    beam.quaternion.setFromUnitVectors(up, direction.multiplyScalar(1 / Math.max(0.001, length)));
    beam.material.opacity = 0.15 + (0.5 + 0.5 * Math.sin(time * 1.4)) * 0.08;

    const progress = (time * 0.32) % 1;
    ring.position.lerpVectors(start, end, progress);
    ring.scale.setScalar(0.7 + progress * 1.6);
    ring.material.opacity = Math.sin(progress * Math.PI) * 0.8;

    for (const halo of halos) {
      const phase = (time * 0.3 + halo.userData.phase) % 1;
      halo.position.set(gcs.position.x, 0.12, gcs.position.z);
      halo.scale.setScalar(1 + phase * 3.2);
      halo.material.opacity = (1 - phase) * 0.28;
    }
  }

  return { group, update };
}

function createAgricultureField(definition) {
  const group = new THREE.Group();
  group.name = 'agriculture-field';
  group.visible = false;
  const parts = [
    box([26, 0.06, 20], [0, 0.015, 0], 0x08130d),
    box([26.2, 0.04, 0.12], [0, 0.055, -10], P.metalDark),
    box([26.2, 0.04, 0.12], [0, 0.055, 10], P.metalDark),
    box([0.12, 0.04, 20], [-13.1, 0.055, 0], P.metalDark),
    box([0.12, 0.04, 20], [13.1, 0.055, 0], P.metalDark)
  ];

  for (let index = 0; index < 23; index += 1) {
    const x = -11.5 + index * 1.0;
    parts.push(box(
      [0.34, 0.055, 19],
      [x, 0.05, 0],
      index % 2 === 0 ? 0x1b3524 : 0x223f27
    ));
  }
  MISSION_LANES.forEach((lane, domain) => {
    const color = new THREE.Color(definition.theme.domainColors[domain] || P.brass).getHex();
    parts.push(box([0.045, 0.02, 19], [lane, 0.085, 0], color));
  });
  for (const z of [-7.8, 0, 7.8]) {
    parts.push(box([26, 0.07, 0.58], [0, 0.052, z], 0x101a12));
  }

  parts.push(
    box([2.8, 0.05, 1.9], [-11, 0.035, 8], P.bodyDark),
    box([2.9, 0.04, 2.0], [-8, 0.03, 7.2], P.bodyDark),
    cylinder(0.62, 0.68, 1.15, [-11, 0.62, 8], P.metal, [0, 0, 0], 20),
    cylinder(0.66, 0.66, 0.06, [-11, 1.22, 8], P.bodyDark, [0, 0, 0], 20),
    box([0.52, 0.36, 0.42], [-12.3, 0.23, 8], P.ivory),
    cylinder(0.06, 0.06, 1.3, [-12.4, 0.7, 8], P.metal, [0, 0, 0], 8),
    cylinder(0.035, 0.035, 0.9, [-12.4, 0.35, 7.3], P.brass, [Math.PI / 2.5, 0, 0], 8)
  );
  group.add(createModelMesh(parts, 'field-surface'));
  return group;
}

function createSprayMist(definition) {
  const droneCount = definition.scene.assets.filter((asset) => asset.kind === 'quadrotor').length;
  const count = droneCount * SPRAY_PER_DRONE;
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.PointsMaterial({
    color: 0xb8f0d2,
    size: 0.18,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'spray-mist';
  points.visible = false;
  points.frustumCulled = false;
  const cones = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.38, 1, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7bd6a8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    }),
    droneCount
  );
  cones.name = 'spray-cones';
  cones.visible = false;
  cones.frustumCulled = false;
  cones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const random = createSeededRandom(definition.scene.seed + 73);
  const particles = [];
  for (let droneIndex = 0; droneIndex < droneCount; droneIndex += 1) {
    for (let index = 0; index < SPRAY_PER_DRONE; index += 1) {
      particles.push({
        droneIndex,
        phase: random(),
        angle: random() * TAU,
        spread: 0.2 + random() * 0.55,
        drift: (random() - 0.5) * 0.18
      });
    }
  }
  return { points, cones, particles, positions };
}

function createAirspaceEnvironment() {
  const group = new THREE.Group();
  group.name = 'uav-airspace';
  group.add(createModelMesh([
    cylinder(14.8, 15.1, 0.26, [0, -0.17, 0], 0x061315, [0, 0, 0], 64),
    torus(14.25, 0.03, [0, -0.015, 0], P.brass, [Math.PI / 2, 0, 0], 64),
    modelPart(new THREE.RingGeometry(13.9, 14.05, 64), P.metalDark, [0, -0.01, 0], [-Math.PI / 2, 0, 0])
  ], 'airspace-floor'));

  const grid = new THREE.GridHelper(29, 29, 0x29474b, 0x152b30);
  grid.name = 'airspace-grid';
  grid.position.y = -0.005;
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  grid.material.depthWrite = false;
  group.add(grid);

  const altitudePositions = [];
  for (const [y, radius] of [[1.6, 14.6], [3.1, 14.6]]) {
    const segments = 96;
    for (let index = 0; index < segments; index += 1) {
      const a = (index / segments) * TAU;
      const b = ((index + 1) / segments) * TAU;
      altitudePositions.push(
        Math.cos(a) * radius, y, Math.sin(a) * radius,
        Math.cos(b) * radius, y, Math.sin(b) * radius
      );
    }
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * TAU;
      altitudePositions.push(
        Math.cos(angle) * radius, y, Math.sin(angle) * radius,
        Math.cos(angle) * (radius + 0.7), y, Math.sin(angle) * (radius + 0.7)
      );
    }
  }
  const altitudeGeometry = new THREE.BufferGeometry();
  altitudeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(altitudePositions, 3));
  const altitudeRings = new THREE.LineSegments(
    altitudeGeometry,
    new THREE.LineBasicMaterial({
      color: 0x9fe8ff,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  altitudeRings.name = 'altitude-rings';
  group.add(altitudeRings);
  return group;
}

function createDistantFarm() {
  const group = new THREE.Group();
  group.name = 'distant-farm';
  const apron = new THREE.Mesh(
    new THREE.RingGeometry(14.8, 27, 64),
    new THREE.MeshBasicMaterial({ color: 0x020907, transparent: true, opacity: 0.85, depthWrite: false })
  );
  apron.name = 'distant-ground';
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.22;
  group.add(apron);

  const siloParts = [];
  for (const [x, z, scale] of [[15.4, -11.6, 0.9], [18.2, -9.6, 0.7]]) {
    siloParts.push(
      cylinder(1.1 * scale, 1.2 * scale, 3.2 * scale, [x, 1.6 * scale, z], P.body, [0, 0, 0], 18),
      cylinder(1.22 * scale, 1.22 * scale, 0.1, [x, 0.06, z], P.metalDark, [0, 0, 0], 18),
      torus(1.12 * scale, 0.025, [x, 2.4 * scale, z], P.metalDark, [Math.PI / 2, 0, 0], 18),
      modelPart(
        new THREE.SphereGeometry(1.1 * scale, 16, 8, 0, TAU, 0, Math.PI / 2),
        P.metal,
        [x, 3.2 * scale, z]
      ),
      box([0.06, 2.6 * scale, 0.06], [x + 1.18 * scale, 1.5 * scale, z], P.metalDark)
    );
    for (let rung = 0; rung < 6; rung += 1) {
      siloParts.push(box([0.34, 0.025, 0.03], [x + 1.0 * scale, 0.6 + rung * 0.42, z], P.metal));
    }
  }
  group.add(createModelMesh(siloParts, 'farm-silos'));

  const towerParts = [
    box([0.09, 5.1, 0.09], [-1.15, 2.55, -1.15], P.metalDark, [0, 0, 0.1]),
    box([0.09, 5.1, 0.09], [1.15, 2.55, -1.15], P.metalDark, [0, 0, -0.1]),
    box([0.09, 5.1, 0.09], [-1.15, 2.55, 1.15], P.metalDark, [0, 0, 0.1]),
    box([0.09, 5.1, 0.09], [1.15, 2.55, 1.15], P.metalDark, [0, 0, -0.1]),
    box([2.4, 0.05, 0.05], [0, 2.2, -1.15], P.metalDark),
    box([2.4, 0.05, 0.05], [0, 2.2, 1.15], P.metalDark),
    cylinder(1.5, 1.5, 2.2, [0, 6.1, 0], P.ivory, [0, 0, 0], 20),
    torus(1.5, 0.045, [0, 5.15, 0], P.metalDark, [Math.PI / 2, 0, 0], 20),
    torus(1.5, 0.045, [0, 7.05, 0], P.metalDark, [Math.PI / 2, 0, 0], 20),
    cylinder(0.32, 1.35, 0.55, [0, 7.45, 0], P.metalDark, [0, 0, 0], 18),
    cylinder(0.03, 0.03, 1.2, [0, 8.2, 0], P.metal, [0, 0, 0], 6)
  ];
  const tower = new THREE.Group();
  tower.add(createModelMesh(towerParts, 'water-tower'));
  tower.position.set(-21, 0, -13);
  tower.scale.setScalar(0.8);
  group.add(tower);
  return group;
}

function createLandingPads(definition) {
  const parts = [];
  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const angle = sectorAngle(domain);
    const x = Math.cos(angle) * 9.8;
    const z = Math.sin(angle) * 9.8;
    const color = new THREE.Color(definition.theme.domainColors[domain] || P.brass).getHex();
    parts.push(
      cylinder(1.08, 1.14, 0.07, [x, 0.025, z], P.bodyDark, [0, 0, 0], 24),
      torus(0.91, 0.025, [x, 0.07, z], color, [Math.PI / 2, 0, 0], 32),
      box([0.12, 0.015, 1.15], [x, 0.075, z], P.metal),
      box([1.15, 0.015, 0.12], [x, 0.075, z], P.metal)
    );
  }
  const gcs = definition.scene.assets.find((asset) => asset.kind === 'ground-station');
  if (gcs) {
    const [x, , z] = gcs.position;
    parts.push(
      cylinder(1.7, 1.78, 0.08, [x, 0.03, z], P.bodyDark, [0, 0, 0], 32),
      torus(1.48, 0.03, [x, 0.08, z], P.brass, [Math.PI / 2, 0, 0], 40)
    );
  }
  return createModelMesh(parts, 'landing-pads');
}

function appendSegment(positions, colors, start, end, color) {
  positions.push(start.x, start.y, start.z, end.x, end.y, end.z);
  colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
}

function createLineSegments(name, positions, colors, opacity) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = name;
  lines.frustumCulled = false;
  return lines;
}

function createFormationSectors(definition) {
  const positions = [];
  const colors = [];
  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const angle = sectorAngle(domain);
    const halfWidth = 0.48;
    const innerRadius = 4.8;
    const outerRadius = 10.6;
    const y = 0.045;
    const color = new THREE.Color(definition.theme.domainColors[domain] || P.brass);
    for (const side of [-1, 1]) {
      const edgeAngle = angle + side * halfWidth;
      appendSegment(
        positions,
        colors,
        new THREE.Vector3(Math.cos(edgeAngle) * innerRadius, y, Math.sin(edgeAngle) * innerRadius),
        new THREE.Vector3(Math.cos(edgeAngle) * outerRadius, y, Math.sin(edgeAngle) * outerRadius),
        color
      );
    }
    for (let index = 0; index < 24; index += 1) {
      const a = angle - halfWidth + (index / 24) * halfWidth * 2;
      const b = angle - halfWidth + ((index + 1) / 24) * halfWidth * 2;
      appendSegment(
        positions,
        colors,
        new THREE.Vector3(Math.cos(a) * outerRadius, y, Math.sin(a) * outerRadius),
        new THREE.Vector3(Math.cos(b) * outerRadius, y, Math.sin(b) * outerRadius),
        color
      );
    }
  }
  return createLineSegments('formation-sectors', positions, colors, 0.52);
}

function createFlightArcs(definition) {
  const positions = [];
  const colors = [];
  const satellite = definition.scene.assets.find((asset) => asset.kind === 'satellite');
  if (!satellite) return createLineSegments('flight-arcs', positions, colors, 0);
  const radius = Math.hypot(satellite.position[0], satellite.position[2]);
  const y = satellite.position[1];
  const color = new THREE.Color(definition.theme.accent || P.brass);
  const segments = 128;
  for (let index = 0; index < segments; index += 1) {
    const a = (index / segments) * TAU;
    const b = ((index + 1) / segments) * TAU;
    appendSegment(
      positions,
      colors,
      new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius),
      new THREE.Vector3(Math.cos(b) * radius, y, Math.sin(b) * radius),
      color
    );
  }
  return createLineSegments('flight-arcs', positions, colors, 0.22);
}

function createWindVectors() {
  const positions = [];
  const colors = [];
  const color = new THREE.Color(0x7fb7ff);
  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * TAU + 0.2;
    const radius = 12.2 + (index % 2) * 0.5;
    const y = 5.4 + (index % 3) * 0.55;
    const start = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const direction = new THREE.Vector3(-Math.sin(angle), 0.08, Math.cos(angle));
    const end = start.clone().addScaledVector(direction, 1.45);
    const side = new THREE.Vector3(-direction.z, 0, direction.x).normalize();
    const headBase = end.clone().addScaledVector(direction, -0.34);
    appendSegment(positions, colors, start, end, color);
    appendSegment(positions, colors, end, headBase.clone().addScaledVector(side, 0.18), color);
    appendSegment(positions, colors, end, headBase.clone().addScaledVector(side, -0.18), color);
  }
  return createLineSegments('wind-vectors', positions, colors, 0.28);
}

function createRotorInstances(bindings) {
  const mesh = new THREE.InstancedMesh(
    createRotorGeometry(),
    createModelMaterial({ roughness: 0.42, metalness: 0.58 }),
    bindings.length
  );
  mesh.name = 'rotor-instances';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function createRotorBlurTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const gradient = context.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.03)');
  gradient.addColorStop(0.44, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(0.62, 'rgba(255,255,255,0.08)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRotorBlur(bindings, texture) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xbfe8e2,
      transparent: true,
      opacity: 0.27,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    }),
    bindings.length
  );
  mesh.name = 'rotor-blur';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function createNavigationLights(bindings) {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.07, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    bindings.length
  );
  mesh.name = 'navigation-lights';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  bindings.forEach((binding, index) => mesh.setColorAt(index, binding.baseColor));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function createStateBeacons(assets) {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    assets.length
  );
  mesh.name = 'state-beacons';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  assets.forEach((asset, index) => {
    mesh.setColorAt(index, new THREE.Color(asset.state === 'isolated' ? ISOLATED_COLOR : DEGRADED_COLOR));
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function createDegradedLink() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const material = new THREE.LineBasicMaterial({
    color: DEGRADED_COLOR,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const link = new THREE.Line(geometry, material);
  link.name = 'degraded-link';
  link.frustumCulled = false;
  link.visible = false;
  return link;
}

const rootInverse = new THREE.Matrix4();
const instanceMatrix = new THREE.Matrix4();
const blurMatrix = new THREE.Matrix4();
const blurLocal = new THREE.Matrix4().compose(
  new THREE.Vector3(0, 0.05, 0),
  new THREE.Quaternion(),
  new THREE.Vector3(2.1, 1, 2.1)
);
const lightDummy = new THREE.Object3D();
const beaconDummy = new THREE.Object3D();
const lightPosition = new THREE.Vector3();
const lightScale = new THREE.Vector3();
const lightColor = new THREE.Color();
const linkStart = new THREE.Vector3();
const linkEnd = new THREE.Vector3();

function updateInstancedParts(root, rotorInstances, rotorBlur, rotorBindings, navigationLights, navigationBindings, time, stateActive) {
  root.updateMatrixWorld(true);
  rootInverse.copy(root.matrixWorld).invert();

  rotorBindings.forEach((rotor, index) => {
    instanceMatrix.multiplyMatrices(rootInverse, rotor.matrixWorld);
    rotorInstances.setMatrixAt(index, instanceMatrix);
    if (rotorBlur) {
      blurMatrix.multiplyMatrices(instanceMatrix, blurLocal);
      rotorBlur.setMatrixAt(index, blurMatrix);
    }
  });
  rotorInstances.instanceMatrix.needsUpdate = true;
  if (rotorBlur) rotorBlur.instanceMatrix.needsUpdate = true;

  navigationBindings.forEach((binding, index) => {
    binding.marker.getWorldPosition(lightPosition);
    lightPosition.applyMatrix4(rootInverse);
    binding.marker.getWorldScale(lightScale);
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.8 + binding.phase);
    const stateWarning = stateActive && binding.asset.state !== 'normal';
    lightDummy.position.copy(lightPosition);
    lightDummy.scale.copy(lightScale).multiplyScalar(0.82 + pulse * 0.42);
    lightDummy.updateMatrix();
    navigationLights.setMatrixAt(index, lightDummy.matrix);
    if (stateWarning) {
      lightColor.set(binding.asset.state === 'isolated' ? ISOLATED_COLOR : DEGRADED_COLOR);
      lightColor.multiplyScalar(0.9 + pulse * 0.55);
    } else {
      lightColor.copy(binding.baseColor).multiplyScalar(0.55 + pulse * 0.85);
    }
    navigationLights.setColorAt(index, lightColor);
  });
  navigationLights.instanceMatrix.needsUpdate = true;
  if (navigationLights.instanceColor) navigationLights.instanceColor.needsUpdate = true;
}

const missionDroneDummy = new THREE.Vector3();
const sprayConeDummy = new THREE.Object3D();

function updateDrone(drone, time) {
  const { object, basePosition, baseRotation, phase, period, driftRadius, domain } = drone;
  const angle = (time / period) * TAU + phase;
  object.position.set(
    basePosition.x + (Math.sin(angle) - Math.sin(phase)) * driftRadius,
    basePosition.y + (Math.sin(time * 0.85 + phase) - Math.sin(phase)) * 0.11,
    basePosition.z + (Math.cos((time / period) * TAU * 0.83 + phase) - Math.cos(phase)) * driftRadius
  );
  object.rotation.set(
    baseRotation.x + (Math.sin(time * 0.6 + phase) - Math.sin(phase)) * 0.025,
    baseRotation.y + (Math.sin(time * 0.35 + phase) - Math.sin(phase)) * 0.08,
    baseRotation.z + (Math.sin(time * 0.7 + phase + 1.2) - Math.sin(phase + 1.2)) * 0.025
  );
  drone.rotors.forEach((rotor, index) => {
    rotor.rotation.y = time * (17 + domain * 1.4) * rotor.userData.spinDirection + phase + index * 0.4;
  });
}

export function buildUavScene(context, definition = context?.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('buildUavScene requires a scenario definition');
  }

  const buildContext = context || {};
  const sharedTextures = buildContext.sharedTextures
    || new Set(buildContext.glowTexture ? [buildContext.glowTexture] : []);
  const root = new THREE.Group();
  root.name = 'uav-scene';
  const assetObjects = new Map();
  const hitTargets = [];
  const drones = [];
  const rotorBindings = [];
  const navigationBindings = [];
  const domainCounts = new Map();
  for (const asset of definition.scene.assets) {
    if (asset.kind !== 'quadrotor') continue;
    domainCounts.set(asset.domain, (domainCounts.get(asset.domain) ?? 0) + 1);
  }
  const missionSeen = new Map();
  let radar = null;
  let satelliteOrbit = null;

  for (const asset of definition.scene.assets) {
    const isGroundStation = asset.kind === 'ground-station';
    const isSatellite = asset.kind === 'satellite';
    const object = isSatellite
      ? createSatellite()
      : isGroundStation
        ? createGroundStation()
        : createQuadrotor({ renderRotors: false, renderNavigationLights: false });
    object.name = asset.id;
    object.position.fromArray(asset.position);
    object.rotation.fromArray(asset.rotation);
    object.scale.setScalar(asset.scale);
    object.userData.assetId = asset.id;
    object.userData.role = asset.role;
    object.userData.domain = asset.domain;
    if (asset.kind === 'quadrotor') object.add(createPickProxy(asset.id));
    root.add(object);
    assetObjects.set(asset.id, object);
    hitTargets.push(object);

    if (isGroundStation) {
      radar = object.getObjectByName('radar');
      continue;
    }

    if (isSatellite) {
      satelliteOrbit = {
        object,
        center: new THREE.Vector3(0, asset.position[1], 0),
        radius: Math.hypot(asset.position[0], asset.position[2]),
        baseAngle: Math.atan2(asset.position[2], asset.position[0]),
        baseRotation: object.rotation.clone(),
        dish: object.getObjectByName('dish'),
        statusLight: object.getObjectByName('status-light')
      };
      continue;
    }

    const droneIndex = drones.length;
    const phase = droneIndex * 0.73;
    const rotors = [1, 2, 3, 4].map((index) => object.getObjectByName(`rotor-${index}`));
    const lights = [1, 2, 3, 4].map((index) => object.getObjectByName(`nav-light-${index}`));
    rotors.forEach((rotor) => rotorBindings.push(rotor));
    lights.forEach((marker, index) => {
      navigationBindings.push({
        marker,
        asset,
        phase: droneIndex * 0.47 + index * 0.9,
        baseColor: new THREE.Color(marker.userData.navColor)
      });
    });
    const localIndex = missionSeen.get(asset.domain) ?? 0;
    missionSeen.set(asset.domain, localIndex + 1);
    const domainCount = domainCounts.get(asset.domain) ?? 1;
    const missionZ = -MISSION_SPAN / 2 + (MISSION_SPAN / domainCount) * (localIndex + 0.5);
    drones.push({
      asset,
      object,
      basePosition: object.position.clone(),
      baseRotation: object.rotation.clone(),
      missionTarget: new THREE.Vector3(
        MISSION_LANES[asset.domain % MISSION_LANES.length],
        2.05 + (localIndex % 2) * 0.12,
        missionZ
      ),
      phase,
      period: 16 + asset.domain * 1.7 + (droneIndex % 3) * 0.6,
      driftRadius: 0.2 + (droneIndex % 4) * 0.025,
      domain: asset.domain,
      rotors
    });
  }

  const gcsUplink = createGcsUplink(definition, assetObjects);
  root.add(gcsUplink.group);
  const gcsAsset = definition.scene.assets.find((asset) => asset.kind === 'ground-station');
  if (gcsAsset) {
    root.add(createAccentLight({
      color: 0xffb070,
      intensity: 12,
      distance: 18,
      position: [gcsAsset.position[0], 1.7, gcsAsset.position[2]]
    }));
  }
  const airspace = createAirspaceEnvironment();
  const distantFarm = createDistantFarm();
  const landingPads = createLandingPads(definition);
  const formationSectors = createFormationSectors(definition);
  const agricultureField = createAgricultureField(definition);
  const flightArcs = createFlightArcs(definition);
  const windVectors = createWindVectors();
  const spray = createSprayMist(definition);
  airspace.traverse((object) => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = false;
  });
  agricultureField.traverse((object) => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = false;
  });
  distantFarm.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });
  root.add(airspace, distantFarm, landingPads, formationSectors, agricultureField, flightArcs, windVectors, spray.points, spray.cones);

  buildContext.assetObjects = assetObjects;
  for (const asset of definition.scene.assets) {
    if (asset.kind !== 'quadrotor') continue;
    assetObjects.get(asset.id)?.traverse((object) => {
      if (object.isMesh) object.castShadow = false;
    });
  }
  const overlay = createNetworkOverlay(buildContext, definition);
  hitTargets.push(...overlay.pickTargets);
  const domainRings = overlay.root.getObjectByName('domain-rings');
  const temperatureWave = overlay.root.getObjectByName('temperature-wave');
  if (domainRings) domainRings.visible = false;
  if (temperatureWave) temperatureWave.visible = false;
  root.add(overlay.root);
  const instrumentation = createInstrumentation(buildContext, definition);
  root.add(instrumentation.root);

  const rotorInstances = createRotorInstances(rotorBindings);
  const rotorBlur = createRotorBlur(rotorBindings, createRotorBlurTexture());
  const navigationLights = createNavigationLights(navigationBindings);
  root.add(rotorInstances, rotorBlur, navigationLights);

  const degradedUav = definition.scene.assets.find((asset) => asset.kind === 'quadrotor' && asset.state === 'degraded');
  const isolatedUav = definition.scene.assets.find((asset) => asset.kind === 'quadrotor' && asset.state === 'isolated');
  const stateTarget = isolatedUav
    || degradedUav
    || definition.scene.assets.find((asset) => asset.kind === 'quadrotor');
  const stateAssets = [degradedUav, isolatedUav].filter(Boolean);
  const stateBeacons = createStateBeacons(stateAssets);
  const degradedLink = createDegradedLink();
  root.add(stateBeacons, degradedLink);

  let actId = 'hero';
  let animationTime = 0;
  let missionActive = true;
  let missionBlend = 1;
  let missionPhase = 'ingress';
  let disposed = false;

  function update(delta, frameState = {}) {
    if (disposed) return;
    const step = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    animationTime += step;
    const time = Number.isFinite(frameState.time) ? frameState.time : animationTime;
    const stateActive = actId === 'state';

    const missionTarget = missionActive ? 1 : 0;
    const missionStep = step > 0 ? 1 - Math.exp(-step * 2.1) : 1;
    missionBlend += (missionTarget - missionBlend) * missionStep;
    if (Math.abs(missionTarget - missionBlend) < 1e-3) missionBlend = missionTarget;

    const cycle = time % 24;
    let sprayStrength = 1;
    let laneShift = 0;
    let ingressLift = 0;
    if (cycle < 5) {
      missionPhase = 'ingress';
      sprayStrength = 0;
      laneShift = -2;
      ingressLift = (1 - cycle / 5) * 0.9;
    } else if (cycle < 17) {
      missionPhase = 'spray';
      laneShift = -2 + ((cycle - 5) / 12) * 4;
    } else if (cycle < 20) {
      missionPhase = 'turn';
      sprayStrength = 0;
      laneShift = 2;
    } else {
      missionPhase = 'refill';
      sprayStrength = 0;
      laneShift = 2;
    }

    drones.forEach((drone) => updateDrone(drone, time));
    if (missionBlend > 0.001) {
      for (const drone of drones) {
        missionDroneDummy.set(
          drone.missionTarget.x,
          drone.missionTarget.y + ingressLift + Math.sin(time * 1.1 + drone.phase) * 0.05,
          drone.missionTarget.z + laneShift
        );
        drone.object.position.lerp(missionDroneDummy, missionBlend);
        drone.object.rotation.y += (0 - drone.object.rotation.y) * missionBlend;
      }
    }
    agricultureField.visible = missionActive || missionBlend > 0.02;
    landingPads.visible = !missionActive;
    formationSectors.visible = !missionActive;
    if (missionBlend > 0.02) {
      spray.points.visible = true;
      spray.points.material.opacity = 0.82 * missionBlend * sprayStrength;
      spray.cones.visible = true;
      spray.cones.material.opacity = 0.07 * missionBlend * sprayStrength;
      for (let index = 0; index < drones.length; index += 1) {
        const drone = drones[index];
        const height = Math.max(0.4, drone.object.position.y - 0.18);
        sprayConeDummy.position.set(drone.object.position.x, height / 2, drone.object.position.z);
        sprayConeDummy.scale.set(1, height, 1);
        sprayConeDummy.updateMatrix();
        spray.cones.setMatrixAt(index, sprayConeDummy.matrix);
      }
      spray.cones.instanceMatrix.needsUpdate = true;
      for (let index = 0; index < spray.particles.length; index += 1) {
        const particle = spray.particles[index];
        const drone = drones[particle.droneIndex];
        if (!drone) continue;
        const fall = (time * 0.55 + particle.phase) % 1;
        const radius = 0.04 + particle.spread * fall;
        const x = drone.object.position.x + Math.cos(particle.angle) * radius + particle.drift * fall;
        const z = drone.object.position.z + Math.sin(particle.angle) * radius;
        const y = Math.max(0.18, drone.object.position.y - 0.35 - fall * (drone.object.position.y - 0.2));
        spray.positions[index * 3] = x;
        spray.positions[index * 3 + 1] = y;
        spray.positions[index * 3 + 2] = z;
      }
      spray.points.geometry.attributes.position.needsUpdate = true;
    } else {
      spray.points.visible = false;
      spray.cones.visible = false;
    }
    if (radar) radar.rotation.y = time * 0.65;
    gcsUplink.update(time);
    if (satelliteOrbit) {
      const angle = satelliteOrbit.baseAngle + time * 0.03;
      const orbitX = Math.cos(angle) * satelliteOrbit.radius;
      const orbitZ = Math.sin(angle) * satelliteOrbit.radius;
      satelliteOrbit.object.position.set(
        Math.abs(orbitX) < 1e-9 ? 0 : orbitX,
        satelliteOrbit.center.y,
        Math.abs(orbitZ) < 1e-9 ? 0 : orbitZ
      );
      satelliteOrbit.object.rotation.y = satelliteOrbit.baseRotation.y - (angle - satelliteOrbit.baseAngle);
      if (satelliteOrbit.dish) satelliteOrbit.dish.rotation.y = time * 0.22;
      if (satelliteOrbit.statusLight) {
        satelliteOrbit.statusLight.scale.setScalar(0.82 + (0.5 + 0.5 * Math.sin(time * 2.2)) * 0.42);
      }
    }
    windVectors.position.x = Math.sin(time * 0.22) * 0.24;
    windVectors.material.opacity = 0.24 + (0.5 + 0.5 * Math.sin(time * 0.5)) * 0.08;
    flightArcs.material.opacity = 0.2 + (0.5 + 0.5 * Math.sin(time * 0.4)) * 0.07;

    updateInstancedParts(
      root,
      rotorInstances,
      rotorBlur,
      rotorBindings,
      navigationLights,
      navigationBindings,
      time,
      stateActive
    );
    instrumentation.update(step, time);

    stateBeacons.visible = stateActive && stateAssets.length > 0;
    if (stateBeacons.visible) {
      stateAssets.forEach((asset, index) => {
        const object = assetObjects.get(asset.id);
        const pulse = 1 + Math.sin(time * 3.1 + index * 1.4) * 0.16;
        beaconDummy.position.copy(object.position);
        beaconDummy.position.y += 0.78 * object.scale.y;
        beaconDummy.scale.setScalar(pulse * object.scale.x);
        beaconDummy.updateMatrix();
        stateBeacons.setMatrixAt(index, beaconDummy.matrix);
      });
      stateBeacons.instanceMatrix.needsUpdate = true;
    }

    degradedLink.visible = stateActive && Boolean(degradedUav);
    if (degradedLink.visible) {
      const degradedObject = assetObjects.get(degradedUav.id);
      const head = definition.scene.assets.find((asset) => asset.domain === degradedUav.domain && asset.role === 'ch');
      const headObject = head ? assetObjects.get(head.id) : null;
      if (headObject) {
        linkStart.copy(headObject.position);
        linkStart.y += 0.12;
        linkEnd.copy(degradedObject.position);
        linkEnd.y += 0.12;
        const position = degradedLink.geometry.attributes.position;
        position.setXYZ(0, linkStart.x, linkStart.y, linkStart.z);
        position.setXYZ(1, linkEnd.x, linkEnd.y, linkEnd.z);
        position.needsUpdate = true;
      }
    }

    overlay.update(step, frameState);
  }

  function setAct(nextActId) {
    if (disposed) return;
    actId = nextActId;
    overlay.setAct(nextActId);
    stateBeacons.visible = nextActId === 'state' && stateAssets.length > 0;
    degradedLink.visible = nextActId === 'state' && Boolean(degradedUav);
    if (nextActId === 'state' && stateTarget) overlay.setTarget(stateTarget);
  }

  function setMissionMode(active) {
    if (disposed) return false;
    missionActive = Boolean(active);
    if (buildContext.getReducedMotion?.()) missionBlend = missionActive ? 1 : 0;
    agricultureField.visible = missionActive || missionBlend > 0.02;
    landingPads.visible = !missionActive;
    formationSectors.visible = !missionActive;
    spray.points.visible = missionActive;
    spray.cones.visible = missionActive;
    if (!missionActive) {
      spray.points.material.opacity = 0;
      spray.cones.material.opacity = 0;
    }
    return missionActive;
  }

  function getMissionMode() {
    return missionActive;
  }

  function getMissionPhase() {
    return missionPhase;
  }

  function setSelectedAsset(assetId) {
    if (!disposed) overlay.setSelectedAsset(assetId || null);
  }

  function setIntervals(values) {
    if (!disposed) overlay.setIntervals(values);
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
    setMissionMode,
    getMissionMode,
    getMissionPhase,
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
