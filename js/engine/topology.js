import * as THREE from '../../vendor/three.module.js';

export const DEFAULT_CADENCE = [5.8, 5.0, 4.2, 3.4, 2.8];

export function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function parseTelemetryNumber(value, fallback = 0) {
  const parsed = Number.parseFloat(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

/**
 * Derives the synchronization topology from scenario assets:
 * GMC → cluster head (CH) reference links, then CH → member links.
 * Every edge therefore mirrors the GMC→CH→CM business hierarchy.
 */
export function buildTopology(definition, options = {}) {
  const assets = definition.scene.assets;
  const lift = Number.isFinite(definition.scene.networkLift) ? definition.scene.networkLift : 0.06;
  const cadence = Array.isArray(options.cadence) && options.cadence.length
    ? options.cadence.slice()
    : DEFAULT_CADENCE.slice();
  const nodes = [];
  const nodeById = new Map();

  for (const asset of assets) {
    if (asset.role === 'noise') continue;
    const node = {
      id: asset.id,
      asset,
      role: asset.role,
      kind: asset.kind,
      domain: asset.domain,
      state: asset.state || 'normal',
      density: Number.isFinite(asset.density) ? asset.density : 1.5,
      linkQuality: parseTelemetryNumber(asset.telemetry?.linkQuality, 92),
      packetRate: parseTelemetryNumber(asset.telemetry?.packetRate, 1.5),
      temperature: parseTelemetryNumber(asset.telemetry?.temperature, 26),
      ground: new THREE.Vector3(asset.position[0], asset.position[1], asset.position[2]),
      anchor: new THREE.Vector3(asset.position[0], asset.position[1] + lift, asset.position[2]),
      degree: 0,
      neighbors: [],
      edges: []
    };
    nodes.push(node);
    nodeById.set(node.id, node);
  }

  const gmc = nodes.find((node) => node.role === 'gmc') || null;
  const edges = [];
  const edgeById = new Map();
  let serial = 0;

  function addEdge(source, target, kind, domain) {
    if (!source || !target || source === target) return null;
    const id = `LK-${String(serial + 1).padStart(3, '0')}`;
    serial += 1;
    const edge = {
      id,
      kind,
      domain,
      source,
      target,
      sourceId: source.id,
      targetId: target.id,
      cadence: cadence[domain] || DEFAULT_CADENCE[domain % DEFAULT_CADENCE.length],
      quality: Math.min(source.linkQuality, target.linkQuality),
      rate: target.packetRate || 1.5,
      density: (source.density + target.density) / 2,
      status: 'nominal',
      injectedAt: null,
      injectedDuration: 25
    };
    edges.push(edge);
    edgeById.set(id, edge);
    source.edges.push(edge);
    target.edges.push(edge);
    source.degree += 1;
    target.degree += 1;
    source.neighbors.push(target.id);
    target.neighbors.push(source.id);
    return edge;
  }

  for (let domain = 0; domain < definition.scale.domains; domain += 1) {
    const members = nodes.filter((node) => node.domain === domain && node.role !== 'gmc');
    if (members.length === 0) continue;
    const head = members.find((node) => node.role === 'ch')
      || members.reduce((best, node) => (node.density > best.density ? node : best), members[0]);
    if (gmc && head && head !== gmc) addEdge(gmc, head, 'reference', domain);
    if (head) {
      for (const member of members) {
        if (member !== head) addEdge(head, member, 'member', domain);
      }
    }
  }

  for (const node of nodes) node.neighbors = [...new Set(node.neighbors)];

  return {
    definition,
    lift,
    cadence,
    nodes,
    nodeById,
    edges,
    edgeById,
    gmc,
    referenceEdges: edges.filter((edge) => edge.kind === 'reference'),
    memberEdges: edges.filter((edge) => edge.kind === 'member')
  };
}

/** Static health snapshot for a node, before per-frame modulation. */
export function baseNodeHealth(node) {
  const statePenalty = { normal: 0, degraded: 26, compensating: 14, malicious: 42, isolated: 58 }[node.state] ?? 0;
  const linkPenalty = clamp((92 - node.linkQuality) * 0.9, 0, 34);
  const thermalPenalty = clamp((node.temperature - 30) * 1.6, 0, 10);
  const drift = Math.abs(Number(node.asset?.drift) || 0);
  const driftPenalty = clamp(drift * 1.2e8, 0, 12);
  return clamp(Math.round(100 - statePenalty - linkPenalty - thermalPenalty - driftPenalty), 2, 100);
}

export function edgeQualityAt(edge, time, baseQuality = edge.quality) {
  const seed = hashString(edge.id);
  const phase = (seed % 628) / 100;
  const wave = Math.sin(time * 0.55 + phase) * 2.2 + Math.sin(time * 0.21 + phase * 0.5) * 1.1;
  return clamp(baseQuality + wave, 0, 100);
}

/** 0..1 progress of an injected disturbance, or null when inactive. */
export function injectionPhase(edge, time) {
  if (!Number.isFinite(edge.injectedAt)) return null;
  const duration = edge.injectedDuration || 25;
  const progress = (time - edge.injectedAt) / duration;
  return progress >= 0 && progress < 1 ? progress : null;
}

export function injectionQualityFactor(edge, time) {
  const progress = injectionPhase(edge, time);
  if (progress === null) return 1;
  if (progress < 0.35) return 0.55;
  if (progress < 0.75) return 0.55 + ((progress - 0.35) / 0.4) * 0.45;
  return 1;
}

export function edgeStatusFor(edge, quality, time, options = {}) {
  const sourceState = options.sourceState ?? edge.source.state;
  const targetState = options.targetState ?? edge.target.state;
  const inject = injectionPhase(edge, time);
  if (targetState === 'isolated' || sourceState === 'isolated') return 'interrupted';
  if (targetState === 'malicious' || sourceState === 'malicious') return 'interrupted';
  if (inject !== null && inject < 0.35) return 'congested';
  if (inject !== null && inject < 0.75) return 'strained';
  if (quality < 74) return 'congested';
  if (quality < 84 || targetState === 'degraded' || sourceState === 'degraded') return 'strained';
  if ((targetState === 'compensating' || sourceState === 'compensating') && quality < 92) return 'strained';
  return 'nominal';
}

export function nodeHealthAt(node, runtimeState, time) {
  const seed = hashString(node.id);
  const wave = Math.sin(time * 0.4 + (seed % 360) / 57) * 1.6;
  const effective = { ...node, state: runtimeState || node.state };
  return clamp(Math.round(baseNodeHealth(effective) + wave), 2, 100);
}

/** Breadth-first neighborhood around a node, both directions. */
export function collectNeighborhood(topology, nodeId, depth = 1) {
  const nodeIds = new Set();
  const edgeIds = new Set();
  const origin = topology.nodeById.get(nodeId);
  if (!origin) return { nodeIds, edgeIds, frontier: [] };
  nodeIds.add(nodeId);
  let frontier = [origin];
  for (let level = 0; level < depth; level += 1) {
    const next = [];
    for (const node of frontier) {
      for (const edge of node.edges) {
        edgeIds.add(edge.id);
        const otherId = edge.sourceId === node.id ? edge.targetId : edge.sourceId;
        if (!nodeIds.has(otherId)) {
          nodeIds.add(otherId);
          const other = topology.nodeById.get(otherId);
          if (other) next.push(other);
        }
      }
    }
    frontier = next;
  }
  return { nodeIds, edgeIds, frontier: frontier.map((node) => node.id) };
}

/** Directed downstream set: follows edges source→target (GMC → CH → CM). */
export function collectDownstream(topology, nodeId, limit = Infinity) {
  const result = new Set();
  const queue = [nodeId];
  while (queue.length) {
    const current = queue.shift();
    const node = topology.nodeById.get(current);
    if (!node) continue;
    for (const edge of node.edges) {
      if (edge.sourceId !== current) continue;
      const otherId = edge.targetId;
      if (!result.has(otherId) && otherId !== nodeId && result.size < limit) {
        result.add(otherId);
        queue.push(otherId);
      }
    }
  }
  return result;
}

export function directRelations(topology, nodeId) {
  const node = topology.nodeById.get(nodeId);
  if (!node) return { upstream: [], downstream: [] };
  const peer = (other) => ({ id: other.id, kind: other.kind, role: other.role, domain: other.domain });
  const upstream = node.edges
    .filter((edge) => edge.targetId === nodeId)
    .map((edge) => topology.nodeById.get(edge.sourceId))
    .filter(Boolean)
    .map(peer);
  const downstream = node.edges
    .filter((edge) => edge.sourceId === nodeId)
    .map((edge) => topology.nodeById.get(edge.targetId))
    .filter(Boolean)
    .map(peer);
  return { upstream, downstream };
}

/** Shortest upstream chain back to the GMC, returned as edge ids. */
export function findUpstreamChain(topology, nodeId) {
  if (!topology.gmc || nodeId === topology.gmc.id) return { edges: [], nodes: [topology.gmc?.id].filter(Boolean) };
  const parent = new Map();
  const queue = [topology.gmc.id];
  const visited = new Set(queue);
  while (queue.length) {
    const current = queue.shift();
    const node = topology.nodeById.get(current);
    if (!node) continue;
    for (const edge of node.edges) {
      const otherId = edge.sourceId === current ? edge.targetId : edge.sourceId;
      if (visited.has(otherId)) continue;
      visited.add(otherId);
      parent.set(otherId, { from: current, edge });
      if (otherId === nodeId) {
        const edges = [];
        const nodes = [nodeId];
        let cursor = nodeId;
        while (parent.has(cursor)) {
          const hop = parent.get(cursor);
          edges.unshift(hop.edge.id);
          nodes.unshift(hop.from);
          cursor = hop.from;
        }
        return { edges, nodes };
      }
      queue.push(otherId);
    }
  }
  return { edges: [], nodes: [] };
}
