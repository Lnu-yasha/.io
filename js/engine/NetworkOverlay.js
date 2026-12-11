import * as THREE from '../../vendor/three.module.js';
import { createSeededRandom, disposeObject } from './assets.js';
import {
  buildTopology,
  collectNeighborhood,
  collectDownstream,
  directRelations,
  findUpstreamChain,
  edgeQualityAt,
  edgeStatusFor,
  injectionPhase,
  injectionQualityFactor,
  nodeHealthAt,
  hashString
} from './topology.js';

const DOMAIN_HEX = ['#6fe3c1', '#e2b25c', '#7fb7ff', '#f29b9b', '#b8d98d'];
const TAU = Math.PI * 2;
const SEGMENTS = 22;
const LANE_OFFSET = 0.06;
const EDGE_BASE_COLOR = new THREE.Color(0x8fb0a8);
const IVORY = new THREE.Color(0xffe9b5);
const AMBER = new THREE.Color(0xe2b25c);
const ALERT = new THREE.Color(0xff7a62);
const TELEMETRY_COLOR = new THREE.Color(0x9fc3ba);
const ACT_VISIBILITY = {
  hero: { nodes: 0.48, links: 0.52, flow: 0.55, fault: 0.3 },
  field: { nodes: 0.42, links: 0.42, flow: 0.42, fault: 0.3 },
  hierarchy: { nodes: 0.9, links: 0.95, flow: 0.82, fault: 0.5 },
  topology: { nodes: 1, links: 1, flow: 1, fault: 0.9 },
  cadence: { nodes: 0.8, links: 0.9, flow: 1, fault: 0.55 },
  state: { nodes: 0.9, links: 0.9, flow: 0.8, fault: 1 },
  evidence: { nodes: 0.7, links: 0.72, flow: 0.78, fault: 0.6 }
};
const ROLE_SCALE = { gmc: 1.55, ch: 1.18, cm: 0.92 };
const ROLE_HALO = { gmc: 0.88, ch: 0.64, cm: 0.44 };
const ROLE_RING = { gmc: 1.15, ch: 0.88, cm: 0.62 };

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function mixToward(color, target, amount) {
  return color.clone().lerp(target, clamp(amount, 0, 1));
}

function assetVector(asset, lift = 0.04) {
  return new THREE.Vector3(asset.position[0], asset.position[1] + lift, asset.position[2]);
}

function appendSegment(positions, colors, start, end, color) {
  positions.push(start.x, start.y, start.z, end.x, end.y, end.z);
  colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
}

function makeLineSegments(name, positions, colors, opacity = 0) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.NormalBlending
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = name;
  lines.frustumCulled = false;
  return lines;
}

function createHaloMaterial(glowTexture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: glowTexture || null },
      uScale: { value: 2200 },
      uOpacity: { value: 0 },
      uTime: { value: 0 }
    },
    vertexShader: `
      uniform float uScale;
      uniform float uTime;
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      varying vec3 vColor;
      varying float vPulse;
      void main() {
        vColor = aColor;
        float pulse = 0.74 + 0.26 * sin(uTime * 1.35 + aPhase * 6.28318);
        vPulse = pulse;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale * pulse / max(0.001, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vPulse;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float alpha = tex.a * uOpacity * (0.5 + 0.5 * vPulse);
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(vColor * tex.rgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
}

function createDomainRings(definition, random) {
  const positions = [];
  const colors = [];
  const assets = definition.scene.assets;
  const domainCount = definition.scale.domains;

  for (let domain = 0; domain < domainCount; domain += 1) {
    const members = assets.filter((asset) => asset.domain === domain && asset.role !== 'gmc' && asset.role !== 'noise');
    if (members.length === 0) continue;
    const center = members.reduce((sum, asset) => sum.add(assetVector(asset, 0)), new THREE.Vector3())
      .multiplyScalar(1 / members.length);
    const radius = Math.max(1.25, ...members.map((asset) => Math.hypot(
      asset.position[0] - center.x,
      asset.position[2] - center.z
    ) + 0.8));
    const y = Math.max(...members.map((asset) => asset.position[1])) + 0.035;
    const color = new THREE.Color(definition.theme.domainColors[domain] || DOMAIN_HEX[domain % DOMAIN_HEX.length]);
    const ringColor = color.clone().multiplyScalar(0.72);
    const segments = 96;
    for (let index = 0; index < segments; index += 1) {
      const a = (index / segments) * Math.PI * 2;
      const b = ((index + 1) / segments) * Math.PI * 2;
      appendSegment(positions, colors,
        new THREE.Vector3(center.x + Math.cos(a) * radius, y, center.z + Math.sin(a) * radius),
        new THREE.Vector3(center.x + Math.cos(b) * radius, y, center.z + Math.sin(b) * radius),
        ringColor);
    }
    const arcStart = random() * Math.PI * 2;
    const arcLength = Math.PI * 1.35;
    const arcSegments = 48;
    for (let index = 0; index < arcSegments; index += 1) {
      const a = arcStart + (index / arcSegments) * arcLength;
      const b = arcStart + ((index + 1) / arcSegments) * arcLength;
      appendSegment(positions, colors,
        new THREE.Vector3(center.x + Math.cos(a) * radius * 1.08, y + 0.005, center.z + Math.sin(a) * radius * 1.08),
        new THREE.Vector3(center.x + Math.cos(b) * radius * 1.08, y + 0.005, center.z + Math.sin(b) * radius * 1.08),
        color);
    }
  }

  return makeLineSegments('domain-rings', positions, colors);
}

function createTemperatureWave(definition) {
  const assets = definition.scene.assets.filter((asset) => asset.role !== 'gmc');
  const target = assets.reduce((warmest, asset) => {
    const temperature = Number.parseFloat(asset.telemetry?.temperature);
    const warmestTemperature = Number.parseFloat(warmest?.telemetry?.temperature);
    return Number.isFinite(temperature) && temperature > (warmestTemperature || -Infinity) ? asset : warmest;
  }, assets[0]);
  const group = new THREE.Group();
  group.name = 'temperature-wave';
  if (target) group.position.copy(assetVector(target, 0.035));

  const materialOptions = {
    color: 0xe2b25c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  };
  const first = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.0, 128), new THREE.MeshBasicMaterial(materialOptions));
  const second = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.0, 128), new THREE.MeshBasicMaterial(materialOptions));
  first.rotation.x = second.rotation.x = -Math.PI / 2;
  first.position.y = 0.005;
  group.add(first, second);
  return { group, first, second, target };
}

function updateIsolationMarker(marker, target, assetObjects) {
  marker.target = target;
  const targetId = typeof target === 'string' ? target : target?.id;
  const object = targetId ? assetObjects?.get(targetId) : target?.isObject3D ? target : null;
  const fallback = target?.isObject3D ? target.position : target?.position;
  const targetX = object?.position?.x ?? fallback?.[0] ?? 0;
  const targetY = object?.position?.y ?? fallback?.[1] ?? 0.8;
  const targetZ = object?.position?.z ?? fallback?.[2] ?? 0;
  marker.group.position.set(targetX, 0, targetZ);
  marker.torus.position.y = targetY;
  const height = targetY + 0.4;
  const position = marker.beam.geometry.attributes.position;
  position.setXYZ(0, 0, 0.02, 0);
  position.setXYZ(1, 0, height, 0);
  position.needsUpdate = true;
  marker.beam.geometry.computeBoundingSphere();
}

function createIsolationMarker(definition) {
  const assets = definition.scene.assets;
  const target = assets.find((asset) => asset.state === 'isolated')
    || assets.find((asset) => asset.state === 'malicious')
    || assets.find((asset) => asset.role === 'noise');
  const group = new THREE.Group();
  group.name = 'isolation-marker';
  group.visible = false;

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7a62,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const torusMaterial = ringMaterial.clone();
  const beamMaterial = new THREE.LineBasicMaterial({
    color: 0xff7a62,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.525, 48), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.008, 6, 48), torusMaterial);
  torus.rotation.x = Math.PI / 2;
  const beam = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, 1.2, 0)]),
    beamMaterial
  );
  group.add(ring, torus, beam);
  const marker = { group, target: null, ring, torus, beam, ringMaterial, torusMaterial, beamMaterial };
  updateIsolationMarker(marker, target);
  return marker;
}

function createTopologyDeck(topology) {
  const positions = [];
  const colors = [];
  const nodes = topology.nodes;
  if (nodes.length === 0) return makeLineSegments('topology-deck', positions, colors);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.ground.x);
    maxX = Math.max(maxX, node.ground.x);
    minZ = Math.min(minZ, node.ground.z);
    maxZ = Math.max(maxZ, node.ground.z);
  }
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const radius = Math.max(maxX - minX, maxZ - minZ) * 0.62 + 2.4;
  const y = 0.012;
  const base = new THREE.Color(0x8fb3a8).multiplyScalar(0.55);
  const faint = new THREE.Color(0x8fb3a8).multiplyScalar(0.22);
  const push = (x1, z1, x2, z2, color) => {
    positions.push(x1, y, z1, x2, y, z2);
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
  };
  for (const fraction of [0.34, 0.56, 0.78, 1]) {
    const r = radius * fraction;
    const segments = 128;
    for (let index = 0; index < segments; index += 1) {
      const a = (index / segments) * TAU;
      const b = ((index + 1) / segments) * TAU;
      push(centerX + Math.cos(a) * r, centerZ + Math.sin(a) * r,
        centerX + Math.cos(b) * r, centerZ + Math.sin(b) * r, fraction === 1 ? base : faint);
    }
  }
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * TAU;
    push(centerX + Math.cos(angle) * radius * 0.8, centerZ + Math.sin(angle) * radius * 0.8,
      centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius, faint);
  }
  push(centerX - radius, centerZ, centerX + radius, centerZ, base);
  push(centerX, centerZ - radius, centerX, centerZ + radius, base);
  for (let offset = -radius + 2; offset <= radius - 2; offset += 2.5) {
    push(centerX + offset, centerZ - 0.18, centerX + offset, centerZ + 0.18, base);
    push(centerX - 0.18, centerZ + offset, centerX + 0.18, centerZ + offset, base);
  }
  const deck = makeLineSegments('topology-deck', positions, colors);
  deck.position.y = 0.001;
  return deck;
}

/**
 * Topology + data-flow field for one scenario.
 * Edges mirror GMC → CH → CM business links; particles ride exactly those edges.
 */
export function createNetworkOverlay(context, definition = context.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('createNetworkOverlay requires a scenario definition');
  }
  const root = new THREE.Group();
  root.name = 'network-overlay';
  const random = createSeededRandom(definition.scene.seed);
  const sharedTextures = context.sharedTextures || new Set([context.glowTexture]);
  const topology = buildTopology(definition);
  const cadence = topology.cadence;
  const lift = topology.lift;
  const domainColors = definition.theme.domainColors?.map((hex) => new THREE.Color(hex))
    || DOMAIN_HEX.map((hex) => new THREE.Color(hex));
  const refColor = new THREE.Color(definition.theme.accent || '#d9a45b').lerp(IVORY, 0.25);

  const rings = createDomainRings(definition, random);
  const heat = createTemperatureWave(definition);
  const isolation = createIsolationMarker(definition);
  const deck = createTopologyDeck(topology);

  /* ------------------------------- nodes ------------------------------- */
  const nodeRuntime = topology.nodes.map((node, index) => ({
    node,
    index,
    phase: (index * 0.37) % 1,
    haloSize: ROLE_HALO[node.role] || ROLE_HALO.cm,
    coreScale: ROLE_SCALE[node.role] || ROLE_SCALE.cm,
    ringScale: ROLE_RING[node.role] || ROLE_RING.cm,
    health: 100,
    runtimeState: node.state
  }));

  for (const runtime of nodeRuntime) {
    runtime.node.__runtime = runtime;
    runtime.healthProxy = { ...runtime.node };
    runtime.effTime = -1;
    runtime.effState = null;
    runtime.effQuality = null;
    runtime.effCycle = null;
  }

  const coreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    toneMapped: false,
    depthWrite: false
  });
  const coreMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.2, 0),
    coreMaterial,
    Math.max(1, nodeRuntime.length)
  );
  coreMesh.name = 'node-cores';
  coreMesh.frustumCulled = false;
  coreMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const haloGeometry = new THREE.BufferGeometry();
  const haloPositions = new Float32Array(nodeRuntime.length * 3);
  const haloColors = new Float32Array(nodeRuntime.length * 3);
  const haloSizes = new Float32Array(nodeRuntime.length);
  const haloPhases = new Float32Array(nodeRuntime.length);
  haloGeometry.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3));
  haloGeometry.setAttribute('aColor', new THREE.BufferAttribute(haloColors, 3));
  haloGeometry.setAttribute('aSize', new THREE.BufferAttribute(haloSizes, 1));
  haloGeometry.setAttribute('aPhase', new THREE.BufferAttribute(haloPhases, 1));
  const haloMaterial = createHaloMaterial(context.glowTexture);
  const halos = new THREE.Points(haloGeometry, haloMaterial);
  halos.name = 'node-halos';
  halos.frustumCulled = false;

  const stalkGeometry = new THREE.BufferGeometry();
  const stalkPositions = new Float32Array(nodeRuntime.length * 6);
  const stalkColors = new Float32Array(nodeRuntime.length * 6);
  stalkGeometry.setAttribute('position', new THREE.BufferAttribute(stalkPositions, 3));
  stalkGeometry.setAttribute('color', new THREE.BufferAttribute(stalkColors, 3));
  const stalkMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const stalks = new THREE.LineSegments(stalkGeometry, stalkMaterial);
  stalks.name = 'node-stalks';
  stalks.frustumCulled = false;

  const baseRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const baseRings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(1, 0.012, 4, 56),
    baseRingMaterial,
    Math.max(1, nodeRuntime.length)
  );
  baseRings.name = 'node-rings';
  baseRings.frustumCulled = false;
  baseRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const proxyGeometry = new THREE.SphereGeometry(1, 8, 6);
  const pickTargets = [];
  for (const runtime of nodeRuntime) {
    const proxy = new THREE.Mesh(proxyGeometry, proxyMaterial);
    proxy.name = `node-proxy-${runtime.node.id}`;
    proxy.userData.assetId = runtime.node.id;
    proxy.scale.setScalar(runtime.node.role === 'gmc' ? 0.95 : runtime.node.role === 'ch' ? 0.8 : 0.62);
    proxy.position.copy(runtime.node.anchor);
    root.add(proxy);
    pickTargets.push(proxy);
  }

  const edgeProxy = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
    proxyMaterial,
    Math.max(2, topology.edges.length * 2)
  );
  edgeProxy.name = 'edge-proxies';
  edgeProxy.frustumCulled = false;
  edgeProxy.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  edgeProxy.userData.edgeIdByInstance = topology.edges.flatMap((edge) => [edge.id, edge.id]);
  root.add(edgeProxy);
  pickTargets.push(edgeProxy);

  const nodesGroup = new THREE.Group();
  nodesGroup.name = 'topology-nodes';
  nodesGroup.add(coreMesh, halos, stalks, baseRings);

  /* ------------------------------- edges ------------------------------- */
  const verticesPerEdge = SEGMENTS * 2;
  const baseLinePositions = new Float32Array(topology.edges.length * verticesPerEdge * 3);
  const baseLineColors = new Float32Array(topology.edges.length * verticesPerEdge * 3);
  const linksGeometry = new THREE.BufferGeometry();
  linksGeometry.setAttribute('position', new THREE.BufferAttribute(baseLinePositions, 3));
  linksGeometry.setAttribute('color', new THREE.BufferAttribute(baseLineColors, 3));
  const linksMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const links = new THREE.LineSegments(linksGeometry, linksMaterial);
  links.name = 'topology-links';
  links.frustumCulled = false;

  const runtimeEdges = topology.edges.map((edge) => ({
    edge,
    base: new Float32Array((SEGMENTS + 1) * 3),
    laneA: new Float32Array((SEGMENTS + 1) * 3),
    laneB: new Float32Array((SEGMENTS + 1) * 3),
    hasLaneB: edge.kind === 'member',
    status: 'nominal',
    quality: edge.quality,
    syncColor: new THREE.Color(),
    telemetryColor: new THREE.Color(),
    emphasis: 1,
    speedFactor: 1
  }));
  const edgeIndexById = new Map(runtimeEdges.map((runtime, index) => [runtime.edge.id, index]));

  /* ------------------------------- flow ------------------------------- */
  const particles = [];
  for (const runtime of runtimeEdges) {
    const { edge } = runtime;
    const density = clamp(edge.density, 0.8, 2.6);
    const syncCount = clamp(Math.round(4 + density * 1.9), 4, 10);
    for (let i = 0; i < syncCount; i += 1) {
      particles.push({
        edge: runtime,
        lane: 0,
        dir: 1,
        phase: (i / syncCount + random() * 0.35) % 1,
        trail: 0.06 + random() * 0.06,
        speedJitter: 0.9 + random() * 0.2,
        kind: edge.kind === 'reference' ? 'reference' : 'sync'
      });
    }
    if (runtime.hasLaneB) {
      const telemetryCount = clamp(Math.round(2 + edge.rate), 2, 6);
      for (let i = 0; i < telemetryCount; i += 1) {
        particles.push({
          edge: runtime,
          lane: 1,
          dir: -1,
          phase: (i / telemetryCount + random() * 0.4) % 1,
          trail: 0.05 + random() * 0.04,
          speedJitter: 0.9 + random() * 0.2,
          kind: 'telemetry'
        });
      }
    }
  }

  const streakPositions = new Float32Array(particles.length * 6);
  const streakColors = new Float32Array(particles.length * 6);
  const streakGeometry = new THREE.BufferGeometry();
  streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
  streakGeometry.setAttribute('color', new THREE.BufferAttribute(streakColors, 3));
  const streakMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const streaks = new THREE.LineSegments(streakGeometry, streakMaterial);
  streaks.name = 'data-flow-streaks';
  streaks.frustumCulled = false;

  const headGeometry = new THREE.BufferGeometry();
  const headPositions = new Float32Array(particles.length * 3);
  const headColors = new Float32Array(particles.length * 3);
  headGeometry.setAttribute('position', new THREE.BufferAttribute(headPositions, 3));
  headGeometry.setAttribute('color', new THREE.BufferAttribute(headColors, 3));
  const headMaterial = new THREE.PointsMaterial({
    size: 0.34,
    map: context.glowTexture || null,
    transparent: true,
    opacity: 0,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const pulses = new THREE.Points(headGeometry, headMaterial);
  pulses.name = 'pulses';
  pulses.frustumCulled = false;

  const ringPulses = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.22, 0.014, 4, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    Math.max(1, topology.edges.length)
  );
  ringPulses.name = 'ring-pulses';
  ringPulses.frustumCulled = false;
  ringPulses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const flowGroup = new THREE.Group();
  flowGroup.name = 'data-flow';
  flowGroup.add(streaks, pulses, ringPulses);

  /* --------------------------- selection / trace --------------------------- */
  const highlightGeometry = new THREE.BufferGeometry();
  const highlightPositions = new Float32Array(Math.max(1, topology.edges.length * SEGMENTS * 2 * 3));
  highlightGeometry.setAttribute('position', new THREE.BufferAttribute(highlightPositions, 3));
  highlightGeometry.setDrawRange(0, 0);
  const highlightMaterial = new THREE.LineBasicMaterial({
    color: 0xffe9b5,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const highlight = new THREE.LineSegments(highlightGeometry, highlightMaterial);
  highlight.name = 'selected-links';
  highlight.frustumCulled = false;

  /* ------------------------------- faults ------------------------------- */
  const faultMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const faultMarkers = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.34, 0.016, 4, 40),
    faultMaterial,
    Math.max(1, topology.nodes.length)
  );
  faultMarkers.name = 'fault-markers';
  faultMarkers.frustumCulled = false;
  faultMarkers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const faultGroup = new THREE.Group();
  faultGroup.name = 'fault-layer';
  faultGroup.add(faultMarkers);

  /* ------------------------------- heat ------------------------------- */
  const heatGeometry = new THREE.BufferGeometry();
  const heatPositions = new Float32Array(nodeRuntime.length * 3);
  const heatColors = new Float32Array(nodeRuntime.length * 3);
  const heatSizes = new Float32Array(nodeRuntime.length);
  const heatPhases = new Float32Array(nodeRuntime.length);
  heatGeometry.setAttribute('position', new THREE.BufferAttribute(heatPositions, 3));
  heatGeometry.setAttribute('aColor', new THREE.BufferAttribute(heatColors, 3));
  heatGeometry.setAttribute('aSize', new THREE.BufferAttribute(heatSizes, 1));
  heatGeometry.setAttribute('aPhase', new THREE.BufferAttribute(heatPhases, 1));
  const heatMaterial = createHaloMaterial(context.glowTexture);
  const heatPoints = new THREE.Points(heatGeometry, heatMaterial);
  heatPoints.name = 'heat-field';
  heatPoints.frustumCulled = false;

  root.add(rings, links, nodesGroup, flowGroup, highlight, faultGroup, heat.group, heatPoints, isolation.group, deck);

  /* ------------------------------- state ------------------------------- */
  const intervals = [...cadence];
  const visibility = { nodes: 0, links: 0, flow: 0, fault: 0 };
  const layers = { nodes: true, links: true, flow: true, status: true, fault: true, heat: false };
  let mode = 'fusion';
  let actId = 'hero';
  let actTime = 0;
  let flowTime = 0;
  let flowSpeed = 1;
  let flowPaused = false;
  let quality = 'desktop';
  let selectedAssetId = null;
  let selectedEdgeId = null;
  let topoDepth = 1;
  let linkFilter = 'all';
  let traceEdgeIds = new Set();
  let traceNodes = new Set();
  let historyEdges = new Set();
  let historyNodes = new Set();
  let focusNodes = new Set();
  let focusEdges = new Set();
  let impactNodes = new Set();
  let colorsDirty = true;
  let colorClock = 0;
  let isolationOpacity = 0;
  let disposed = false;
  let activeParticleCount = particles.length;

  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();
  const direction = new THREE.Vector3();
  const startPoint = new THREE.Vector3();
  const endPoint = new THREE.Vector3();
  const midPoint = new THREE.Vector3();

  function layerFactor(name) {
    return layers[name] ? 1 : 0;
  }

  /* -------------------------- anomaly lifecycle -------------------------- */
  const RECOVERY_CYCLE = 84;
  const DEGRADED_SPAN = 20;
  const COMPENSATION_SPAN = 12;

  function nodeLifecycle(node, time) {
    if (node.state !== 'degraded') return null;
    const override = context.getAssetState?.(node.asset);
    if (override && override !== 'degraded' && override !== 'normal') return null;
    const offset = hashString(node.id) % 6;
    const cycleTime = (time + offset) % RECOVERY_CYCLE;
    const recoveredQuality = Math.min(94, node.linkQuality + 26);
    if (cycleTime < DEGRADED_SPAN) {
      return {
        phase: 'degraded',
        state: 'degraded',
        quality: node.linkQuality,
        progress: cycleTime / DEGRADED_SPAN,
        remaining: DEGRADED_SPAN - cycleTime
      };
    }
    if (cycleTime < DEGRADED_SPAN + COMPENSATION_SPAN) {
      const progress = (cycleTime - DEGRADED_SPAN) / COMPENSATION_SPAN;
      const eased = progress * progress * (3 - 2 * progress);
      return {
        phase: 'compensating',
        state: 'compensating',
        quality: node.linkQuality + (recoveredQuality - node.linkQuality) * eased,
        progress,
        remaining: DEGRADED_SPAN + COMPENSATION_SPAN - cycleTime
      };
    }
    return {
      phase: 'nominal',
      state: 'normal',
      quality: recoveredQuality,
      progress: 1,
      remaining: 0
    };
  }

  function resolveNode(node, time) {
    const runtime = node.__runtime;
    if (runtime && runtime.effTime === time) return runtime;
    const override = context.getAssetState?.(node.asset);
    let state;
    let quality;
    let cycle = null;
    if (override && override !== 'normal' && override !== 'degraded') {
      state = override;
      quality = override === 'isolated' ? 4 : override === 'malicious' ? 12 : node.linkQuality;
    } else {
      cycle = nodeLifecycle(node, time);
      state = cycle?.state ?? (override ?? node.state);
      quality = cycle?.quality ?? node.linkQuality;
    }
    const slot = runtime || {};
    slot.effTime = time;
    slot.effState = state;
    slot.effQuality = quality;
    slot.effCycle = cycle;
    return slot;
  }

  function effectiveNodeState(node, time) {
    return resolveNode(node, time).effState;
  }

  function effectiveNodeQuality(node, time) {
    return resolveNode(node, time).effQuality;
  }

  function effectiveEdgeQuality(edge, time) {
    const base = Math.min(
      effectiveNodeQuality(edge.source, time),
      effectiveNodeQuality(edge.target, time)
    ) * injectionQualityFactor(edge, time);
    return edgeQualityAt(edge, time, base);
  }

  function resolveAnchors() {
    for (const runtime of nodeRuntime) {
      const object = context.assetObjects?.get(runtime.node.id);
      if (object) {
        runtime.node.anchor.set(object.position.x, object.position.y + lift, object.position.z);
        runtime.node.ground.set(object.position.x, object.position.y, object.position.z);
      }
    }
  }

  function samplePath(a, b, offset, out) {
    direction.set(b.x - a.x, 0, b.z - a.z);
    const span = direction.length();
    if (span > 1e-6) {
      direction.multiplyScalar(1 / span);
      const ox = -direction.z * offset;
      const oz = direction.x * offset;
      startPoint.set(a.x + ox, a.y, a.z + oz);
      endPoint.set(b.x + ox, b.y, b.z + oz);
    } else {
      startPoint.copy(a);
      endPoint.copy(b);
    }
    const arch = Math.min(2.2, 0.32 + span * 0.065);
    midPoint.set(
      (startPoint.x + endPoint.x) / 2,
      Math.max(startPoint.y, endPoint.y) + arch,
      (startPoint.z + endPoint.z) / 2
    );
    const ax = startPoint.x;
    const ay = startPoint.y;
    const az = startPoint.z;
    const bx = endPoint.x;
    const by = endPoint.y;
    const bz = endPoint.z;
    const mx = midPoint.x;
    const my = midPoint.y;
    const mz = midPoint.z;
    for (let index = 0; index <= SEGMENTS; index += 1) {
      const t = index / SEGMENTS;
      const u = 1 - t;
      const x = u * u * ax + 2 * u * t * mx + t * t * bx;
      const y = u * u * ay + 2 * u * t * my + t * t * by;
      const z = u * u * az + 2 * u * t * mz + t * t * bz;
      out[index * 3] = x;
      out[index * 3 + 1] = y;
      out[index * 3 + 2] = z;
    }
  }

  const upVector = new THREE.Vector3(0, 1, 0);
  const proxyDirection = new THREE.Vector3();
  const proxyMid = new THREE.Vector3();
  const apexPoint = new THREE.Vector3();

  function updateEdgeGeometry() {
    for (const runtime of runtimeEdges) {
      const { edge } = runtime;
      const source = edge.source.anchor;
      const target = edge.target.anchor;
      samplePath(source, target, 0, runtime.base);
      samplePath(source, target, runtime.hasLaneB ? LANE_OFFSET : 0, runtime.laneA);
      if (runtime.hasLaneB) samplePath(source, target, -LANE_OFFSET, runtime.laneB);
    }
    for (let edgeIndex = 0; edgeIndex < runtimeEdges.length; edgeIndex += 1) {
      const runtime = runtimeEdges[edgeIndex];
      const path = runtime.base;
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        const offset = (edgeIndex * SEGMENTS + segment) * 6;
        baseLinePositions[offset] = path[segment * 3];
        baseLinePositions[offset + 1] = path[segment * 3 + 1];
        baseLinePositions[offset + 2] = path[segment * 3 + 2];
        baseLinePositions[offset + 3] = path[(segment + 1) * 3];
        baseLinePositions[offset + 4] = path[(segment + 1) * 3 + 1];
        baseLinePositions[offset + 5] = path[(segment + 1) * 3 + 2];
      }
      proxyMid.set(
        (runtime.edge.source.anchor.x + runtime.edge.target.anchor.x) / 2,
        (runtime.edge.source.anchor.y + runtime.edge.target.anchor.y) / 2,
        (runtime.edge.source.anchor.z + runtime.edge.target.anchor.z) / 2
      );
      const apex = (SEGMENTS / 2) * 3;
      apexPoint.set(path[apex], path[apex + 1], path[apex + 2]);
      const origin = runtime.edge.source.anchor;
      const destination = runtime.edge.target.anchor;
      setProxySegment(edgeIndex * 2, origin, apexPoint);
      setProxySegment(edgeIndex * 2 + 1, apexPoint, destination);
    }
    edgeProxy.count = runtimeEdges.length * 2;
    edgeProxy.instanceMatrix.needsUpdate = true;
    linksGeometry.attributes.position.needsUpdate = true;
  }

  function setProxySegment(index, from, to) {
    proxyDirection.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const length = proxyDirection.length();
    if (length < 1e-4) {
      dummy.scale.setScalar(0.0001);
      dummy.position.set(from.x, from.y, from.z);
      dummy.quaternion.identity();
      dummy.updateMatrix();
      edgeProxy.setMatrixAt(index, dummy.matrix);
      return;
    }
    proxyMid.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    dummy.position.copy(proxyMid);
    dummy.scale.set(0.32, length, 0.32);
    dummy.quaternion.setFromUnitVectors(upVector, proxyDirection.multiplyScalar(1 / length));
    dummy.updateMatrix();
    edgeProxy.setMatrixAt(index, dummy.matrix);
  }

  function sampleLane(runtime, lane, t, out) {
    const path = lane === 0 ? runtime.laneA : runtime.laneB;
    const clamped = clamp(t, 0, 1) * SEGMENTS;
    const index = Math.min(SEGMENTS - 1, Math.floor(clamped));
    const frac = clamped - index;
    const i0 = index * 3;
    const i1 = (index + 1) * 3;
    out.x = path[i0] + (path[i1] - path[i0]) * frac;
    out.y = path[i0 + 1] + (path[i1 + 1] - path[i0 + 1]) * frac;
    out.z = path[i0 + 2] + (path[i1 + 2] - path[i0 + 2]) * frac;
    return out;
  }

  const headPoint = new THREE.Vector3();
  const tailPoint = new THREE.Vector3();

  function updateFlow() {
    const limit = quality === 'mobile' ? Math.floor(particles.length * 0.55) : particles.length;
    activeParticleCount = limit;
    for (let index = 0; index < limit; index += 1) {
      const particle = particles[index];
      const runtime = particle.edge;
      const laneSpeed = particle.kind === 'telemetry'
        ? 1 / (runtime.edge.cadence * 2.4 + 2.2)
        : 1 / (runtime.edge.cadence * 1.05);
      let t = (particle.phase + flowTime * laneSpeed * particle.speedJitter * runtime.speedFactor) % 1;
      if (particle.dir < 0) t = 1 - t;
      sampleLane(runtime, particle.lane, t, headPoint);
      const tailT = particle.dir > 0 ? t - particle.trail : t + particle.trail;
      sampleLane(runtime, particle.lane, tailT, tailPoint);
      const offset = index * 6;
      streakPositions[offset] = headPoint.x;
      streakPositions[offset + 1] = headPoint.y;
      streakPositions[offset + 2] = headPoint.z;
      streakPositions[offset + 3] = tailPoint.x;
      streakPositions[offset + 4] = tailPoint.y;
      streakPositions[offset + 5] = tailPoint.z;
      const h = index * 3;
      headPositions[h] = headPoint.x;
      headPositions[h + 1] = headPoint.y;
      headPositions[h + 2] = headPoint.z;
    }
    streakGeometry.attributes.position.needsUpdate = true;
    headGeometry.attributes.position.needsUpdate = true;
    streakGeometry.setDrawRange(0, limit * 2);
    headGeometry.setDrawRange(0, limit);

    ringPulses.count = runtimeEdges.length;
    for (let index = 0; index < runtimeEdges.length; index += 1) {
      const runtime = runtimeEdges[index];
      const t = (flowTime * (1 / (runtime.edge.cadence * 1.05)) * 0.9 + index * 0.23) % 1;
      sampleLane(runtime, 0, t, headPoint);
      const reference = runtime.edge.kind === 'reference';
      const scale = (0.7 + t * 1.9) * (runtime.emphasis > 0.4 ? 1 : 0.75) * (reference ? 1 : 0.72);
      dummy.position.copy(headPoint);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      ringPulses.setMatrixAt(index, dummy.matrix);
      if (runtime.status === 'interrupted') ringPulses.setColorAt(index, ALERT.clone().multiplyScalar(0.6));
      else if (runtime.status === 'congested') ringPulses.setColorAt(index, AMBER);
      else ringPulses.setColorAt(index, refColor);
    }
    ringPulses.instanceMatrix.needsUpdate = true;
    if (ringPulses.instanceColor) ringPulses.instanceColor.needsUpdate = true;
  }

  function updateHighlight() {
    let count = 0;
    const chain = traceEdgeIds.size ? traceEdgeIds : focusEdges;
    for (const edgeId of chain) {
      const edgeIndex = edgeIndexById.get(edgeId);
      if (edgeIndex === undefined) continue;
      const runtime = runtimeEdges[edgeIndex];
      const path = runtime.base;
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        const offset = count * SEGMENTS * 6 + segment * 6;
        if (offset + 5 >= highlightPositions.length) break;
        highlightPositions[offset] = path[segment * 3];
        highlightPositions[offset + 1] = path[segment * 3 + 1];
        highlightPositions[offset + 2] = path[segment * 3 + 2];
        highlightPositions[offset + 3] = path[(segment + 1) * 3];
        highlightPositions[offset + 4] = path[(segment + 1) * 3 + 1];
        highlightPositions[offset + 5] = path[(segment + 1) * 3 + 2];
      }
      count += 1;
      if (count * SEGMENTS * 6 >= highlightPositions.length) break;
    }
    highlightGeometry.attributes.position.needsUpdate = true;
    highlightGeometry.setDrawRange(0, count * SEGMENTS * 2);
  }

  function nodeColorsFor(runtime, time) {
    const { node } = runtime;
    const runtimeState = effectiveNodeState(node, time);
    const runtimeQuality = effectiveNodeQuality(node, time);
    runtime.runtimeState = runtimeState;
    runtime.runtimeQuality = runtimeQuality;
    runtime.healthProxy.linkQuality = runtimeQuality;
    const health = nodeHealthAt(runtime.healthProxy, runtimeState, time);
    runtime.health = health;
    const base = domainColors[node.domain % domainColors.length] || domainColors[0];
    let color = base.clone();
    if (layers.status) {
      const statePenalty = runtimeState === 'isolated' || runtimeState === 'malicious' ? 1
        : runtimeState === 'degraded' ? 0.5 : runtimeState === 'compensating' ? 0.32 : 0;
      const healthPenalty = health < 40 ? 1 : health < 62 ? 0.55 : 0;
      const penalty = Math.max(statePenalty, healthPenalty);
      if (penalty > 0) color = mixToward(color, runtimeState === 'isolated' || runtimeState === 'malicious' ? ALERT : AMBER, penalty * 0.8);
    }
    return { color, health, runtimeState };
  }

  function edgeFlowColor(runtime, time) {
    const { edge } = runtime;
    const quality = effectiveEdgeQuality(edge, time);
    const status = edgeStatusFor(edge, quality, time, {
      sourceState: effectiveNodeState(edge.source, time),
      targetState: effectiveNodeState(edge.target, time)
    });
    runtime.quality = quality;
    runtime.status = status;
    runtime.speedFactor = status === 'nominal' ? 1 : status === 'strained' ? 0.72 : status === 'congested' ? 0.34 : 0.02;
    const syncBase = edge.kind === 'reference' ? refColor.clone() : domainColors[edge.domain % domainColors.length].clone();
    let syncColor = syncBase;
    let telemetryColor = TELEMETRY_COLOR.clone();
    if (status === 'strained') {
      syncColor = mixToward(syncColor, AMBER, 0.5);
      telemetryColor = mixToward(telemetryColor, AMBER, 0.5);
    } else if (status === 'congested') {
      syncColor = AMBER.clone();
      telemetryColor = AMBER.clone().multiplyScalar(0.9);
    } else if (status === 'interrupted') {
      syncColor = ALERT.clone().multiplyScalar(0.8);
      telemetryColor = ALERT.clone().multiplyScalar(0.7);
    }
    runtime.syncColor.copy(syncColor);
    runtime.telemetryColor.copy(telemetryColor);
    return status;
  }

  function applyColors(time) {
    const hasTrace = traceEdgeIds.size > 0;
    const anySelection = Boolean(selectedAssetId || selectedEdgeId || hasTrace || historyEdges.size);
    for (const runtime of nodeRuntime) {
      const { color, health, runtimeState } = nodeColorsFor(runtime, time);
      let emphasis = 1;
      if (hasTrace) emphasis = traceNodes.has(runtime.node.id) ? 1.2 : 0.16;
      else if (anySelection) emphasis = focusNodes.has(runtime.node.id) ? 1.12 : 0.22;
      if (historyNodes.has(runtime.node.id)) emphasis = Math.max(emphasis, 1.25);
      tempColor.copy(color).multiplyScalar(emphasis);
      if (runtime.node.id === selectedAssetId) tempColor.copy(IVORY).multiplyScalar(1.25);
      if (impactNodes.has(runtime.node.id)) tempColor.lerp(ALERT, 0.55);
      coreMesh.setColorAt(runtime.index, tempColor);
      const halo = tempColor.clone().multiplyScalar(0.9);
      haloColors[runtime.index * 3] = halo.r;
      haloColors[runtime.index * 3 + 1] = halo.g;
      haloColors[runtime.index * 3 + 2] = halo.b;
      let haloSize = runtime.haloSize * (0.9 + (health / 100) * 0.18);
      if (runtime.node.id === selectedAssetId) haloSize *= 1.9;
      if (historyNodes.has(runtime.node.id)) haloSize *= 1.35;
      haloSizes[runtime.index] = haloSize;
      haloPhases[runtime.index] = runtime.phase;
      const ring = color.clone().multiplyScalar(layers.status ? 0.42 : 0.3);
      baseRings.setColorAt(runtime.index, ring);
      const stalk = color.clone().multiplyScalar(emphasis * 0.5);
      stalkColors[runtime.index * 6] = stalk.r;
      stalkColors[runtime.index * 6 + 1] = stalk.g;
      stalkColors[runtime.index * 6 + 2] = stalk.b;
      stalkColors[runtime.index * 6 + 3] = stalk.r * 0.1;
      stalkColors[runtime.index * 6 + 4] = stalk.g * 0.1;
      stalkColors[runtime.index * 6 + 5] = stalk.b * 0.1;
      const tempRatio = clamp((runtime.node.temperature - 24) / 12, 0, 1);
      const heatColor = new THREE.Color(0xe2b25c).lerp(new THREE.Color(0xff7a62), tempRatio);
      heatColors[runtime.index * 3] = heatColor.r * 0.8;
      heatColors[runtime.index * 3 + 1] = heatColor.g * 0.6;
      heatColors[runtime.index * 3 + 2] = heatColor.b * 0.4;
      heatSizes[runtime.index] = 0.5 + tempRatio * 0.9;
      heatPhases[runtime.index] = runtime.phase;
    }

    for (const runtime of runtimeEdges) {
      const status = edgeFlowColor(runtime, time);
      let emphasis = 1;
      if (hasTrace) emphasis = traceEdgeIds.has(runtime.edge.id) ? 1.5 : 0.08;
      else if (anySelection) emphasis = focusEdges.has(runtime.edge.id) ? 1.25 : 0.15;
      if (linkFilter !== 'all' && runtime.edge.kind !== linkFilter) emphasis = Math.min(emphasis, 0.07);
      if (historyEdges.has(runtime.edge.id)) emphasis = Math.max(emphasis, 1.35);
      runtime.emphasis = emphasis;
      let structural = EDGE_BASE_COLOR.clone().multiplyScalar(0.95);
      if (status === 'strained') structural = mixToward(structural, AMBER, 0.4);
      else if (status === 'congested') structural = AMBER.clone().multiplyScalar(0.7);
      else if (status === 'interrupted') structural = ALERT.clone().multiplyScalar(0.55);
      if (historyEdges.has(runtime.edge.id)) structural = AMBER.clone();
      structural.multiplyScalar(emphasis);
      const linkOffset = edgeIndexById.get(runtime.edge.id) * verticesPerEdge * 3;
      for (let vertex = 0; vertex < verticesPerEdge; vertex += 1) {
        baseLineColors[linkOffset + vertex * 3] = structural.r;
        baseLineColors[linkOffset + vertex * 3 + 1] = structural.g;
        baseLineColors[linkOffset + vertex * 3 + 2] = structural.b;
      }
    }

    let particleIndex = 0;
    for (const particle of particles) {
      const runtime = particle.edge;
      const base = particle.kind === 'telemetry'
        ? runtime.telemetryColor
        : particle.kind === 'reference' ? runtime.syncColor : runtime.syncColor;
      const status = runtime.status;
      let color = base.clone().multiplyScalar(runtime.emphasis);
      if (status === 'interrupted') color.multiplyScalar(0.06);
      const headOffset = particleIndex * 6;
      streakColors[headOffset] = color.r;
      streakColors[headOffset + 1] = color.g;
      streakColors[headOffset + 2] = color.b;
      streakColors[headOffset + 3] = color.r * 0.03;
      streakColors[headOffset + 4] = color.g * 0.03;
      streakColors[headOffset + 5] = color.b * 0.03;
      const pointOffset = particleIndex * 3;
      headColors[pointOffset] = color.r * 1.15;
      headColors[pointOffset + 1] = color.g * 1.15;
      headColors[pointOffset + 2] = color.b * 1.15;
      particleIndex += 1;
    }

    linksGeometry.attributes.color.needsUpdate = true;
    streakGeometry.attributes.color.needsUpdate = true;
    headGeometry.attributes.color.needsUpdate = true;
    haloGeometry.attributes.aColor.needsUpdate = true;
    haloGeometry.attributes.aSize.needsUpdate = true;
    stalkGeometry.attributes.color.needsUpdate = true;
    heatGeometry.attributes.aColor.needsUpdate = true;
    heatGeometry.attributes.aSize.needsUpdate = true;
    if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;
    if (baseRings.instanceColor) baseRings.instanceColor.needsUpdate = true;
  }

  function recomputeFocus() {
    focusNodes = new Set();
    focusEdges = new Set();
    impactNodes = new Set();
    if (selectedEdgeId) {
      const edgeIndex = edgeIndexById.get(selectedEdgeId);
      if (edgeIndex !== undefined) {
        const { edge } = runtimeEdges[edgeIndex];
        focusEdges.add(edge.id);
        focusNodes.add(edge.sourceId);
        focusNodes.add(edge.targetId);
      }
    } else if (selectedAssetId) {
      const neighborhood = collectNeighborhood(topology, selectedAssetId, topoDepth);
      focusNodes = neighborhood.nodeIds;
      focusEdges = neighborhood.edgeIds;
      const selectedRuntime = nodeRuntime.find((runtime) => runtime.node.id === selectedAssetId);
      const selectedState = selectedRuntime
        ? effectiveNodeState(selectedRuntime.node, flowTime)
        : null;
      if (selectedState && selectedState !== 'normal') {
        for (const id of collectDownstream(topology, selectedAssetId)) {
          impactNodes.add(id);
        }
      }
    }
    colorsDirty = true;
  }

  function setSelectedAsset(assetId) {
    if (disposed) return;
    selectedAssetId = assetId || null;
    if (selectedAssetId) selectedEdgeId = null;
    traceEdgeIds = new Set();
    traceNodes = new Set();
    recomputeFocus();
  }

  function setSelectedEdge(edgeId) {
    if (disposed) return;
    selectedEdgeId = edgeId || null;
    if (selectedEdgeId) selectedAssetId = null;
    traceEdgeIds = new Set();
    traceNodes = new Set();
    recomputeFocus();
  }

  function setTopologyDepth(depth) {
    topoDepth = clamp(Number(depth) || 1, 1, 3);
    recomputeFocus();
    return topoDepth;
  }

  function setLinkKindFilter(kind) {
    linkFilter = kind === 'reference' || kind === 'member' ? kind : 'all';
    colorsDirty = true;
    return linkFilter;
  }

  function traceNodePath(assetId) {
    const chain = findUpstreamChain(topology, assetId);
    traceEdgeIds = new Set(chain.edges);
    traceNodes = new Set(chain.nodes);
    if (!selectedAssetId) selectedAssetId = assetId;
    recomputeFocus();
    colorsDirty = true;
    return chain;
  }

  function clearTrace() {
    traceEdgeIds = new Set();
    traceNodes = new Set();
    colorsDirty = true;
  }

  function setHistoryHighlight(payload) {
    historyEdges = new Set(payload?.edgeIds || []);
    historyNodes = new Set(payload?.nodeIds || []);
    colorsDirty = true;
  }

  function clearHistoryHighlight() {
    if (historyEdges.size === 0 && historyNodes.size === 0) return;
    historyEdges = new Set();
    historyNodes = new Set();
    colorsDirty = true;
  }

  function injectDisturbance(edgeId, duration = 25) {
    const edgeIndex = edgeId ? edgeIndexById.get(edgeId) : undefined;
    const runtime = edgeIndex !== undefined
      ? runtimeEdges[edgeIndex]
      : runtimeEdges
        .filter((candidate) => candidate.edge.kind === 'member')
        .reduce((worst, candidate) => (candidate.edge.quality < worst.edge.quality ? candidate : worst), runtimeEdges[0]);
    if (!runtime) return null;
    runtime.edge.injectedAt = flowTime;
    runtime.edge.injectedDuration = duration;
    colorsDirty = true;
    return {
      edgeId: runtime.edge.id,
      sourceId: runtime.edge.sourceId,
      targetId: runtime.edge.targetId,
      duration
    };
  }

  function setAct(nextActId) {
    actId = nextActId;
    actTime = 0;
  }

  function setIntervals(values) {
    if (!Array.isArray(values)) return;
    values.forEach((value, index) => {
      if (Number.isFinite(value) && value > 0) intervals[index] = value;
    });
    for (const runtime of runtimeEdges) {
      runtime.edge.cadence = intervals[runtime.edge.domain] || runtime.edge.cadence;
    }
    colorsDirty = true;
  }

  function setTarget(asset) {
    if (disposed) return;
    updateIsolationMarker(isolation, asset, context.assetObjects);
  }

  function setTemperatureTarget(asset) {
    if (disposed) return;
    heat.target = asset;
    const targetId = typeof asset === 'string' ? asset : asset?.id;
    const object = targetId ? context.assetObjects?.get(targetId) : asset?.isObject3D ? asset : null;
    const fallback = asset?.isObject3D ? asset.position : asset?.position;
    heat.group.position.set(
      object?.position?.x ?? fallback?.[0] ?? 0,
      (object?.position?.y ?? fallback?.[1] ?? 0) + 0.035,
      object?.position?.z ?? fallback?.[2] ?? 0
    );
  }

  function setMode(nextMode) {
    mode = nextMode === 'spatial' || nextMode === 'topology' ? nextMode : 'fusion';
    return mode;
  }

  function setLayer(name, visible) {
    if (!(name in layers)) return;
    layers[name] = Boolean(visible);
    colorsDirty = true;
  }

  function setFlowSpeed(multiplier) {
    flowSpeed = clamp(Number(multiplier) || 1, 0.1, 6);
    return flowSpeed;
  }

  function setFlowPaused(paused) {
    flowPaused = Boolean(paused);
    return flowPaused;
  }

  function setQuality(nextQuality) {
    quality = nextQuality === 'mobile' ? 'mobile' : 'desktop';
    const size = context.renderer?.getDrawingBufferSize
      ? context.renderer.getDrawingBufferSize(new THREE.Vector2())
      : null;
    const fov = context.camera?.fov ?? 42;
    const scale = size ? size.y / (2 * Math.tan((fov * Math.PI) / 360)) : 2200;
    haloMaterial.uniforms.uScale.value = scale;
    heatMaterial.uniforms.uScale.value = scale;
    colorsDirty = true;
  }

  function getNodeAnchor(assetId) {
    const node = topology.nodeById.get(assetId);
    return node ? [node.anchor.x, node.anchor.y, node.anchor.z] : null;
  }

  function getNodeRelations(assetId) {
    const node = topology.nodeById.get(assetId);
    if (!node) return null;
    const time = flowTime;
    const effectiveState = effectiveNodeState(node, time);
    const effectiveQuality = effectiveNodeQuality(node, time);
    const cycle = nodeLifecycle(node, time);
    const proxy = node.__runtime?.healthProxy;
    if (proxy) proxy.linkQuality = effectiveQuality;
    const health = nodeHealthAt(proxy || { ...node, linkQuality: effectiveQuality }, effectiveState, time);
    const relations = directRelations(topology, assetId);
    const impact = collectDownstream(topology, assetId);
    const chain = findUpstreamChain(topology, assetId);
    return {
      id: node.id,
      role: node.role,
      kind: node.kind,
      domain: node.domain,
      degree: node.degree,
      state: effectiveState,
      health,
      depth: topoDepth,
      upstream: relations.upstream,
      downstream: relations.downstream,
      impactCount: impact.size,
      chainNodes: chain.nodes,
      chainEdges: chain.edges,
      edges: node.edges.map((edge) => ({
        id: edge.id,
        kind: edge.kind,
        domain: edge.domain,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        cadence: edge.cadence
      })),
      temperature: node.temperature,
      packetRate: node.packetRate,
      linkQuality: effectiveQuality,
      compensation: cycle && cycle.phase !== 'nominal'
        ? { phase: cycle.phase, progress: cycle.progress, remaining: cycle.remaining }
        : null
    };
  }

  function getEffectiveState(assetId) {
    const node = topology.nodeById.get(assetId);
    if (!node) return null;
    return effectiveNodeState(node, flowTime);
  }

  function getNodeHealth(assetId) {
    const runtime = nodeRuntime.find((item) => item.node.id === assetId);
    return runtime ? runtime.health : null;
  }

  function getNodeQuality(assetId) {
    const node = topology.nodeById.get(assetId);
    return node ? effectiveNodeQuality(node, flowTime) : null;
  }

  function getEdgeInfo(edgeId) {
    const edgeIndex = edgeIndexById.get(edgeId);
    if (edgeIndex === undefined) return null;
    const runtime = runtimeEdges[edgeIndex];
    return {
      id: runtime.edge.id,
      kind: runtime.edge.kind,
      domain: runtime.edge.domain,
      sourceId: runtime.edge.sourceId,
      targetId: runtime.edge.targetId,
      cadence: runtime.edge.cadence,
      quality: Math.round(runtime.quality),
      status: runtime.status,
      rate: runtime.edge.rate
    };
  }

  function getSummary() {
    const time = flowTime;
    const nodes = nodeRuntime.map((runtime) => {
      const state = effectiveNodeState(runtime.node, time);
      const nodeQuality = effectiveNodeQuality(runtime.node, time);
      const cycle = nodeLifecycle(runtime.node, time);
      return {
        id: runtime.node.id,
        role: runtime.node.role,
        domain: runtime.node.domain,
        state,
        quality: Math.round(nodeQuality),
        health: (() => {
          runtime.healthProxy.linkQuality = nodeQuality;
          return nodeHealthAt(runtime.healthProxy, state, time);
        })(),
        degree: runtime.node.degree,
        compensation: cycle && cycle.phase !== 'nominal'
          ? { phase: cycle.phase, progress: cycle.progress, remaining: cycle.remaining }
          : null
      };
    });
    const edges = runtimeEdges.map((runtime) => {
      const quality = effectiveEdgeQuality(runtime.edge, time);
      const status = edgeStatusFor(runtime.edge, quality, time, {
        sourceState: effectiveNodeState(runtime.edge.source, time),
        targetState: effectiveNodeState(runtime.edge.target, time)
      });
      const inject = injectionPhase(runtime.edge, time);
      return {
        id: runtime.edge.id,
        kind: runtime.edge.kind,
        domain: runtime.edge.domain,
        sourceId: runtime.edge.sourceId,
        targetId: runtime.edge.targetId,
        cadence: runtime.edge.cadence,
        quality: Math.round(quality),
        status,
        rate: runtime.edge.rate,
        injected: inject !== null,
        injectedPhase: inject === null ? null : inject < 0.35 ? 'fault' : inject < 0.75 ? 'recovering' : 'settling',
        remaining: inject === null ? 0 : Math.max(0, (runtime.edge.injectedDuration || 25) * (1 - inject))
      };
    });
    const meanHealth = nodes.reduce((sum, node) => sum + node.health, 0) / Math.max(1, nodes.length);
    let flowRate = 0;
    runtimeEdges.forEach((runtime, index) => {
      const status = edges[index].status;
      const statusFactor = status === 'nominal' ? 1 : status === 'strained' ? 0.78 : status === 'congested' ? 0.34 : 0;
      const syncRate = (3 + clamp(runtime.edge.density, 0.8, 2.6) * 1.7) / runtime.edge.cadence;
      const telemetryRate = runtime.hasLaneB ? (1 + runtime.edge.rate * 0.9) / (runtime.edge.cadence * 2.4 + 2.2) : 0;
      const live = 0.92 + 0.08 * Math.sin(time * 0.9 + index * 0.7);
      flowRate += (syncRate + telemetryRate) * statusFactor * live;
    });
    const anomalies = [];
    for (const node of nodes) {
      if (node.state !== 'normal') {
        anomalies.push({
          kind: 'node',
          id: node.id,
          type: node.state,
          label: {
            degraded: '节点退化',
            compensating: '补偿调度中',
            malicious: '恶意节点',
            isolated: '节点隔离'
          }[node.state] || node.state,
          compensation: node.compensation
        });
      }
    }
    for (const edge of edges) {
      if (edge.status !== 'nominal') {
        let label;
        if (edge.injected && edge.injectedPhase !== 'settling') {
          label = edge.injectedPhase === 'fault'
            ? '扰动注入 · 演示'
            : '扰动补偿中 · 演示';
        } else {
          label = { strained: '链路抖动', congested: '链路拥塞', interrupted: '链路中断' }[edge.status] || edge.status;
        }
        anomalies.push({
          kind: 'edge',
          id: edge.id,
          type: edge.status,
          label,
          sourceId: edge.sourceId,
          targetId: edge.targetId,
          injected: edge.injected,
          injectedPhase: edge.injectedPhase,
          remaining: edge.remaining
        });
      }
    }
    return {
      nodes,
      edges,
      anomalies,
      meanHealth: Math.round(meanHealth * 10) / 10,
      flowRate: Math.round(flowRate * 10) / 10,
      particleCount: activeParticleCount,
      cadence: intervals.slice(),
      gmcId: topology.gmc?.id ?? null,
      referenceEdges: topology.referenceEdges.map((edge) => edge.id),
      selectedAssetId,
      selectedEdgeId,
      mode,
      layers: { ...layers },
      flowSpeed,
      flowPaused,
      depth: topoDepth,
      linkFilter
    };
  }

  function update(delta, frameState = {}) {
    if (disposed) return;
    const step = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    actTime += step;
    const reduced = context.getReducedMotion?.() ?? false;
    if (!flowPaused && !reduced) flowTime += step * flowSpeed;

    const targets = ACT_VISIBILITY[actId] || ACT_VISIBILITY.hero;
    const targetNodes = targets.nodes * layerFactor('nodes');
    const targetLinks = targets.links * layerFactor('links');
    const targetFlow = targets.flow * layerFactor('flow');
    const targetFault = targets.fault * layerFactor('fault');
    const blend = step > 0 ? 1 - Math.exp(-step * 2.6) : 1;
    visibility.nodes += (targetNodes - visibility.nodes) * blend;
    visibility.links += (targetLinks - visibility.links) * blend;
    visibility.flow += (targetFlow - visibility.flow) * blend;
    visibility.fault += (targetFault - visibility.fault) * blend;

    resolveAnchors();
    updateEdgeGeometry();

    colorClock += step;
    if (colorsDirty || colorClock > 0.5) {
      applyColors(flowTime);
      colorsDirty = false;
      colorClock = 0;
    }

    // node cores / halos / stalks / rings
    coreMaterial.opacity = visibility.nodes * 0.96;
    haloMaterial.uniforms.uOpacity.value = visibility.nodes * 0.95;
    haloMaterial.uniforms.uTime.value = flowTime;
    stalkMaterial.opacity = visibility.nodes * 0.5;
    baseRingMaterial.opacity = visibility.nodes * (layers.status ? 0.5 : 0.22);
    heatMaterial.uniforms.uOpacity.value = (layers.heat ? 1 : 0) * (mode === 'topology' ? 0.8 : 0.55) * Math.max(0.25, visibility.nodes);
    heatMaterial.uniforms.uTime.value = flowTime;

    const near = nodeRuntime.length;
    for (let index = 0; index < near; index += 1) {
      const runtime = nodeRuntime[index];
      const { anchor, ground } = runtime.node;
      const selected = runtime.node.id === selectedAssetId;
      const scale = 0.24 * runtime.coreScale * (selected ? 1.5 : 1) * (1 + Math.sin(flowTime * 1.6 + runtime.phase * TAU) * 0.05);
      dummy.position.copy(anchor);
      dummy.rotation.set(flowTime * 0.3 + runtime.phase, flowTime * 0.5 + runtime.phase * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      coreMesh.setMatrixAt(index, dummy.matrix);
      haloPositions[index * 3] = anchor.x;
      haloPositions[index * 3 + 1] = anchor.y;
      haloPositions[index * 3 + 2] = anchor.z;
      heatPositions[index * 3] = anchor.x;
      heatPositions[index * 3 + 1] = anchor.y;
      heatPositions[index * 3 + 2] = anchor.z;
      const stalkStart = index * 6;
      stalkPositions[stalkStart] = ground.x;
      stalkPositions[stalkStart + 1] = ground.y + 0.02;
      stalkPositions[stalkStart + 2] = ground.z;
      stalkPositions[stalkStart + 3] = anchor.x;
      stalkPositions[stalkStart + 4] = anchor.y;
      stalkPositions[stalkStart + 5] = anchor.z;
      dummy.position.set(ground.x, ground.y + 0.015, ground.z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.setScalar(runtime.ringScale * (selected ? 1.15 : 1));
      dummy.updateMatrix();
      baseRings.setMatrixAt(index, dummy.matrix);
      const proxy = pickTargets[index];
      if (proxy) proxy.position.copy(anchor);
    }
    coreMesh.instanceMatrix.needsUpdate = true;
    haloGeometry.attributes.position.needsUpdate = true;
    heatGeometry.attributes.position.needsUpdate = true;
    stalkGeometry.attributes.position.needsUpdate = true;
    baseRings.instanceMatrix.needsUpdate = true;

    linksMaterial.opacity = visibility.links * 0.62;
    streakMaterial.opacity = visibility.flow * 0.95;
    headMaterial.opacity = visibility.flow;
    ringPulses.material.opacity = visibility.flow * 0.65;

    updateFlow();
    updateHighlight();
    highlightMaterial.opacity = (selectedAssetId || selectedEdgeId || traceEdgeIds.size) ? visibility.links * 0.85 : 0;

    // fault markers on anomalous nodes / injected links
    const faultNodes = [];
    for (const runtime of nodeRuntime) {
      if (runtime.runtimeState !== 'normal' || runtime.health < 55) faultNodes.push(runtime);
    }
    faultMarkers.count = faultNodes.length;
    faultMaterial.opacity = visibility.fault * 0.95;
    for (let index = 0; index < faultNodes.length; index += 1) {
      const runtime = faultNodes[index];
      dummy.position.copy(runtime.node.anchor);
      dummy.rotation.set(Math.PI / 2 + flowTime * 0.6, flowTime * 0.9, 0);
      const scale = 1 + Math.sin(flowTime * 3 + index) * 0.12;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      faultMarkers.setMatrixAt(index, dummy.matrix);
      const color = runtime.runtimeState === 'isolated' || runtime.runtimeState === 'malicious'
        ? ALERT
        : runtime.health < 40 ? ALERT : AMBER;
      faultMarkers.setColorAt(index, color);
    }
    faultMarkers.instanceMatrix.needsUpdate = true;
    if (faultMarkers.instanceColor) faultMarkers.instanceColor.needsUpdate = true;

    // topology deck fade
    deck.material.opacity += (((mode === 'topology' ? 0.5 : 0)) - deck.material.opacity) * blend;
    deck.visible = deck.material.opacity > 0.01;

    updateIsolationMarker(isolation, isolation.target, context.assetObjects);
    const heatTargetId = typeof heat.target === 'string' ? heat.target : heat.target?.id;
    const heatObject = heatTargetId ? context.assetObjects?.get(heatTargetId) : heat.target?.isObject3D ? heat.target : null;
    const heatFallback = heat.target?.isObject3D ? heat.target.position : heat.target?.position;
    heat.group.position.set(
      heatObject?.position?.x ?? heatFallback?.[0] ?? 0,
      (heatObject?.position?.y ?? heatFallback?.[1] ?? 0) + 0.035,
      heatObject?.position?.z ?? heatFallback?.[2] ?? 0
    );

    const phase1 = (actTime % 6) / 6;
    const phase2 = ((actTime + 2.4) % 6) / 6;
    heat.first.scale.setScalar(1 + phase1 * 11);
    heat.second.scale.setScalar(1 + phase2 * 11);
    const heatVisible = actId === 'state' && layers.heat;
    heat.first.material.opacity = heatVisible ? Math.sin(phase1 * Math.PI) * 0.3 : 0;
    heat.second.material.opacity = heatVisible ? Math.sin(phase2 * Math.PI) * 0.2 : 0;

    const isolated = actId === 'state' && Boolean(isolation.target) && layers.fault;
    isolationOpacity += ((isolated ? 1 : 0) - isolationOpacity) * blend;
    isolation.group.visible = isolationOpacity > 0.01;
    isolation.ringMaterial.opacity = isolationOpacity * 0.85;
    isolation.torusMaterial.opacity = isolationOpacity * 0.9;
    isolation.beamMaterial.opacity = isolationOpacity * 0.5;
    if (step > 0) {
      isolation.torus.rotation.z = flowTime * 1.4;
      isolation.ring.scale.setScalar(1 + Math.sin(flowTime * 2.4) * 0.06);
    }
  }

  function dispose() {
    if (disposed) return;
    disposeObject(root, sharedTextures);
    disposed = true;
  }

  setQuality(quality);
  applyColors(0);
  update(0, { actId, time: 0 });

  return {
    root,
    pickTargets,
    setAct,
    setIntervals,
    setTarget,
    setTemperatureTarget,
    setSelectedAsset,
    setSelectedEdge,
    setTopologyDepth,
    setLinkKindFilter,
    traceNodePath,
    clearTrace,
    setHistoryHighlight,
    clearHistoryHighlight,
    injectDisturbance,
    getNodeRelations,
    getNodeHealth,
    getNodeQuality,
    getNodeAnchor,
    getEffectiveState,
    getEdgeInfo,
    getSummary,
    setMode,
    setLayer,
    setFlowSpeed,
    setFlowPaused,
    setQuality,
    update,
    dispose
  };
}
