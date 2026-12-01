import { validateScenario } from './schema.js';

const ZONES = [
  {
    domain: 0,
    center: [-12, -6],
    rotation: 0,
    slots: [[-3.3, -2.2], [0, -2.2], [3.3, -2.2], [-3.3, 2.2], [0, 2.2], [3.3, 2.2]],
    kinds: ['cnc', 'cnc', 'cnc', 'cnc', 'sensor-cabinet', 'sensor-cabinet']
  },
  {
    domain: 1,
    center: [0, -6],
    rotation: 0,
    slots: [[-2.7, -2.1], [2.7, -2.1], [-2.7, 2.1], [2.7, 2.1], [0, 0], [0, 2.9]],
    kinds: ['robot-arm', 'robot-arm', 'robot-arm', 'robot-arm', 'cnc', 'sensor-cabinet']
  },
  {
    domain: 2,
    center: [12, -6],
    rotation: 0,
    slots: [[-3, -2], [0, -2], [3, -2], [-2.4, 2], [2.4, 2], [4.5, 2]],
    kinds: ['agv', 'agv', 'agv', 'sensor-cabinet', 'sensor-cabinet', 'sensor']
  },
  {
    domain: 3,
    center: [-7, 6],
    rotation: Math.PI,
    slots: [[-6, 0], [-3, 0], [0, 0], [3, 0], [6, 0]],
    kinds: ['sensor-cabinet', 'sensor-cabinet', 'sensor', 'sensor', 'sensor']
  },
  {
    domain: 4,
    center: [8, 6],
    rotation: Math.PI,
    slots: [[-6, 0], [-3, 0], [0, 0], [3, 0], [6, 0]],
    kinds: ['gateway', 'gateway', 'sensor-cabinet', 'sensor-cabinet', 'sensor']
  }
];
const KIND_SCALE = {
  cnc: 1.2,
  'robot-arm': 1.25,
  agv: 1.15,
  gateway: 1.35,
  'sensor-cabinet': 1.1,
  sensor: 1.15
};

function createAssets() {
  const assets = [];
  let index = 0;

  for (const zone of ZONES) {
    zone.kinds.forEach((kind, slotIndex) => {
      const [sx, sz] = zone.slots[slotIndex];
      index += 1;
      assets.push({
        id: `IIOT-${String(index).padStart(3, '0')}`,
        kind,
        role: 'cm',
        domain: zone.domain,
        position: [zone.center[0] + sx, 0, zone.center[1] + sz],
        rotation: [0, zone.rotation, 0],
        scale: KIND_SCALE[kind],
        drift: (zone.domain * 2 + 1) * 1e-8,
        density: 1.5 - slotIndex * 0.05,
        state: 'normal',
        telemetry: {
          clockOffset: `${Math.round(((index - 1) % 7) * 8) / 10} µs`,
          temperature: `${24 + ((index - 1) % 9)} °C`,
          linkQuality: `${92 - ((index - 1) % 11)}%`,
          packetRate: `${(1.2 + ((index - 1) % 5) * 0.3).toFixed(1)} pkt/s`
        }
      });
    });
  }

  const gmc = assets.find((asset) => asset.kind === 'gateway');
  gmc.role = 'gmc';
  gmc.domain = 4;
  gmc.position = [0, 0, 0];
  gmc.rotation = [0, 0, 0];
  gmc.scale = 1.6;
  gmc.density = 2.2;

  for (let domain = 0; domain < 5; domain += 1) {
    const head = assets.find((asset) => asset.domain === domain && asset.role !== 'gmc');
    if (head) head.role = 'ch';
  }

  return assets;
}

function createIIoTActs() {
  return [
  {
    "id": "field",
    "navLabel": "漂移",
    "kicker": "00 · THE DRIFT",
    "title": "时间不是免费的",
    "lede": "低成本石英晶振的制造偏差与环境漂移，会让“同时”迅速失效。",
    "body": []
  },
  {
    "id": "hierarchy",
    "navLabel": "分层",
    "kicker": "01 · HIERARCHY",
    "title": "先建立三层时间秩序",
    "lede": "GMC → 簇头 CH → 簇成员 CM，逐层对齐同一个时间基准。",
    "body": []
  },
  {
    "id": "topology",
    "navLabel": "分组",
    "kicker": "02 · TOPOLOGY",
    "title": "基于密度和漂移的特征分组",
    "lede": "不预设簇数，不依赖固定阈值。密度结构在哪里断开，同步域就在哪里分开。",
    "body": []
  },
  {
    "id": "cadence",
    "navLabel": "自适应频率调度",
    "kicker": "03 · CADENCE",
    "title": "每个域，按自己的精度呼吸",
    "lede": "给定精度上界 ，同步间隔由域内残差漂移统计直接解出。",
    "body": []
  },
  {
    "id": "state",
    "navLabel": "状态",
    "kicker": "04 · STATE",
    "title": "设备状态自我感知",
    "lede": "时钟、温度、电压、丢包率与服役时长，构成一条只属于该节点的观测序列。",
    "body": []
  },
  {
    "id": "evidence",
    "navLabel": "效果",
    "kicker": "05 · OUTCOME",
    "title": "工业物联网",
    "lede": "150 节点、100 次独立 Monte-Carlo。精度与开销同时下降，并在温漂与攻击下保持稳定。",
    "body": []
  }
];
}

const assets = createAssets();
const gmc = assets.find((asset) => asset.kind === 'gateway');
gmc.role = 'gmc';
for (let domain = 0; domain < 5; domain += 1) {
  const head = assets.find((asset) => asset.domain === domain && asset.role !== 'gmc');
  head.role = 'ch';
}

export const iiotScenario = {
  id: 'iiot',
  order: 0,
  name: '工业物联网',
  shortName: 'IIoT',
  tagline: '让工厂设备共享同一个时间基准',
  evidence: {
    level: 'paper-simulation',
    label: '主文献仿真数据',
    note: '150 节点、100 次独立 Monte-Carlo；包含 28 个代表性设备孪生体。',
    sources: []
  },
  theme: {
    accent: '#d9a45b',
    accentSoft: 'rgba(217,164,91,.12)',
    surfaceTint: '#081a18',
    domainColors: ['#6fe3c1', '#e2b25c', '#7fb7ff', '#f29b9b', '#b8d98d']
  },
  scale: {
    simulatedNodes: 150,
    displayedAssets: 28,
    domains: 5,
    representation: '28 个代表性设备孪生体 / 150 个仿真节点'
  },
  acts: createIIoTActs(),
  scene: {
    environment: 'factory',
    seed: 20261130,
    networkLift: 3.2,
    assets,
    cameraPoses: {
      hero: { p: [15, 9, 18], l: [0, 2, 0] },
      field: { p: [14, 6, 13], l: [-2, 2, -3] },
      hierarchy: { p: [0, 13, 18], l: [0, 1.5, 0] },
      topology: { p: [0, 18, 17], l: [0, 1, 0] },
      cadence: { p: [14, 8, 15], l: [-1, 2, 0] },
      state: { p: [-14, 7, 15], l: [1, 2, 0] },
      evidence: { p: [0, 15, 27], l: [0, 1.2, 0] }
    }
  }
};

validateScenario(iiotScenario);
