import { validateScenario } from './schema.js';

const TAU = Math.PI * 2;
const DRIFT_CENTERS = [0.8e-8, 1.4e-8, 2.0e-8, 2.6e-8, 3.2e-8];
const DOMAIN_CENTERS = [
  [5.6, 2.8],
  [-4.9, 5.1],
  [-6.0, -3.8],
  [4.7, -6.2],
  [0.4, 8.4]
];
const DOMAIN_COUNTS = [5, 4, 4, 4, 4];

function createAssets() {
  const assets = [{
    id: 'GATEWAY-001',
    kind: 'coastal-station',
    role: 'gmc',
    domain: 0,
    position: [-11.2, 0.18, -6.4],
    rotation: [0, 0.7, 0],
    scale: 1.1,
    drift: 0,
    density: 3,
    state: 'normal',
    telemetry: {
      position: '-11.2 / -6.4 m',
      depth: '0 m',
      seaState: '3 级 · 合成',
      temperature: '19 °C',
      linkQuality: '98%',
      clockOffset: '0 µs',
    }
  }, {
    id: 'VESSEL-001',
    kind: 'vessel',
    role: 'ch',
    domain: 0,
    position: [0, 0.06, -12.6],
    rotation: [0, Math.PI / 2, 0],
    scale: 1.15,
    drift: 0.9e-8,
    density: 2.8,
    state: 'normal',
    telemetry: {
      position: '0.0 / -12.6 m',
      depth: '0 m',
      seaState: '3 级 · 合成',
      temperature: '20 °C',
      linkQuality: '91%',
      clockOffset: '0.8 µs',
      speed: '2.0 kn · 合成',
    }
  }, {
    id: 'AUV-001',
    kind: 'auv',
    role: 'cm',
    domain: 2,
    position: [0.8, -1.25, -2.2],
    rotation: [0, 0.35, 0],
    scale: 1.0,
    drift: 2.1e-8,
    density: 2.1,
    state: 'normal',
    telemetry: {
      position: '0.8 / -2.2 m',
      depth: '12.0 m · 合成',
      seaState: '3 级 · 合成',
      temperature: '16 °C',
      linkQuality: '76%',
      clockOffset: '-1.2 µs',
      speed: '0.8 kn · 合成',
    }
  }];

  let buoyIndex = 0;
  for (let domain = 0; domain < DOMAIN_COUNTS.length; domain += 1) {
    const [centerX, centerZ] = DOMAIN_CENTERS[domain];
    const count = DOMAIN_COUNTS[domain];
    for (let localIndex = 0; localIndex < count; localIndex += 1) {
      const angle = (localIndex / count) * TAU + domain * 0.41;
      const radius = 1.45 + (localIndex % 2) * 0.42;
      const x = centerX + Math.cos(angle) * radius;
      const z = centerZ + Math.sin(angle) * radius;
      const id = `BUOY-${String(buoyIndex + 1).padStart(3, '0')}`;
      let role = 'cm';
      let state = 'normal';
      let linkQuality = 93 - (buoyIndex % 8);
      let drift = DRIFT_CENTERS[domain] + ((localIndex % 3) - 1) * 0.07e-8;

      if (domain > 0 && localIndex === 0) role = 'ch';
      if (domain === 0 && localIndex === count - 1) {
        state = 'degraded';
        linkQuality = 61;
        drift += 0.18e-8;
      }
      if (domain === 4 && localIndex === count - 1) {
        role = 'noise';
        state = 'isolated';
        linkQuality = 7;
        drift = 1.6e-7;
      }

      assets.push({
        id,
        kind: 'buoy',
        role,
        domain,
        position: [x, 0.08 + (buoyIndex % 3) * 0.012, z],
        rotation: [0, -angle + Math.PI / 2, 0],
        scale: 0.85 + (buoyIndex % 3) * 0.025,
        drift,
        density: 2.3 - localIndex * 0.07,
        state,
        telemetry: {
          position: `${x.toFixed(1)} / ${z.toFixed(1)} m`,
          depth: '0 m',
          seaState: `${3 + (buoyIndex % 2)} 级 · 合成`,
          temperature: `${18 + (buoyIndex % 5)} °C`,
          linkQuality: `${linkQuality}%`,
          clockOffset: `${(((buoyIndex % 9) - 4) * 0.35).toFixed(1)} µs`,
        }
      });
      buoyIndex += 1;
    }
  }

  return assets;
}

function createMaritimeActs() {
  return [
  {
    "id": "field",
    "navLabel": "海面",
    "kicker": "00 · FIELD CONSTRAINTS",
    "title": "海况下的同步条件",
    "lede": "风、浪、盐雾、船体机动与水下传播共同约束海洋观测节点的时间同步。",
    "body": []
  },
  {
    "id": "hierarchy",
    "navLabel": "分层",
    "kicker": "01 · HIERARCHY",
    "title": "海岸站、船与浮标承接同一时间基准",
    "lede": "海岸站作为 GMC，水面船与各域浮标簇头承接参考，AUV 和成员浮标再与所在簇头对齐。",
    "body": []
  },
  {
    "id": "topology",
    "navLabel": "漂移域",
    "kicker": "02 · DRIFT DOMAINS",
    "title": "用海上簇群表达漂移域",
    "lede": "相对漂移把浮标、船与 AUV 组织成五个域，域外离群浮标被单独标记。",
    "body": []
  },
  {
    "id": "cadence",
    "navLabel": "异构频率",
    "kicker": "03 · ACOUSTIC CADENCE",
    "title": "声学链路需要更鲁棒和可辨认的同步频率",
    "lede": "域内残差、声学时延、链路不对称与能量预算共同决定重同步节奏，而不是让所有节点同时发报。",
    "body": []
  },
  {
    "id": "state",
    "navLabel": "状态",
    "kicker": "04 · STATE AWARENESS",
    "title": "节点状态在海上可见",
    "lede": "一枚退化浮标显示低声学链路质量，另一枚离群浮标被隔离标记。",
    "body": []
  },
  {
    "id": "evidence",
    "navLabel": "说明",
    "kicker": "05 · SYSTEM NOTES",
    "title": "海上物联网",
    "lede": "浮标、水面船、AUV 与岸基站在海况下共享同一时间基准。",
    "body": []
  }
];
}

const assets = createAssets();

export const maritimeScenario = {
  id: 'maritime',
  order: 2,
  name: '海洋观测',
  shortName: 'Maritime',
  tagline: '将时钟同步映射到海面与水下观测设备',
  evidence: {
    level: 'concept-adaptation',
    label: '场景化呈现',
    note: '海面与水下观测由浮标、水面船、AUV 与岸基站协同完成。',
    sources: []
  },
  theme: {
    accent: '#71d6d0',
    accentSoft: 'rgba(113,214,208,.12)',
    surfaceTint: '#04181d',
    domainColors: ['#6fe3c1', '#e2b25c', '#7fb7ff', '#f29b9b', '#b8d98d']
  },
  scale: {
    simulatedNodes: 24,
    displayedAssets: 24,
    domains: 5,
    representation: '21 个浮标 + 1 艘水面船 + 1 台 AUV + 1 个海岸站'
  },
  acts: createMaritimeActs(),
  scene: {
    environment: 'maritime-ocean',
    seed: 20261130,
    assets,
    cameraPoses: {
      hero: { p: [0, 9, 21], l: [0, 0, 0] },
      field: { p: [12, 6.2, 16], l: [0, 0, 0] },
      hierarchy: { p: [0, 14, 17], l: [0, 0, 0] },
      topology: { p: [0, 19, 15], l: [0, 0, 0] },
      cadence: { p: [11, 7, 16], l: [0, 0, 0] },
      state: { p: [0, 8, 20], l: [0, 0, 0] },
      evidence: { p: [0, 12, 24], l: [0, 0, 0] }
    }
  }
};

validateScenario(maritimeScenario);
