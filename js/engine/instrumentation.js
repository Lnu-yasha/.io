import * as THREE from '../../vendor/three.module.js';

/**
 * Shared metrology detailing: instrument screens, edge light strips, scan
 * cones, radar sweeps, site fiducials and the GMC reference hologram.
 * Everything is instanced or merged so scene draw calls stay flat.
 */

const SCREEN_SPECS = {
  cnc: { pos: [0.43, 1.14, 0.556], rot: [0, 0, 0], size: [0.26, 0.14] },
  agv: { pos: [0, 0.53, 0.746], rot: [0, 0, 0], size: [0.42, 0.09] },
  gateway: { pos: [0, 0.98, 0.337], rot: [0, 0, 0], size: [0.3, 0.14] },
  'sensor-cabinet': { pos: [0, 0.98, 0.254], rot: [0, 0, 0], size: [0.24, 0.11] },
  'ground-station': { pos: [0, 1.14, 0.478], rot: [-0.28, 0, 0], size: [0.46, 0.18] },
  vessel: { pos: [0, 0.8, 0.218], rot: [0, 0, 0], size: [0.5, 0.12] },
  buoy: { pos: [0, 0.682, -0.02], rot: [-Math.PI / 2 - 0.18, 0, 0], size: [0.42, 0.26] },
  'coastal-station': { pos: [0, 0.62, 0.338], rot: [0, 0, 0], size: [0.5, 0.14] }
};

const STRIP_SPECS = {
  cnc: { halfWidth: 0.82, halfDepth: 0.64, y: 0.035 },
  'robot-arm': { halfWidth: 0.42, halfDepth: 0.42, y: 0.03 },
  agv: { halfWidth: 0.5, halfDepth: 0.68, y: 0.03 },
  gateway: { halfWidth: 0.45, halfDepth: 0.38, y: 0.03 },
  'sensor-cabinet': { halfWidth: 0.3, halfDepth: 0.27, y: 0.02 },
  sensor: { halfWidth: 0.22, halfDepth: 0.18, y: 0.02 },
  'ground-station': { halfWidth: 0.6, halfDepth: 0.5, y: 0.02 },
  quadrotor: { halfWidth: 0.38, halfDepth: 0.3, y: 0.03 },
  vessel: { halfWidth: 0.72, halfDepth: 0.85, y: 0.08 },
  buoy: { halfWidth: 0.4, halfDepth: 0.4, y: 0.06 },
  auv: { halfWidth: 0.32, halfDepth: 0.58, y: 0.0 },
  'coastal-station': { halfWidth: 1.0, halfDepth: 0.72, y: 0.04 }
};

const FAN_SPECS = {
  sensor: { pos: [0, 0.8, 0], radius: 0.9, height: 0.78 },
  buoy: { pos: [0, 1.32, 0], radius: 0.55, height: 1.28, roles: ['ch'] },
  'coastal-station': { pos: [-0.32, 2.05, -0.2], radius: 1.8, height: 2.0 }
};

const SWEEP_SPECS = {
  'ground-station': { pos: [-0.36, 1.99, -0.16], radius: 2.6, speed: 0.7 },
  vessel: { pos: [0, 1.95, -0.42], radius: 1.5, speed: 0.9 },
  'coastal-station': { pos: [-0.32, 2.0, -0.2], radius: 1.8, speed: 0.6 }
};

const ALERT = new THREE.Color(0xff7a62);
const AMBER = new THREE.Color(0xe2b25c);
const CONTACT_RADIUS = {
  cnc: 1.55,
  'robot-arm': 1.05,
  agv: 1.05,
  gateway: 0.95,
  'sensor-cabinet': 0.78,
  sensor: 0.45,
  quadrotor: 0.95,
  'ground-station': 1.45,
  satellite: 2.3,
  buoy: 0.8,
  vessel: 1.75,
  auv: 1.15,
  'coastal-station': 1.55
};

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0,0,0,0.52)');
  gradient.addColorStop(0.48, 'rgba(0,0,0,0.24)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const DOMAIN_LABELS = {
  iiot: ['CNC CELL', 'ROBOT CELL', 'AGV ZONE', 'SENSOR QA', 'EDGE GW'],
  uav: ['WORK ZONE 1', 'WORK ZONE 2', 'WORK ZONE 3', 'WORK ZONE 4', 'WORK ZONE 5'],
  maritime: ['NEARSHORE', 'EAST FIELD', 'DEEP WATER', 'SOUTH FIELD', 'NORTH FIELD']
};

function createLabelTexture(code, name, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 120;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.clearRect(0, 0, 320, 120);
  context.fillStyle = 'rgba(3, 12, 11, 0.82)';
  context.fillRect(4, 4, 312, 112);
  context.strokeStyle = color;
  context.globalAlpha = 0.85;
  context.lineWidth = 3;
  context.strokeRect(4.5, 4.5, 311, 111);
  context.globalAlpha = 1;
  context.beginPath();
  context.moveTo(4, 30);
  context.lineTo(4, 4);
  context.lineTo(30, 4);
  context.moveTo(290, 116);
  context.lineTo(316, 116);
  context.lineTo(316, 90);
  context.stroke();
  context.fillStyle = color;
  context.font = '600 58px "IBM Plex Mono", "Consolas", monospace';
  context.fillText(code, 20, 74);
  context.fillStyle = 'rgba(244, 248, 242, 0.96)';
  context.font = '500 19px "IBM Plex Mono", "Consolas", monospace';
  context.fillText(name, 136, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createScreenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 72;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.clearRect(0, 0, 128, 72);
  context.strokeStyle = 'rgba(159,232,255,0.65)';
  context.lineWidth = 1;
  context.strokeRect(6.5, 6.5, 115, 59);
  context.strokeStyle = 'rgba(159,232,255,0.28)';
  context.beginPath();
  context.moveTo(12, 18);
  context.lineTo(116, 18);
  context.moveTo(12, 54);
  context.lineTo(116, 54);
  context.stroke();
  context.strokeStyle = 'rgba(159,232,255,0.95)';
  context.lineWidth = 1.6;
  context.beginPath();
  for (let x = 12; x <= 116; x += 2) {
    const value = Math.sin(x * 0.21) * 0.55 + Math.sin(x * 0.07 + 1.4) * 0.45;
    const y = 36 - value * 10;
    if (x === 12) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
  context.fillStyle = 'rgba(217,164,91,0.85)';
  for (let index = 0; index < 3; index += 1) {
    const h = 4 + index * 3;
    context.fillRect(14 + index * 7, 51 - h, 4, h);
  }
  context.fillStyle = 'rgba(159,232,255,0.7)';
  for (let index = 0; index < 5; index += 1) {
    context.fillRect(78 + index * 8, 47, 4, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function createSweepGeometry() {
  const geometry = new THREE.CircleGeometry(1, 26, 0, Math.PI / 3);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function createFanGeometry() {
  const geometry = new THREE.CylinderGeometry(0.035, 1, 1, 18, 1, true);
  geometry.translate(0, -0.5, 0);
  return geometry;
}

export function createInstrumentation(context, definition = context?.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('createInstrumentation requires a scenario definition');
  }
  const root = new THREE.Group();
  root.name = 'instrumentation';
  const assets = definition.scene.assets;
  const assetObjects = context.assetObjects || new Map();
  const domainColors = (definition.theme.domainColors || []).map((hex) => new THREE.Color(hex));
  const brass = new THREE.Color(definition.theme.accent || '#d9a45b');
  const domainColor = (asset) => {
    const color = domainColors[asset.domain % Math.max(1, domainColors.length)] || brass;
    return color.clone();
  };
  const lift = Number.isFinite(definition.scene.networkLift) ? definition.scene.networkLift : 0.06;
  const stateTint = (asset, color, state = asset.state) => {
    if (state === 'isolated' || state === 'malicious') return ALERT.clone();
    if (state === 'degraded') return color.clone().lerp(AMBER, 0.55);
    if (state === 'compensating') return color.clone().lerp(AMBER, 0.32);
    return color;
  };

  const screenTexture = createScreenTexture();
  const screenBindings = [];
  for (const asset of assets) {
    const spec = SCREEN_SPECS[asset.kind];
    if (!spec || !assetObjects.has(asset.id)) continue;
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...spec.pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.rot)),
      new THREE.Vector3(...spec.size, 1)
    );
    const color = asset.role === 'gmc' ? brass.clone() : stateTint(asset, domainColor(asset)).lerp(new THREE.Color(0xffffff), 0.25);
    screenBindings.push({ asset, local, color, state: asset.state });
  }
  let screens = null;
  if (screenBindings.length) {
    screens = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: screenTexture,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false
      }),
      screenBindings.length
    );
    screens.name = 'instrument-screens';
    screens.frustumCulled = false;
    screens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    screenBindings.forEach((binding, index) => {
      binding.index = index;
      screens.setColorAt(index, binding.color);
    });
    if (screens.instanceColor) screens.instanceColor.needsUpdate = true;
    root.add(screens);
  }

  const stripBindings = [];
  for (const asset of assets) {
    const spec = STRIP_SPECS[asset.kind];
    if (!spec || !assetObjects.has(asset.id)) continue;
    const color = (asset.role === 'gmc' ? brass.clone() : stateTint(asset, domainColor(asset))).multiplyScalar(0.9);
    for (const side of [-1, 1]) {
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(0, spec.y, side * spec.halfDepth),
        new THREE.Quaternion(),
        new THREE.Vector3(spec.halfWidth * 1.8, 1, 1)
      );
      stripBindings.push({ asset, local, color, state: asset.state });
    }
  }
  let strips = null;
  if (stripBindings.length) {
    strips = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.02, 0.02),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      }),
      stripBindings.length
    );
    strips.name = 'instrument-strips';
    strips.frustumCulled = false;
    strips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    stripBindings.forEach((binding, index) => {
      binding.index = index;
      strips.setColorAt(index, binding.color);
    });
    if (strips.instanceColor) strips.instanceColor.needsUpdate = true;
    root.add(strips);
  }

  /* ground scan discs (AGV) and belly sensor glows (quadrotor) */
  const discBindings = [];
  const bellyBindings = [];
  for (const asset of assets) {
    if (!assetObjects.has(asset.id)) continue;
    if (asset.kind === 'agv') {
      discBindings.push({ asset, color: stateTint(asset, domainColor(asset)), state: asset.state, radius: 0.62 });
    }
    if (asset.kind === 'quadrotor') {
      bellyBindings.push({ asset, color: stateTint(asset, domainColor(asset)), state: asset.state });
    }
  }
  let discs = null;
  if (discBindings.length) {
    const discGeometry = new THREE.CircleGeometry(1, 32);
    discGeometry.rotateX(-Math.PI / 2);
    discs = new THREE.InstancedMesh(
      discGeometry,
      new THREE.MeshBasicMaterial({
        map: context.glowTexture || null,
        color: 0xffffff,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false
      }),
      discBindings.length
    );
    discs.name = 'ground-scan-discs';
    discs.frustumCulled = false;
    discs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    discBindings.forEach((binding, index) => {
      binding.index = index;
      discs.setColorAt(index, binding.color);
    });
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    root.add(discs);
  }
  let bellies = null;
  if (bellyBindings.length) {
    const positions = new Float32Array(bellyBindings.length * 3);
    const colors = new Float32Array(bellyBindings.length * 3);
    bellyBindings.forEach((binding, index) => {
      colors[index * 3] = binding.color.r;
      colors[index * 3 + 1] = binding.color.g;
      colors[index * 3 + 2] = binding.color.b;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bellies = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.2,
        map: context.glowTexture || null,
        transparent: true,
        opacity: 0.6,
        vertexColors: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    bellies.name = 'sensor-glows';
    bellies.frustumCulled = false;
    root.add(bellies);
  }

  /* --------------------------- contact shadows --------------------------- */
  const shadowBindings = [];
  for (const asset of assets) {
    if (!assetObjects.has(asset.id)) continue;
    shadowBindings.push({ asset, radius: CONTACT_RADIUS[asset.kind] || 0.8 });
  }
  let contactShadows = null;
  const contactY = definition.scene.environment === 'maritime-ocean' ? 0.14 : 0.012;
  if (shadowBindings.length) {
    const shadowTexture = createContactShadowTexture();
    const shadowGeometry = new THREE.PlaneGeometry(1, 1);
    shadowGeometry.rotateX(-Math.PI / 2);
    contactShadows = new THREE.InstancedMesh(
      shadowGeometry,
      new THREE.MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        opacity: definition.scene.environment === 'maritime-ocean' ? 0.42 : 0.6,
        depthWrite: false,
        toneMapped: false
      }),
      shadowBindings.length
    );
    contactShadows.name = 'contact-shadows';
    contactShadows.frustumCulled = false;
    contactShadows.renderOrder = 1;
    contactShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(contactShadows);
  }

  const fanBindings = [];
  for (const asset of assets) {
    const spec = FAN_SPECS[asset.kind];
    if (!spec || !assetObjects.has(asset.id)) continue;
    if (spec.roles && !spec.roles.includes(asset.role)) continue;
    fanBindings.push({
      asset,
      pos: new THREE.Vector3(...spec.pos),
      radius: spec.radius,
      height: spec.height,
      phase: (hashString(asset.id) % 100) / 100,
      state: asset.state,
      color: stateTint(asset, domainColor(asset)).multiplyScalar(0.9)
    });
  }
  let fans = null;
  let fanRings = null;
  if (fanBindings.length) {
    fans = new THREE.InstancedMesh(
      createFanGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false
      }),
      fanBindings.length
    );
    fans.name = 'scan-fans';
    fans.frustumCulled = false;
    fans.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fanBindings.forEach((binding, index) => fans.setColorAt(index, binding.color));
    if (fans.instanceColor) fans.instanceColor.needsUpdate = true;
    root.add(fans);

    const ringGeometry = new THREE.TorusGeometry(1, 0.02, 4, 40);
    ringGeometry.rotateX(Math.PI / 2);
    fanRings = new THREE.InstancedMesh(
      ringGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      }),
      fanBindings.length
    );
    fanRings.name = 'scan-rings';
    fanRings.frustumCulled = false;
    fanRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fanBindings.forEach((binding, index) => fanRings.setColorAt(index, binding.color));
    if (fanRings.instanceColor) fanRings.instanceColor.needsUpdate = true;
    root.add(fanRings);
  }

  const sweepBindings = [];
  for (const asset of assets) {
    const spec = SWEEP_SPECS[asset.kind];
    if (!spec || !assetObjects.has(asset.id)) continue;
    sweepBindings.push({
      asset,
      pos: new THREE.Vector3(...spec.pos),
      radius: spec.radius,
      speed: spec.speed,
      phase: (hashString(asset.id) % 100) / 100 * Math.PI * 2
    });
  }
  let sweeps = null;
  if (sweepBindings.length) {
    sweeps = new THREE.InstancedMesh(
      createSweepGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0x9fe8ff,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false
      }),
      sweepBindings.length
    );
    sweeps.name = 'radar-sweeps';
    sweeps.frustumCulled = false;
    sweeps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(sweeps);
  }

  /* ------------------------------ fiducials ------------------------------ */
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const asset of assets) {
    minX = Math.min(minX, asset.position[0]);
    maxX = Math.max(maxX, asset.position[0]);
    minZ = Math.min(minZ, asset.position[2]);
    maxZ = Math.max(maxZ, asset.position[2]);
  }
  const environment = definition.scene.environment;
  const fiducialHeight = environment === 'factory' ? 4.6 : environment === 'uav-airspace' ? 6.5 : 3.2;
  const margin = 3.2;
  const positions = [];
  const colors = [];
  const ice = new THREE.Color(0x9fe8ff).multiplyScalar(0.55);
  const pushLine = (x1, y1, z1, x2, y2, z2) => {
    positions.push(x1, y1, z1, x2, y2, z2);
    colors.push(ice.r, ice.g, ice.b, ice.r, ice.g, ice.b);
  };
  for (const [x, z] of [[minX - margin, minZ - margin], [maxX + margin, minZ - margin], [minX - margin, maxZ + margin], [maxX + margin, maxZ + margin]]) {
    pushLine(x, 0.02, z, x, fiducialHeight, z);
    pushLine(x, fiducialHeight, z, x + Math.sign(-x || 1) * 1.1, fiducialHeight, z);
    pushLine(x, fiducialHeight, z, x, fiducialHeight, z + Math.sign(-z || 1) * 1.1);
    pushLine(x, fiducialHeight * 0.5, z + 0.22, x, fiducialHeight * 0.5, z - 0.22);
  }
  const fiducialGeometry = new THREE.BufferGeometry();
  fiducialGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  fiducialGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const fiducials = new THREE.LineSegments(
    fiducialGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  fiducials.name = 'site-fiducials';
  fiducials.frustumCulled = false;
  root.add(fiducials);

  const capPositions = new Float32Array(12);
  const capColors = new Float32Array(12);
  const capColor = new THREE.Color(0x9fe8ff);
  [[minX - margin, minZ - margin], [maxX + margin, minZ - margin], [minX - margin, maxZ + margin], [maxX + margin, maxZ + margin]]
    .forEach(([x, z], index) => {
      capPositions[index * 3] = x;
      capPositions[index * 3 + 1] = fiducialHeight;
      capPositions[index * 3 + 2] = z;
      capColors[index * 3] = capColor.r;
      capColors[index * 3 + 1] = capColor.g;
      capColors[index * 3 + 2] = capColor.b;
    });
  const capGeometry = new THREE.BufferGeometry();
  capGeometry.setAttribute('position', new THREE.BufferAttribute(capPositions, 3));
  capGeometry.setAttribute('color', new THREE.BufferAttribute(capColors, 3));
  const caps = new THREE.Points(
    capGeometry,
    new THREE.PointsMaterial({
      size: 0.18,
      map: context.glowTexture || null,
      transparent: true,
      opacity: 0.8,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  caps.name = 'fiducial-caps';
  caps.frustumCulled = false;
  root.add(caps);

  /* ---------------------------- domain labels ---------------------------- */
  const domainNames = DOMAIN_LABELS[definition.id] || [];
  const labelRoot = context.overlayPivot || root;
  const labelSprites = [];
  const tickPositions = [];
  const tickColors = [];
  let labelTickGeometry = null;
  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const members = assets.filter((asset) => asset.domain === domain && asset.role !== 'gmc' && asset.role !== 'noise');
    if (members.length === 0) continue;
    let sumX = 0;
    let sumZ = 0;
    let topY = -Infinity;
    for (const member of members) {
      const object = assetObjects.get(member.id);
      const x = object ? object.position.x : member.position[0];
      const y = object ? object.position.y : member.position[1];
      const z = object ? object.position.z : member.position[2];
      sumX += x;
      sumZ += z;
      topY = Math.max(topY, y);
    }
    const centerX = sumX / members.length;
    const centerZ = sumZ / members.length;
    const color = domainColors[domain % Math.max(1, domainColors.length)] || brass;
    const texture = createLabelTexture(`D${domain + 1}`, domainNames[domain] || 'SYNC DOMAIN', `#${color.getHexString()}`);
    if (!texture) continue;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.82,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false
    }));
    const baseY = topY + lift + 1.55;
    sprite.position.set(centerX, baseY, centerZ);
    sprite.scale.set(1.62, 0.61, 1);
    sprite.userData.members = members;
    sprite.userData.phase = domain * 0.9;
    sprite.userData.tickOffset = tickPositions.length;
    sprite.name = `domain-label-D${domain + 1}`;
    labelRoot.add(sprite);
    labelSprites.push(sprite);
    const dim = color.clone().multiplyScalar(0.6);
    tickPositions.push(centerX, baseY - 0.72, centerZ, centerX, baseY - 0.3, centerZ);
    tickColors.push(dim.r, dim.g, dim.b, dim.r, dim.g, dim.b);
  }
  if (tickPositions.length) {
    labelTickGeometry = new THREE.BufferGeometry();
    labelTickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
    labelTickGeometry.setAttribute('color', new THREE.Float32BufferAttribute(tickColors, 3));
    const ticks = new THREE.LineSegments(
      labelTickGeometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.4,
        depthTest: false,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      })
    );
    ticks.name = 'domain-label-ticks';
    ticks.frustumCulled = false;
    labelRoot.add(ticks);
  }

  /* ------------------------------- holo core ------------------------------- */
  const gmc = assets.find((asset) => asset.role === 'gmc');
  let holo = null;
  if (gmc && assetObjects.has(gmc.id)) {
    holo = new THREE.Group();
    holo.name = 'gmc-hologram';
    const ringMaterial = new THREE.LineBasicMaterial({
      color: definition.theme.accent || 0xd9a45b,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const ringGroup = new THREE.Group();
    for (const [radius, y] of [[0.62, 0], [0.5, 0.28], [0.34, 0.56]]) {
      const points = [];
      for (let index = 0; index < 64; index += 1) {
        const angle = (index / 64) * Math.PI * 2;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      ringGroup.add(new THREE.LineLoop(geometry, ringMaterial));
    }
    const verticalPoints = [];
    for (let index = 0; index < 64; index += 1) {
      const angle = (index / 64) * Math.PI * 2;
      verticalPoints.push(new THREE.Vector3(Math.cos(angle) * 0.46, 0.28 + Math.sin(angle) * 0.46, 0));
    }
    const verticalGeometry = new THREE.BufferGeometry().setFromPoints(verticalPoints);
    ringGroup.add(new THREE.LineLoop(verticalGeometry, ringMaterial));
    const beam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.05, 0), new THREE.Vector3(0, 0.92, 0)]),
      new THREE.LineBasicMaterial({
        color: 0x9fe8ff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    const core = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.18, 0)),
      new THREE.LineBasicMaterial({
        color: 0x9fe8ff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    core.position.y = 0.36;
    const halo = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.36, 0], 3)),
      new THREE.PointsMaterial({
        size: 0.5,
        map: context.glowTexture || null,
        transparent: true,
        opacity: 0.5,
        color: 0x9fe8ff,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    holo.add(ringGroup, beam, core, halo);
    holo.userData.ringGroup = ringGroup;
    holo.userData.core = core;
    holo.userData.halo = halo;
    holo.scale.setScalar(0.85);
    root.add(holo);
  }

  /* -------------------------------- update -------------------------------- */
  const matrix = new THREE.Matrix4();
  const dummy = new THREE.Object3D();
  const bellyPoint = new THREE.Vector3();
  const bellyOffset = new THREE.Vector3(0, 0.14, 0.42);
  let stateRefreshClock = -1;
  let labelFrame = 0;

  function assetMatrix(asset) {
    const object = assetObjects.get(asset.id);
    if (!object) return null;
    object.updateMatrix();
    return object.matrix;
  }

  function refreshStateColors(clock) {
    if (stateRefreshClock >= 0 && clock - stateRefreshClock < 0.6) return;
    stateRefreshClock = clock;
    const resolve = (asset) => context.getEffectiveState?.(asset) ?? asset.state;
    let screensDirty = false;
    let stripsDirty = false;
    let fansDirty = false;
    let discsDirty = false;
    let belliesDirty = false;

    if (screens) {
      for (const binding of screenBindings) {
        const state = resolve(binding.asset);
        if (binding.state === state) continue;
        binding.state = state;
        binding.color = binding.asset.role === 'gmc'
          ? brass.clone()
          : stateTint(binding.asset, domainColor(binding.asset), state).lerp(new THREE.Color(0xffffff), 0.25);
        screens.setColorAt(binding.index, binding.color);
        screensDirty = true;
      }
      if (screensDirty && screens.instanceColor) screens.instanceColor.needsUpdate = true;
    }

    if (strips) {
      for (const binding of stripBindings) {
        const state = resolve(binding.asset);
        if (binding.state === state) continue;
        binding.state = state;
        binding.color = (binding.asset.role === 'gmc'
          ? brass.clone()
          : stateTint(binding.asset, domainColor(binding.asset), state)).multiplyScalar(0.9);
        strips.setColorAt(binding.index, binding.color);
        stripsDirty = true;
      }
      if (stripsDirty && strips.instanceColor) strips.instanceColor.needsUpdate = true;
    }

    if (fans) {
      for (let index = 0; index < fanBindings.length; index += 1) {
        const binding = fanBindings[index];
        const state = resolve(binding.asset);
        if (binding.state === state) continue;
        binding.state = state;
        binding.color = stateTint(binding.asset, domainColor(binding.asset), state).multiplyScalar(0.9);
        fans.setColorAt(index, binding.color);
        if (fanRings) fanRings.setColorAt(index, binding.color);
        fansDirty = true;
      }
      if (fansDirty && fans.instanceColor) fans.instanceColor.needsUpdate = true;
      if (fansDirty && fanRings?.instanceColor) fanRings.instanceColor.needsUpdate = true;
    }

    if (discs) {
      for (const binding of discBindings) {
        const state = resolve(binding.asset);
        if (binding.state === state) continue;
        binding.state = state;
        binding.color = stateTint(binding.asset, domainColor(binding.asset), state);
        discs.setColorAt(binding.index, binding.color);
        discsDirty = true;
      }
      if (discsDirty && discs.instanceColor) discs.instanceColor.needsUpdate = true;
    }

    if (bellies) {
      const colors = bellies.geometry.attributes.color;
      for (let index = 0; index < bellyBindings.length; index += 1) {
        const binding = bellyBindings[index];
        const state = resolve(binding.asset);
        if (binding.state === state) continue;
        binding.state = state;
        binding.color = stateTint(binding.asset, domainColor(binding.asset), state);
        colors.setXYZ(index, binding.color.r, binding.color.g, binding.color.b);
        belliesDirty = true;
      }
      if (belliesDirty) colors.needsUpdate = true;
    }
  }

  function update(delta, time) {
    const clock = Number.isFinite(time) ? time : 0;
    refreshStateColors(clock);

    if (screens) {
      for (const binding of screenBindings) {
        const base = assetMatrix(binding.asset);
        if (!base) continue;
        matrix.multiplyMatrices(base, binding.local);
        screens.setMatrixAt(binding.index, matrix);
      }
      screens.instanceMatrix.needsUpdate = true;
      screens.material.opacity = 0.72 + Math.sin(clock * 1.7) * 0.08;
    }

    if (strips) {
      for (const binding of stripBindings) {
        const base = assetMatrix(binding.asset);
        if (!base) continue;
        matrix.multiplyMatrices(base, binding.local);
        strips.setMatrixAt(binding.index, matrix);
      }
      strips.instanceMatrix.needsUpdate = true;
    }

    if (discs) {
      for (const binding of discBindings) {
        const base = assetMatrix(binding.asset);
        if (!base) continue;
        dummy.position.set(0, 0.03, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(binding.radius, 1, binding.radius);
        dummy.updateMatrix();
        matrix.multiplyMatrices(base, dummy.matrix);
        discs.setMatrixAt(binding.index, matrix);
      }
      discs.instanceMatrix.needsUpdate = true;
      discs.material.opacity = 0.3 + (0.5 + 0.5 * Math.sin(clock * 1.6)) * 0.16;
    }

    if (bellies) {
      const positions = bellies.geometry.attributes.position;
      for (let index = 0; index < bellyBindings.length; index += 1) {
        const binding = bellyBindings[index];
        const object = assetObjects.get(binding.asset.id);
        if (!object) continue;
        object.updateMatrix();
        bellyPoint.copy(bellyOffset).applyMatrix4(object.matrix);
        positions.setXYZ(index, bellyPoint.x, bellyPoint.y, bellyPoint.z);
      }
      positions.needsUpdate = true;
      bellies.material.opacity = 0.5 + (0.5 + 0.5 * Math.sin(clock * 2.4)) * 0.2;
    }

    if (contactShadows) {
      for (let index = 0; index < shadowBindings.length; index += 1) {
        const binding = shadowBindings[index];
        const object = assetObjects.get(binding.asset.id);
        if (!object) continue;
        const scale = binding.radius * (binding.asset.scale || 1);
        dummy.position.set(object.position.x, contactY, object.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(scale, 1, scale);
        dummy.updateMatrix();
        contactShadows.setMatrixAt(index, dummy.matrix);
      }
      contactShadows.instanceMatrix.needsUpdate = true;
    }

    if (fans) {
      for (let index = 0; index < fanBindings.length; index += 1) {
        const binding = fanBindings[index];
        const base = assetMatrix(binding.asset);
        if (!base) continue;
        dummy.position.copy(binding.pos);
        dummy.rotation.set(0, clock * 0.35 + binding.phase * Math.PI * 2, 0);
        dummy.scale.set(binding.radius, binding.height, binding.radius);
        dummy.updateMatrix();
        matrix.multiplyMatrices(base, dummy.matrix);
        fans.setMatrixAt(index, matrix);
        if (fanRings) {
          dummy.position.set(binding.pos.x, binding.pos.y - binding.height, binding.pos.z);
          dummy.rotation.set(0, 0, 0);
          const ringScale = binding.radius * (0.96 + Math.sin(clock * 1.2 + binding.phase * Math.PI * 2) * 0.05);
          dummy.scale.set(ringScale, 1, ringScale);
          dummy.updateMatrix();
          matrix.multiplyMatrices(base, dummy.matrix);
          fanRings.setMatrixAt(index, matrix);
        }
      }
      fans.instanceMatrix.needsUpdate = true;
      fans.material.opacity = 0.065 + (0.5 + 0.5 * Math.sin(clock * 1.2)) * 0.03;
      if (fanRings) {
        fanRings.instanceMatrix.needsUpdate = true;
        fanRings.material.opacity = 0.18 + (0.5 + 0.5 * Math.sin(clock * 1.1)) * 0.08;
      }
    }

    if (sweeps) {
      for (let index = 0; index < sweepBindings.length; index += 1) {
        const binding = sweepBindings[index];
        const base = assetMatrix(binding.asset);
        if (!base) continue;
        dummy.position.copy(binding.pos);
        dummy.rotation.set(0, clock * binding.speed + binding.phase, 0);
        dummy.scale.set(binding.radius, 1, binding.radius);
        dummy.updateMatrix();
        matrix.multiplyMatrices(base, dummy.matrix);
        sweeps.setMatrixAt(index, matrix);
      }
      sweeps.instanceMatrix.needsUpdate = true;
      sweeps.material.opacity = 0.12 + (0.5 + 0.5 * Math.sin(clock * 0.9)) * 0.05;
    }

    if (holo && gmc) {
      const object = assetObjects.get(gmc.id);
      if (object) {
        holo.position.set(
          object.position.x,
          object.position.y + lift + 1.35,
          object.position.z
        );
      }
      holo.userData.ringGroup.rotation.y = clock * 0.32;
      holo.userData.core.rotation.set(clock * 0.6, clock * 0.9, 0);
      const pulse = 0.9 + Math.sin(clock * 2.1) * 0.15;
      holo.userData.halo.scale.setScalar(pulse);
    }

    labelFrame += 1;
    const refreshPositions = labelFrame % 3 === 0 || labelFrame < 3;
    for (const sprite of labelSprites) {
      if (refreshPositions) {
        const members = sprite.userData.members || [];
        let sumX = 0;
        let sumZ = 0;
        let maxY = -Infinity;
        for (let index = 0; index < members.length; index += 1) {
          const member = members[index];
          const object = assetObjects.get(member.id);
          const x = object ? object.position.x : member.position[0];
          const y = object ? object.position.y : member.position[1];
          const z = object ? object.position.z : member.position[2];
          sumX += x;
          sumZ += z;
          if (y > maxY) maxY = y;
        }
        const count = members.length || 1;
        sprite.userData.centerX = sumX / count;
        sprite.userData.centerZ = sumZ / count;
        sprite.userData.baseY = (Number.isFinite(maxY) ? maxY : 0) + lift + 1.55;
      }
      const centerX = sprite.userData.centerX ?? sprite.position.x;
      const centerZ = sprite.userData.centerZ ?? sprite.position.z;
      const baseY = sprite.userData.baseY ?? sprite.position.y;
      let sizeFactor = 1;
      if (context.camera) {
        const distance = sprite.position.distanceTo(context.camera.position);
        sizeFactor = Math.min(2.6, Math.max(0.9, distance / 19));
        const fade = Math.min(1, Math.max(0, (distance - 7) / 9));
        sprite.material.opacity = fade * 0.9;
        sprite.visible = fade > 0.02;
      }
      sprite.scale.set(1.62 * sizeFactor, 0.61 * sizeFactor, 1);
      sprite.position.set(
        centerX,
        baseY + Math.sin(clock * 0.6 + sprite.userData.phase) * 0.05,
        centerZ
      );
      if (refreshPositions) {
        const offset = sprite.userData.tickOffset;
        if (labelTickGeometry && offset !== undefined) {
          const tick = labelTickGeometry.attributes.position;
          const drop = 0.78 * sizeFactor;
          tick.setXYZ(offset / 3, centerX, baseY - drop, centerZ);
          tick.setXYZ(offset / 3 + 1, centerX, baseY - drop + 0.42 * sizeFactor, centerZ);
          tick.needsUpdate = true;
        }
      }
    }
  }

  update(0, 0);

  return { root, update };
}
