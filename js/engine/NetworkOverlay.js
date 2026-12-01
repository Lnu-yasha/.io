import * as THREE from '../../vendor/three.module.js';
import { createSeededRandom, disposeObject } from './assets.js';

const DOMAIN_HEX = ['#6fe3c1', '#e2b25c', '#7fb7ff', '#f29b9b', '#b8d98d'];
const TUBE_UP = new THREE.Vector3(0, 1, 0);
const tubeDummy = new THREE.Object3D();
const tubeDirection = new THREE.Vector3();
const ringDummy = new THREE.Object3D();
const ringColor = new THREE.Color();
const ringHighlightColor = new THREE.Color(0xffe9b5);
const DEFAULT_INTERVALS = [5.8, 5.0, 4.2, 3.4, 2.8];
const ACT_VISIBILITY = {
  hero: { rings: 0.2, links: 0.2, pulses: 0.15 },
  field: { rings: 0.25, links: 0.2, pulses: 0.15 },
  hierarchy: { rings: 0.45, links: 0.85, pulses: 0.65 },
  topology: { rings: 0.8, links: 0.9, pulses: 0.95 },
  cadence: { rings: 0.7, links: 0.65, pulses: 1 },
  state: { rings: 0.45, links: 0.7, pulses: 0.6 },
  evidence: { rings: 0.3, links: 0.4, pulses: 0.35 }
};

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
    blending: THREE.AdditiveBlending
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = name;
  lines.frustumCulled = false;
  return lines;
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

function createLinks(definition, random, glowTexture) {
  const assets = definition.scene.assets;
  const gmc = assets.find((asset) => asset.role === 'gmc');
  const accent = new THREE.Color(definition.theme.accent || '#d9a45b');
  const gcsAccent = new THREE.Color(0x7fe7ff);
  const groundStationId = assets.find((asset) => asset.kind === 'ground-station')?.id || null;
  const linkLift = Number.isFinite(definition.scene.networkLift) ? definition.scene.networkLift : 0.06;
  const edges = [];

  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const members = assets.filter((asset) => asset.domain === domain && asset.role !== 'gmc' && asset.role !== 'noise');
    if (members.length === 0) continue;
    const head = members.find((asset) => asset.role === 'ch') || members.reduce(
      (best, asset) => (asset.density > best.density ? asset : best), members[0]
    );
    if (gmc) {
      edges.push({
        a: assetVector(gmc, linkLift),
        b: assetVector(head, linkLift),
        sourceId: gmc.id,
        targetId: head.id,
        domain,
        kind: 'reference',
        phase: random()
      });
    }
    for (const member of members) {
      if (member === head) continue;
      edges.push({
        a: assetVector(head, linkLift),
        b: assetVector(member, linkLift),
        sourceId: head.id,
        targetId: member.id,
        domain,
        kind: 'member',
        phase: random()
      });
    }
  }

  const positions = [];
  const colors = [];
  const pulseColors = [];
  for (const edge of edges) {
    edge.gcs = Boolean(groundStationId && (edge.sourceId === groundStationId || edge.targetId === groundStationId));
    const color = edge.gcs
      ? gcsAccent
      : edge.kind === 'reference'
        ? accent
        : new THREE.Color(definition.theme.domainColors[edge.domain] || DOMAIN_HEX[edge.domain % DOMAIN_HEX.length]);
    edge.color = color.clone();
    appendSegment(positions, colors, edge.a, edge.b, edge.kind === 'reference' ? color : color.clone().multiplyScalar(0.92));
    pulseColors.push(color.r, color.g, color.b);
  }
  const links = makeLineSegments('links', positions, colors);

  const highlightGeometry = new THREE.BufferGeometry();
  highlightGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edges.length * 6), 3));
  highlightGeometry.setDrawRange(0, 0);
  const highlight = new THREE.LineSegments(
    highlightGeometry,
    new THREE.LineBasicMaterial({
      color: 0xffe9b5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  highlight.name = 'selected-links';
  highlight.frustumCulled = false;
  highlight.visible = false;

  const highlightTubes = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffdf9a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    Math.max(1, edges.length)
  );
  highlightTubes.name = 'selected-link-tubes';
  highlightTubes.count = 0;
  highlightTubes.visible = false;
  highlightTubes.frustumCulled = false;
  highlightTubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const pulseGeometry = new THREE.BufferGeometry();
  pulseGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edges.length * 3), 3));
  pulseGeometry.setAttribute('color', new THREE.Float32BufferAttribute(pulseColors, 3));
  const pulseMaterial = new THREE.PointsMaterial({
    size: 0.34,
    map: glowTexture || null,
    transparent: true,
    opacity: 0,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const pulses = new THREE.Points(pulseGeometry, pulseMaterial);
  pulses.name = 'pulses';
  pulses.frustumCulled = false;

  const selectedPulseGeometry = new THREE.BufferGeometry();
  selectedPulseGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edges.length * 3), 3));
  selectedPulseGeometry.setDrawRange(0, 0);
  const selectedPulses = new THREE.Points(
    selectedPulseGeometry,
    new THREE.PointsMaterial({
      color: 0xffe9b5,
      size: 0.56,
      map: glowTexture || null,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  selectedPulses.name = 'selected-pulses';
  selectedPulses.frustumCulled = false;
  selectedPulses.visible = false;

  const ringPulses = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.2, 0.022, 4, 20),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    }),
    Math.max(1, edges.length)
  );
  ringPulses.name = 'ring-pulses';
  ringPulses.frustumCulled = false;
  ringPulses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  edges.forEach((edge, index) => ringPulses.setColorAt(index, edge.color));
  if (ringPulses.instanceColor) ringPulses.instanceColor.needsUpdate = true;

  return { links, pulses, highlight, highlightTubes, selectedPulses, ringPulses, edges };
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

export function createNetworkOverlay(context, definition = context.definition) {
  if (!definition?.scene || !Array.isArray(definition.scene.assets)) {
    throw new TypeError('createNetworkOverlay requires a scenario definition');
  }
  const root = new THREE.Group();
  root.name = 'network-overlay';
  const random = createSeededRandom(definition.scene.seed);
  const sharedTextures = context.sharedTextures || new Set([context.glowTexture]);
  const rings = createDomainRings(definition, random);
  const { links, pulses, highlight, highlightTubes, selectedPulses, ringPulses, edges } = createLinks(definition, random, context.glowTexture);
  const heat = createTemperatureWave(definition);
  const isolation = createIsolationMarker(definition);
  root.add(rings, links, pulses, highlight, highlightTubes, selectedPulses, ringPulses, heat.group, isolation.group);

  const intervals = [...DEFAULT_INTERVALS];
  const linkLift = Number.isFinite(definition.scene.networkLift) ? definition.scene.networkLift : 0.06;
  const visibility = { rings: 0, links: 0, pulses: 0 };
  let selectedAssetId = null;
  let selectedEdgeIndices = new Set();
  const linkPosition = links.geometry.attributes.position;
  const pulsePosition = pulses.geometry.attributes.position;
  const edgeStart = new THREE.Vector3();
  const edgeEnd = new THREE.Vector3();
  let actId = 'hero';
  let actTime = 0;
  let isolationOpacity = 0;
  let disposed = false;

  function setAct(nextActId) {
    actId = nextActId;
    actTime = 0;
  }

  function setIntervals(values) {
    if (!Array.isArray(values)) return;
    values.forEach((value, index) => {
      if (Number.isFinite(value) && value > 0) intervals[index] = value;
    });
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

  function resolveEndpoint(assetId, fallback, target) {
    const object = context.assetObjects?.get(assetId);
    if (!object) {
      target.copy(fallback);
      return target;
    }
    return target.set(object.position.x, object.position.y + linkLift, object.position.z);
  }

  function setSelectedAsset(assetId) {
    if (disposed) return;
    selectedAssetId = assetId || null;
    selectedEdgeIndices = new Set();
    const asset = selectedAssetId
      ? definition.scene.assets.find((item) => item.id === selectedAssetId)
      : null;
    if (asset) {
      edges.forEach((edge, index) => {
        if (selectedAssetId === definition.scene.assets.find((item) => item.role === 'gmc')?.id) {
          if (edge.kind === 'reference') selectedEdgeIndices.add(index);
          return;
        }
        if (edge.kind === 'reference') {
          if (edge.domain === asset.domain) selectedEdgeIndices.add(index);
          return;
        }
        if (edge.sourceId === asset.id || edge.targetId === asset.id) selectedEdgeIndices.add(index);
      });
    }
    highlight.visible = selectedEdgeIndices.size > 0;
    highlightTubes.visible = selectedEdgeIndices.size > 0;
    highlightTubes.count = 0;
    selectedPulses.visible = selectedEdgeIndices.size > 0;
  }

  function update(delta, frameState = {}) {
    if (disposed) return;
    const step = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    actTime += step;
    const time = Number.isFinite(frameState.time) ? frameState.time : actTime;
    const targets = ACT_VISIBILITY[actId] || ACT_VISIBILITY.hero;
    const blend = step > 0 ? 1 - Math.exp(-step * 2.4) : 1;
    for (const key of Object.keys(visibility)) {
      visibility[key] += (targets[key] - visibility[key]) * blend;
    }
    const selected = selectedEdgeIndices.size > 0;
    rings.material.opacity = visibility.rings * 0.58;
    links.material.opacity = visibility.links * (selected ? 0.14 : 0.62);
    pulses.material.opacity = visibility.pulses * (selected ? 0.24 : 0.95);
    ringPulses.material.opacity = visibility.pulses * (selected ? 0.2 : 0.6);
    highlight.material.opacity = selected ? visibility.links * 0.8 : 0;
    highlightTubes.material.opacity = selected ? visibility.links * 0.72 : 0;
    selectedPulses.material.opacity = selected ? visibility.pulses * 1 : 0;
    const highlightPosition = highlight.geometry.attributes.position;
    const selectedPulsePosition = selectedPulses.geometry.attributes.position;
    let highlighted = 0;

    for (let index = 0; index < edges.length; index += 1) {
      const edge = edges[index];
      resolveEndpoint(edge.sourceId, edge.a, edgeStart);
      resolveEndpoint(edge.targetId, edge.b, edgeEnd);
      linkPosition.setXYZ(index * 2, edgeStart.x, edgeStart.y, edgeStart.z);
      linkPosition.setXYZ(index * 2 + 1, edgeEnd.x, edgeEnd.y, edgeEnd.z);

      const period = intervals[edge.domain] || DEFAULT_INTERVALS[edge.domain % DEFAULT_INTERVALS.length] || 4.5;
      const progress = ((time / period) + edge.phase) % 1;
      const pulseX = THREE.MathUtils.lerp(edgeStart.x, edgeEnd.x, progress);
      const pulseY = THREE.MathUtils.lerp(edgeStart.y, edgeEnd.y, progress) + Math.sin(progress * Math.PI) * 0.1;
      const pulseZ = THREE.MathUtils.lerp(edgeStart.z, edgeEnd.z, progress);
      pulsePosition.setXYZ(index, pulseX, pulseY, pulseZ);

      const ringScale = (0.55 + progress * 1.55) * (edge.gcs ? 1.28 : 1);
      ringDummy.position.set(pulseX, pulseY, pulseZ);
      ringDummy.rotation.set(Math.PI / 2, 0, 0);
      ringDummy.scale.setScalar(selected && selectedEdgeIndices.has(index) ? ringScale * 1.25 : ringScale);
      ringDummy.updateMatrix();
      ringPulses.setMatrixAt(index, ringDummy.matrix);
      if (selected) {
        ringColor.copy(selectedEdgeIndices.has(index) ? ringHighlightColor : edge.color).multiplyScalar(selectedEdgeIndices.has(index) ? 1.1 : 0.16);
      } else {
        ringColor.copy(edge.color).multiplyScalar(0.55 + Math.sin(progress * Math.PI) * 0.55);
      }
      ringPulses.setColorAt(index, ringColor);

      if (selectedEdgeIndices.has(index)) {
        highlightPosition.setXYZ(highlighted * 2, edgeStart.x, edgeStart.y, edgeStart.z);
        highlightPosition.setXYZ(highlighted * 2 + 1, edgeEnd.x, edgeEnd.y, edgeEnd.z);
        selectedPulsePosition.setXYZ(highlighted, pulseX, pulseY, pulseZ);
        tubeDirection.copy(edgeEnd).sub(edgeStart);
        const tubeLength = tubeDirection.length();
        if (tubeLength > 1e-4) {
          tubeDummy.position.copy(edgeStart).add(edgeEnd).multiplyScalar(0.5);
          tubeDummy.scale.set(0.035, tubeLength, 0.035);
          tubeDummy.quaternion.setFromUnitVectors(TUBE_UP, tubeDirection.multiplyScalar(1 / tubeLength));
          tubeDummy.updateMatrix();
          highlightTubes.setMatrixAt(highlighted, tubeDummy.matrix);
        }
        highlighted += 1;
      }
    }
    linkPosition.needsUpdate = true;
    pulsePosition.needsUpdate = true;
    highlightPosition.needsUpdate = true;
    selectedPulsePosition.needsUpdate = true;
    highlight.geometry.setDrawRange(0, highlighted * 2);
    highlightTubes.count = highlighted;
    highlightTubes.instanceMatrix.needsUpdate = true;
    selectedPulses.geometry.setDrawRange(0, highlighted);
    ringPulses.instanceMatrix.needsUpdate = true;
    if (ringPulses.instanceColor) ringPulses.instanceColor.needsUpdate = true;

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
    heat.first.material.opacity = actId === 'state' ? Math.sin(phase1 * Math.PI) * 0.3 : 0;
    heat.second.material.opacity = actId === 'state' ? Math.sin(phase2 * Math.PI) * 0.2 : 0;

    const isolated = actId === 'state' && Boolean(isolation.target);
    isolationOpacity += ((isolated ? 1 : 0) - isolationOpacity) * blend;
    isolation.group.visible = isolationOpacity > 0.01;
    isolation.ringMaterial.opacity = isolationOpacity * 0.85;
    isolation.torusMaterial.opacity = isolationOpacity * 0.9;
    isolation.beamMaterial.opacity = isolationOpacity * 0.5;
    if (step > 0) {
      isolation.torus.rotation.z = time * 1.4;
      isolation.ring.scale.setScalar(1 + Math.sin(time * 2.4) * 0.06);
    }
  }

  function dispose() {
    if (disposed) return;
    disposeObject(root, sharedTextures);
    disposed = true;
  }

  update(0, { actId, time: 0 });
  return { root, setAct, setIntervals, setTarget, setTemperatureTarget, setSelectedAsset, update, dispose };
}
