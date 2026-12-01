import { validateScenario } from './schema.js';

const TAU = Math.PI * 2;
const SECTOR_COUNTS = [8, 8, 8, 8, 6];
const DRIFT_CENTERS = [1.0e-8, 1.8e-8, 2.6e-8, 3.4e-8, 4.2e-8];

function sectorAngle(domain) {
  return -Math.PI / 2 + (domain / 5) * TAU;
}

function createAssets() {
  const assets = [];
  let index = 0;

  for (let domain = 0; domain < SECTOR_COUNTS.length; domain += 1) {
    const count = SECTOR_COUNTS[domain];
    const angle = sectorAngle(domain);
    for (let localIndex = 0; localIndex < count; localIndex += 1) {
      const row = Math.floor(localIndex / 4);
      const column = localIndex % 4;
      const rowCount = Math.min(4, count - row * 4);
      const radius = 6.4 + row * 2.1 + (domain % 2) * 0.35;
      const assetAngle = angle + (column - (rowCount - 1) / 2) * 0.23;
      const height = 3.3 + row * 0.7 + (domain % 3) * 0.15;
      const id = `UAV-${String(index + 1).padStart(3, '0')}`;
      let role = domain > 0 && localIndex === 0 ? 'ch' : 'cm';
      let state = 'normal';
      let linkQuality = 94 - (index % 7);
      let drift = DRIFT_CENTERS[domain] + ((localIndex % 3) - 1) * 0.08e-8;

      if (id === 'UAV-018') {
        state = 'degraded';
        linkQuality = 64;
        drift += 0.2e-8;
      }
      if (id === 'UAV-038') {
        role = 'noise';
        state = 'isolated';
        linkQuality = 8;
        drift = 1.8e-7;
      }

      assets.push({
        id,
        kind: 'quadrotor',
        role,
        domain,
        position: [Math.cos(assetAngle) * radius, height, Math.sin(assetAngle) * radius],
        rotation: [0, -assetAngle + Math.PI / 2, 0],
        scale: 0.78 + (domain % 2) * 0.02,
        drift,
        density: 2.4 - localIndex * 0.08,
        state,
        telemetry: {
          altitude: `${height.toFixed(1)} m`,
          speed: `${(1.2 + (index % 5) * 0.2).toFixed(1)} m/s`,
          linkQuality: `${linkQuality}%`,
          clockOffset: `${(((index % 9) - 4) * 0.4).toFixed(1)} µs`,
          battery: `${88 - (index % 12)}%`,
        }
      });
      index += 1;
    }
  }

  assets.push({
    id: 'GCS-001',
    kind: 'ground-station',
    role: 'ch',
    domain: 0,
    position: [-8, 0, 7.2],
    rotation: [0, 0, 0],
    scale: 1.1,
    drift: 0,
    density: 3,
    state: 'normal',
    telemetry: {
      altitude: '0 m',
      speed: '0 m/s',
      linkQuality: '98%',
      clockOffset: '0 µs',
      battery: '100%',
    }
  });

  assets.push({
    id: 'SAT-001',
    kind: 'satellite',
    role: 'gmc',
    domain: 0,
    position: [0, 7.0, -4.5],
    rotation: [0, 0, 0],
    scale: 1.05,
    drift: 0,
    density: 3,
    state: 'normal',
    telemetry: {
      altitude: '550 km · 压缩显示',
      speed: '7.6 km/s',
      linkQuality: '97%',
      clockOffset: '0 µs',
      battery: '太阳能',
    }
  });

  return assets;
}

function createUavActs() {
  return [
  {
    "id": "field",
    "navLabel": "作业",
    "kicker": "00 · AGRICULTURAL OPERATION",
    "title": "五条作业带，共享同一个时间基准",
    "lede": "卫星提供 GMC 参考，无人机在风、机动、链路不对称与能量限制下协同喷洒。",
    "body": []
  },
  {
    "id": "hierarchy",
    "navLabel": "协同",
    "kicker": "01 · HIERARCHY",
    "title": "卫星、簇头与成员各就各位",
    "lede": "卫星作为 GMC 广播参考，五条作业带的簇头再向下承接，成员无人机在喷头开关前完成对齐。",
    "body": []
  },
  {
    "id": "topology",
    "navLabel": "分区",
    "kicker": "02 · WORK ZONES",
    "title": "用作业带表达漂移域",
    "lede": "相对漂移把五条作业带组织成概念域，域外离群点被单独标记。",
    "body": []
  },
  {
    "id": "cadence",
    "navLabel": "异构频率",
    "kicker": "03 · CADENCE UNDER MOBILITY",
    "title": "同步频率需要服从飞行状态和更鲁棒的特征判断",
    "lede": "域内残差、链路不对称与能量预算共同决定重同步节奏，让喷头在正确的时间窗口开启。",
    "body": []
  },
  {
    "id": "state",
    "navLabel": "状态",
    "kicker": "04 · STATE AWARENESS",
    "title": "退化与隔离在飞行中可见",
    "lede": "一架退化无人机加密示意脉冲，另一架离群无人机被隔离标记。",
    "body": []
  },
  {
    "id": "evidence",
    "navLabel": "说明",
    "kicker": "05 · SYSTEM NOTES",
    "title": "农业植保",
    "lede": "38 架四旋翼、卫星 GMC 与地面站在五条作业带协同作业。",
    "body": []
  }
];
}

const assets = createAssets();

export const uavScenario = {
  id: 'uav',
  order: 1,
  name: '农业植保',
  shortName: 'UAV',
  tagline: '用同步时钟组织无人机喷洒作业',
  evidence: {
    level: 'concept-adaptation',
    label: '场景化呈现',
    note: '农业喷洒由 38 架四旋翼、卫星 GMC 与地面站协同完成。',
    sources: []
  },
  theme: {
    accent: '#d9a45b',
    accentSoft: 'rgba(217,164,91,.12)',
    surfaceTint: '#071417',
    domainColors: ['#6fe3c1', '#e2b25c', '#7fb7ff', '#f29b9b', '#b8d98d']
  },
  scale: {
    simulatedNodes: 40,
    displayedAssets: 40,
    domains: 5,
    representation: '38 架四旋翼 + 1 个地面站 + 1 颗卫星'
  },
  acts: createUavActs(),
  scene: {
    environment: 'uav-airspace',
    seed: 20261130,
    assets,
    cameraPoses: {
      hero: { p: [0, 10.5, 21], l: [0, 1.5, 0] },
      field: { p: [10, 6.5, 15], l: [0, 1.4, 0] },
      hierarchy: { p: [0, 13, 18], l: [0, 1.2, 0] },
      topology: { p: [0, 17, 15], l: [0, 0.8, 0] },
      cadence: { p: [10.5, 7.5, 15.5], l: [0, 1.2, 0] },
      state: { p: [0, 9, 19], l: [0, 1.2, 0] },
      evidence: { p: [0, 13, 23], l: [0, 1.0, 0] }
    }
  }
};

validateScenario(uavScenario);
