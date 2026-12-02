import { el } from './render.js';

const ROLE_LABELS = {
  gmc: 'GMC · 总主时钟',
  ch: '簇头 CH',
  cm: '簇成员 CM',
  noise: '噪声 / 离群'
};

const KIND_LABELS = {
  cnc: '数控机床',
  'robot-arm': '工业机械臂',
  agv: '自动导引车',
  gateway: '工业网关',
  'sensor-cabinet': '传感机柜',
  sensor: '传感器节点',
  quadrotor: '四旋翼无人机',
  'ground-station': '地面控制站',
  satellite: '卫星参考源',
  vessel: '水面舰船',
  buoy: '海洋浮标',
  auv: '自主水下航行器',
  'coastal-station': '岸基站点'
};

const STATE_LABELS = {
  normal: '正常',
  degraded: '退化',
  compensating: '补偿中',
  malicious: '恶意',
  isolated: '隔离'
};

const TELEMETRY_LABELS = {
  clockOffset: '钟差',
  temperature: '温度',
  linkQuality: '链路质量',
  packetRate: '包速率',
  altitude: '高度',
  speed: '速度',
  battery: '电量',
  position: '位置',
  depth: '深度',
  seaState: '海况',
};

let activeSelect = null;
let selectionHandler = null;
let notifyingClear = false;
let telemetryReturnFocus = null;
let telemetryFocusMoved = false;
let sheetKeyHandler = null;
let inertSnapshot = null;
let telemetryStateGetter = null;
let telemetryStateAsset = null;
let telemetryStateTimer = null;
let telemetryStateLast = null;
let telemetryClockStartedAt = 0;
let telemetryPoseGetter = null;
let telemetryQualityGetter = null;
let telemetryScenarioId = null;
let telemetryLastPose = null;
let telemetryLastPoseAt = 0;
let telemetrySpeed = 0;

function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 520px)').matches;
  }
  return window.innerWidth <= 520;
}

function canRestoreFocus(element) {
  return Boolean(
    element
    && element !== document.body
    && element !== document.documentElement
    && element.isConnected !== false
    && typeof element.focus === 'function'
  );
}

function ensureTelemetryPanel() {
  if (typeof document === 'undefined') return null;
  let panel = document.querySelector('#telemetryPanel');
  if (!panel) {
    panel = el('aside', 'telemetry-panel telemetry-inspector');
    panel.id = 'telemetryPanel';
    panel.setAttribute('aria-label', '设备遥测');
    panel.setAttribute('aria-live', 'polite');
    panel.hidden = true;
    document.body?.append(panel);
  }
  return panel;
}

function ensureTelemetrySheet() {
  if (typeof document === 'undefined') return null;
  let sheet = document.querySelector('#telemetrySheet');
  if (!sheet) {
    sheet = el('aside', 'telemetry-sheet');
    sheet.id = 'telemetrySheet';
    sheet.setAttribute('aria-label', '设备遥测');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.hidden = true;
    document.body?.append(sheet);
  }
  return sheet;
}

function updateRuntimeStateField(state) {
  if (!state || state === telemetryStateLast) return;
  telemetryStateLast = state;
  const fields = [
    document.querySelector('#telemetryPanel')?.querySelector('[data-field="state"]'),
    document.querySelector('#telemetrySheet')?.querySelector('[data-field="state"]')
  ].filter(Boolean);
  for (const field of fields) {
    field.textContent = STATE_LABELS[state] ?? state;
    field.className = `state-${state}`;
  }
}

function hashAssetId(id) {
  let hash = 2166136261;
  const text = String(id ?? '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function formatDynamicClockOffset(asset, elapsedSeconds = 0) {
  const initial = Number.parseFloat(String(asset?.telemetry?.clockOffset ?? '0')) || 0;
  const drift = Number.isFinite(asset?.drift) ? asset.drift : 1e-8;
  const domain = Number.isFinite(asset?.domain) ? asset.domain : 0;
  const seed = hashAssetId(asset?.id);
  const period = 4.2 + domain * 1.15 + (seed % 3) * 0.35;
  const phase = ((domain * 0.37) + (seed % 17) / 100) % 1;
  const cycle = (elapsedSeconds + phase * period) % period;
  const direction = seed % 2 === 0 ? -1 : 1;
  const rise = direction * drift * 1e7 * cycle;
  const swing = 0.32 + (seed % 5) * 0.07;
  const jitter = Math.sin(elapsedSeconds * 1.9 + (seed % 628) / 100) * swing;
  const value = initial + rise + jitter;
  const magnitude = Math.abs(value).toFixed(2);
  return `${value < -0.005 ? '−' : ''}${magnitude} µs`;
}

function updateClockOffsetField(asset, elapsedSeconds) {
  const fields = [
    document.querySelector('#telemetryPanel')?.querySelector('[data-field="clockOffset"]'),
    document.querySelector('#telemetrySheet')?.querySelector('[data-field="clockOffset"]')
  ].filter(Boolean);
  const value = formatDynamicClockOffset(asset, elapsedSeconds);
  for (const field of fields) field.textContent = value;
}

function startStatePolling(asset, runtimeState, getter, options = {}) {
  telemetryStateGetter = getter;
  telemetryStateAsset = asset;
  telemetryStateLast = runtimeState;
  telemetryPoseGetter = options.getAssetPose ?? null;
  telemetryQualityGetter = options.getLinkQuality ?? null;
  telemetryScenarioId = options.scenarioId ?? null;
  const initialPose = options.getAssetPose?.(asset) ?? asset.position;
  telemetryLastPose = Array.isArray(initialPose) ? [...initialPose] : null;
  telemetryLastPoseAt = Date.now();
  telemetrySpeed = 0;
  telemetryClockStartedAt = Date.now();
  updateLiveTelemetry(asset, 0, telemetryLastPose);
  if (telemetryStateTimer) clearInterval(telemetryStateTimer);
  telemetryStateTimer = null;
  telemetryStateTimer = setInterval(() => {
    const now = Date.now();
    const elapsedSeconds = (now - telemetryClockStartedAt) / 1000;
    if (telemetryStateGetter && telemetryStateAsset) {
      updateRuntimeStateField(telemetryStateGetter(telemetryStateAsset));
    }
    if (telemetryQualityGetter && telemetryStateAsset) {
      const quality = telemetryQualityGetter(telemetryStateAsset);
      if (Number.isFinite(quality)) {
        updateField('[data-field="telemetry.linkQuality"]', `${Math.round(quality)}%`);
      }
    }
    if (telemetryStateAsset) {
      const pose = telemetryPoseGetter ? telemetryPoseGetter(telemetryStateAsset) : null;
      if (Array.isArray(pose) && telemetryLastPose) {
        const dt = Math.max(0.001, (now - telemetryLastPoseAt) / 1000);
        const distance = Math.hypot(pose[0] - telemetryLastPose[0], pose[2] - telemetryLastPose[2]);
        telemetrySpeed = telemetrySpeed * 0.55 + (distance / dt) * 0.45;
        telemetryLastPose = [...pose];
        telemetryLastPoseAt = now;
        updateField('[data-field="speed"]', formatSceneSpeed(telemetrySpeed, telemetryScenarioId));
      }
      updateLiveTelemetry(telemetryStateAsset, elapsedSeconds, pose || telemetryLastPose);
    }
  }, 150);
  telemetryStateTimer?.unref?.();
}

function stopStatePolling() {
  if (telemetryStateTimer) clearInterval(telemetryStateTimer);
  telemetryStateTimer = null;
  telemetryStateGetter = null;
  telemetryStateAsset = null;
  telemetryStateLast = null;
  telemetryClockStartedAt = 0;
  telemetryPoseGetter = null;
  telemetryQualityGetter = null;
  telemetryScenarioId = null;
  telemetryLastPose = null;
  telemetryLastPoseAt = 0;
  telemetrySpeed = 0;
}

function addField(list, label, value, field, className = '') {
  const item = el('div', 'telemetry-field');
  const description = el('dt', '', label);
  const detail = el('dd', className, String(value));
  if (field) detail.dataset.field = field;
  item.append(description, detail);
  list.append(item);
}

function formatDrift(value) {
  return Number.isFinite(value) ? `${value.toExponential(2)} s⁻¹` : String(value);
}

function formatDensity(value) {
  return Number.isFinite(value) ? value.toFixed(2) : String(value);
}

const CLUSTER_NAMES = {
  iiot: ['CNC 加工单元', '机器人单元', 'AGV 物流区', '传感与质检区', '边缘网关区'],
  uav: ['作业带 1', '作业带 2', '作业带 3', '作业带 4', '作业带 5'],
  maritime: ['近岸浮标集群', '东部浮标集群', '深水浮标集群', '南部浮标集群', '北部浮标集群']
};

function clusterLabel(asset, scenarioId) {
  if (asset.role === 'gmc') {
    if (scenarioId === 'uav') return '全域 · 卫星 GMC';
    if (scenarioId === 'maritime') return '岸基 · GMC 主时钟';
    return '全域 · 中央 GMC';
  }
  const names = CLUSTER_NAMES[scenarioId] || [];
  const domain = Number.isFinite(asset.domain) ? asset.domain : 0;
  const name = names[domain] || `集群 ${domain + 1}`;
  return `D${domain + 1} · ${name}`;
}

function formatDynamicDrift(asset, elapsedSeconds = 0) {
  const drift = Number.isFinite(asset?.drift) ? asset.drift : 0;
  if (drift === 0) return '0.00e+0 s⁻¹';
  const seed = hashAssetId(asset.id);
  const factor = 1 + Math.sin(elapsedSeconds * 0.9 + (seed % 100) / 20) * 0.035;
  return `${(drift * factor).toExponential(2)} s⁻¹`;
}

function formatScenePosition(asset, scenarioId, pose) {
  const fallback = Array.isArray(asset?.position) ? asset.position : [0, 0, 0];
  const source = Array.isArray(pose) ? pose : fallback;
  const x = Number.isFinite(source[0]) ? source[0] : fallback[0];
  const z = Number.isFinite(source[2]) ? source[2] : fallback[2];
  if (scenarioId === 'iiot') return `X ${x.toFixed(1)} / Z ${z.toFixed(1)} m`;
  if (scenarioId === 'uav') {
    const lat = 30.2741 + z * 0.00012;
    const lon = 120.1551 + x * 0.00012;
    return `${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E`;
  }
  const lat = 29.86 + z * 0.00018;
  const lon = 122.31 + x * 0.00018;
  return `${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E`;
}

export function formatSceneSpeed(speed, scenarioId) {
  if (!Number.isFinite(speed) || speed < 0.01) return scenarioId === 'maritime' ? '0.00 kn' : '0.00 m/s';
  return scenarioId === 'maritime' ? `${(speed * 1.15).toFixed(2)} kn` : `${speed.toFixed(2)} m/s`;
}

function sensorFields(asset, scenarioId, elapsedSeconds = 0) {
  const seed = hashAssetId(asset.id);
  const wave = Math.sin(elapsedSeconds * 0.9 + seed * 0.01);
  if (scenarioId === 'iiot') {
    if (asset.kind === 'cnc') return [
      { key: 'spindle', label: '主轴转速', value: `${Math.round(1450 + (seed % 600) + wave * 40)} rpm` },
      { key: 'vibration', label: '振动', value: `${(0.8 + (seed % 5) * 0.12 + wave * 0.08).toFixed(2)} mm/s` }
    ];
    if (asset.kind === 'robot-arm') return [
      { key: 'cycle', label: '循环节拍', value: `${(6.2 + (seed % 7) * 0.3 + wave * 0.1).toFixed(1)} s` },
      { key: 'jointLoad', label: '关节负载', value: `${Math.round(58 + (seed % 20) + wave * 4)} %` }
    ];
    if (asset.kind === 'agv') return [
      { key: 'load', label: '载荷', value: `${Math.round(120 + (seed % 180))} kg` },
      { key: 'battery', label: '电量', value: `${Math.max(42, Math.round(88 - (seed % 22) - (elapsedSeconds % 60) * 0.1))} %` }
    ];
    if (asset.kind === 'gateway') return [
      { key: 'nodes', label: '接入节点', value: `${8 + (seed % 14)} 个` },
      { key: 'uplink', label: '上行速率', value: `${(18 + (seed % 20) + wave * 2).toFixed(1)} Mb/s` }
    ];
    if (asset.kind === 'sensor-cabinet') return [
      { key: 'humidity', label: '湿度', value: `${Math.round(42 + (seed % 20) + wave * 2)} %` },
      { key: 'power', label: '功率', value: `${(120 + (seed % 80) + wave * 8).toFixed(0)} W` }
    ];
    return [
      { key: 'measure', label: '测量值', value: `${(23 + (seed % 8) + wave * 0.3).toFixed(1)} °C` },
      { key: 'battery', label: '电量', value: `${Math.max(35, Math.round(86 - (seed % 30)))} %` }
    ];
  }
  if (scenarioId === 'uav') {
    if (asset.kind === 'quadrotor') return [
      { key: 'flow', label: '喷头流量', value: `${(0.72 + (seed % 8) * 0.02 + wave * 0.05).toFixed(2)} L/min` },
      { key: 'tank', label: '药箱余量', value: `${Math.max(28, Math.round(82 - (seed % 24) - (elapsedSeconds % 90) * 0.15))} %` }
    ];
    if (asset.kind === 'satellite') return [
      { key: 'elevation', label: '链路仰角', value: `${Math.round(56 + wave * 3)}°` },
      { key: 'stability', label: '星钟稳定度', value: `${(1.2 + (seed % 5) * 0.1).toFixed(1)}e-13` }
    ];
    return [
      { key: 'pump', label: '补给泵压', value: `${(2.4 + wave * 0.2).toFixed(2)} bar` },
      { key: 'tank', label: '补给罐位', value: `${Math.round(76 + (seed % 18))} %` }
    ];
  }
  if (asset.kind === 'buoy') return [
    { key: 'waveHeight', label: '波高', value: `${(0.6 + (seed % 9) * 0.12 + wave * 0.08).toFixed(2)} m` },
    { key: 'salinity', label: '盐度', value: `${(32 + (seed % 4) + wave * 0.2).toFixed(1)} psu` }
  ];
  if (asset.kind === 'vessel') return [
    { key: 'engine', label: '主机功率', value: `${Math.round(118 + wave * 6)} kW` },
    { key: 'heading', label: '航向', value: `${Math.round((seed % 360 + elapsedSeconds * 8) % 360)}°` }
  ];
  if (asset.kind === 'auv') return [
    { key: 'thruster', label: '推进功率', value: `${Math.round(380 + wave * 18)} W` },
    { key: 'battery', label: '电量', value: `${Math.round(74 - (seed % 16))} %` }
  ];
  return [
    { key: 'tide', label: '潮位', value: `${(1.4 + wave * 0.2).toFixed(2)} m` },
    { key: 'air', label: '气温', value: `${(17 + (seed % 5) + wave * 0.3).toFixed(1)} °C` }
  ];
}

function updateField(selector, value) {
  const fields = [
    document.querySelector('#telemetryPanel')?.querySelector(selector),
    document.querySelector('#telemetrySheet')?.querySelector(selector)
  ].filter(Boolean);
  for (const field of fields) field.textContent = value;
}

function updateLiveTelemetry(asset, elapsedSeconds, pose) {
  updateField('[data-field="clockOffset"]', formatDynamicClockOffset(asset, elapsedSeconds));
  updateField('[data-field="drift"]', formatDynamicDrift(asset, elapsedSeconds));
  for (const field of sensorFields(asset, telemetryScenarioId, elapsedSeconds)) {
    updateField(`[data-field="sensor.${field.key}"]`, field.value);
  }
  if (pose && telemetryScenarioId) {
    updateField('[data-field="coordinate"]', formatScenePosition(asset, telemetryScenarioId, pose));
  }
}

function renderRelationsBlock(relations, options = {}) {
  const block = el('section', 'twin-relations');
  block.setAttribute('aria-label', '拓扑关联');
  const head = el('p', 'twin-rel-head');
  head.append(el('span', '', '拓扑关联'), el('em', 'twin-rel-sim', 'RULE · DEMO'));
  block.append(head);

  const health = el('div', 'twin-rel-health');
  const bar = el('span', 'twin-rel-bar');
  const fill = el('i');
  fill.style.width = `${Math.max(0, Math.min(100, relations.health))}%`;
  bar.append(fill);
  health.append(el('span', '', `节点健康 ${relations.health}`), bar);
  block.append(health);

  const row = (label, value) => {
    const line = el('p', 'twin-rel-row');
    line.append(el('span', '', label), el('b', '', String(value)));
    return line;
  };
  block.append(
    row('上游 / 下游', `${relations.upstream.length} / ${relations.downstream.length}`),
    row('下游影响', `${relations.impactCount} 个节点`),
    row('展开层级', `L${relations.depth}`)
  );

  if (relations.compensation) {
    block.append(row(
      '补偿进度',
      `${Math.round(relations.compensation.progress * 100)}% · 剩余 ${Math.ceil(relations.compensation.remaining)}s`
    ));
  }

  const actions = el('div', 'twin-rel-actions');
  if (options.onDepthChange) {
    const expand = el('button', 'twin-rel-btn');
    expand.type = 'button';
    expand.textContent = relations.depth >= 3 ? '收起邻近 · L1' : `展开邻近 · L${relations.depth + 1}`;
    expand.addEventListener('click', () => {
      options.onDepthChange(relations.depth >= 3 ? 1 : relations.depth + 1);
    });
    actions.append(expand);
  }
  if (options.onTrace) {
    const trace = el('button', 'twin-rel-btn');
    trace.type = 'button';
    trace.textContent = '追踪上游链';
    trace.addEventListener('click', () => options.onTrace());
    actions.append(trace);
  }
  if (options.onFocus) {
    const focus = el('button', 'twin-rel-btn');
    focus.type = 'button';
    focus.textContent = '定位视角';
    focus.addEventListener('click', () => options.onFocus());
    actions.append(focus);
  }
  block.append(actions);

  const verdict = el('p', 'twin-rel-verdict');
  if (relations.state === 'isolated' || relations.state === 'malicious') {
    verdict.textContent = `节点异常，${relations.impactCount} 个下游节点受影响；建议先隔离再复核。`;
  } else if (relations.state === 'compensating') {
    verdict.textContent = '节点正在自动补偿，链路质量回升中，预计短时内恢复标定。';
  } else if (relations.state === 'degraded') {
    verdict.textContent = '节点退化，链路质量偏低；建议复核上游链路与漂移残差。';
  } else if (relations.role === 'gmc') {
    verdict.textContent = '总主时钟为全网唯一基准，稳定性决定所有同步域精度。';
  } else {
    verdict.textContent = '节点处于标定状态，无传播风险。';
  }
  block.append(verdict);
  return block;
}

function renderTelemetryDetails(asset, scenario, runtimeState = asset.state, extras = {}) {
  const details = el('section', 'telemetry-details');
  details.setAttribute('aria-label', `${asset.id} 遥测详情`);
  const header = el('header', 'telemetry-header');
  header.append(
    el('p', 'telemetry-kicker', scenario?.name ?? '设备遥测'),
    el('h2', 'telemetry-title', asset.id)
  );
  details.append(header);

  const list = el('dl', 'telemetry-grid');
  const scenarioId = scenario?.id;
  addField(list, '设备 ID', asset.id, 'id');
  addField(list, '设备类型', KIND_LABELS[asset.kind] ?? asset.kind, 'kind');
  addField(list, '同步角色', ROLE_LABELS[asset.role] ?? asset.role, 'role');
  addField(list, '所属集群', clusterLabel(asset, scenarioId), 'cluster');
  addField(list, '漂移域', Number.isFinite(asset.domain) ? `D${asset.domain + 1}` : asset.domain, 'domain');
  addField(list, '相对漂移', formatDynamicDrift(asset, 0), 'drift');
  addField(list, scenarioId === 'iiot' ? '厂区坐标' : 'GPS 坐标', formatScenePosition(asset, scenarioId, asset.position), 'coordinate');
  addField(list, '速度', formatSceneSpeed(0, scenarioId), 'speed');
  addField(list, '密度', formatDensity(asset.density), 'density');
  addField(list, '状态', STATE_LABELS[runtimeState] ?? runtimeState, 'state', `state-${runtimeState}`);
  addField(list, '钟差', formatDynamicClockOffset(asset, 0), 'clockOffset');

  for (const [key, value] of Object.entries(asset.telemetry ?? {})) {
    if (['telemetrySource', 'position', 'speed', 'clockOffset'].includes(key)) continue;
    const displayValue = key === 'linkQuality' && Number.isFinite(extras.relations?.linkQuality)
      ? `${Math.round(extras.relations.linkQuality)}%`
      : value;
    addField(list, TELEMETRY_LABELS[key] ?? key, displayValue, `telemetry.${key}`);
  }
  for (const field of sensorFields(asset, scenarioId, 0)) {
    addField(list, field.label, field.value, `sensor.${field.key}`);
  }
  details.append(list);
  if (extras.relations) details.append(renderRelationsBlock(extras.relations, extras));
  return details;
}

function setModalInert(panel, active) {
  const app = document.querySelector('#app');
  const targets = [app, panel].filter(Boolean);
  if (active) {
    inertSnapshot = targets.map((target) => ({ target, inert: target.inert === true }));
    for (const { target } of inertSnapshot) target.inert = true;
    return;
  }
  if (inertSnapshot) {
    for (const { target, inert } of inertSnapshot) target.inert = inert;
    inertSnapshot = null;
  } else {
    for (const target of targets) target.inert = false;
  }
}

function sheetFocusables(sheet) {
  return [
    ...sheet.querySelectorAll('button'),
    ...sheet.querySelectorAll('a'),
    ...sheet.querySelectorAll('[tabindex]')
  ].filter((element, index, all) => (
    all.indexOf(element) === index && !element.disabled && element.getAttribute('tabindex') !== '-1'
  ));
}

function handleSheetKeydown(sheet, event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    hideTelemetry();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusables = sheetFocusables(sheet);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !focusables.includes(active))) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

export function setAssetPanelOpen(open) {
  if (typeof document === 'undefined') return;
  const panel = ensureTelemetryPanel();
  if (!panel) return;
  panel.hidden = !open;
  document.body.dataset.assetPanel = open ? 'open' : 'closed';
  document.querySelector('#devicePanelBtn')?.setAttribute('aria-pressed', String(open));
}

export function mountAssetSelector(root, assets, onSelect) {
  const panel = root ?? ensureTelemetryPanel();
  if (!panel) return () => {};
  panel.replaceChildren();
  panel.classList.add('telemetry-panel');
  panel.hidden = true;
  if (panel.id === 'telemetryPanel') setAssetPanelOpen(false);

  const wrapper = el('div', 'asset-selector');
  const head = el('div', 'asset-selector-head');
  const label = el('label', 'asset-selector-label', '选择设备');
  label.setAttribute('for', 'assetSelect');
  const close = el('button', 'panel-close', '关闭面板');
  close.type = 'button';
  close.id = 'assetPanelClose';
  close.setAttribute('aria-label', '关闭设备面板');
  close.setAttribute('aria-controls', 'telemetryPanel');
  close.addEventListener('click', () => setAssetPanelOpen(false));
  head.append(label, close);
  const select = el('select');
  select.id = 'assetSelect';
  select.name = 'assetSelect';
  select.setAttribute('aria-label', '选择要检查的设备');
  const placeholder = el('option', '', '选择设备');
  placeholder.value = '';
  select.append(placeholder);

  for (const asset of assets ?? []) {
    if (asset.visible === false) continue;
    const option = el('option', '', `${asset.id} · ${asset.kind}`);
    option.value = asset.id;
    select.append(option);
  }

  const onChange = () => {
    if (!select.value) {
      onSelect?.(null, null);
      return;
    }
    const asset = (assets ?? []).find((item) => item.id === select.value && item.visible !== false);
    if (asset) onSelect?.(asset.id, asset);
  };
  select.addEventListener('change', onChange);
  wrapper.append(head, select);
  panel.append(wrapper);
  activeSelect = select;
  selectionHandler = onSelect;

  return () => {
    select.removeEventListener('change', onChange);
    select.value = '';
    if (activeSelect === select) activeSelect = null;
    if (selectionHandler === onSelect) selectionHandler = null;
  };
}

export function showTelemetry(asset, scenario, options = {}) {
  if (!asset) {
    hideTelemetry();
    return;
  }
  const panel = ensureTelemetryPanel();
  const sheet = ensureTelemetrySheet();
  if (!panel || !sheet) return;
  const mobile = isMobileViewport();
  const runtimeState = options.getAssetState?.(asset) ?? asset.state;
  if (mobile && sheet.dataset.open !== 'true') {
    telemetryReturnFocus = canRestoreFocus(document.activeElement) ? document.activeElement : null;
  }

  setAssetPanelOpen(true);
  panel.querySelector('.telemetry-details')?.remove();
  panel.append(renderTelemetryDetails(asset, scenario, runtimeState, options));
  panel.dataset.assetId = asset.id;
  if (typeof document !== 'undefined') document.body.dataset.telemetry = 'open';

  const handle = el('span', 'telemetry-handle');
  handle.setAttribute('aria-hidden', 'true');
  const close = el('button', 'telemetry-close', '关闭');
  close.id = 'telemetryClose';
  close.type = 'button';
  close.setAttribute('aria-label', '关闭设备遥测');
  close.addEventListener('click', hideTelemetry);
  sheet.replaceChildren(handle, close, renderTelemetryDetails(asset, scenario, runtimeState, options));
  sheet.hidden = false;
  sheet.classList.add('is-open');
  sheet.dataset.open = 'true';
  sheet.dataset.assetId = asset.id;
  sheet.setAttribute('aria-hidden', 'false');
  sheet.setAttribute('aria-modal', mobile ? 'true' : 'false');

  if (mobile) {
    if (sheetKeyHandler) sheet.removeEventListener('keydown', sheetKeyHandler);
    sheetKeyHandler = (event) => handleSheetKeydown(sheet, event);
    sheet.addEventListener('keydown', sheetKeyHandler);
    setModalInert(panel, true);
    close.focus({ preventScroll: true });
    telemetryFocusMoved = true;
  }

  if (activeSelect) activeSelect.value = asset.id;
  startStatePolling(asset, runtimeState, options.getAssetState ?? null, {
    getAssetPose: options.getAssetPose,
    getLinkQuality: options.getLinkQuality,
    scenarioId: scenario?.id
  });
}

export function hideTelemetry() {
  if (typeof document === 'undefined') return;
  const panel = document.querySelector('#telemetryPanel');
  const sheet = document.querySelector('#telemetrySheet');
  const shouldRestoreFocus = telemetryFocusMoved;
  const returnFocus = telemetryReturnFocus;
  telemetryFocusMoved = false;
  telemetryReturnFocus = null;
  stopStatePolling();

  if (sheet) {
    if (sheetKeyHandler) {
      sheet.removeEventListener('keydown', sheetKeyHandler);
      sheetKeyHandler = null;
    }
    setModalInert(panel, false);
    sheet.hidden = true;
    sheet.classList.remove('is-open');
    sheet.dataset.open = 'false';
    sheet.dataset.assetId = '';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.setAttribute('aria-modal', 'false');
    sheet.replaceChildren();
  }
  if (panel) {
    panel.querySelector('.telemetry-details')?.remove();
    panel.dataset.assetId = '';
    setAssetPanelOpen(false);
  }
  if (activeSelect) activeSelect.value = '';
  document.body.dataset.telemetry = '';

  if (selectionHandler && !notifyingClear) {
    notifyingClear = true;
    try {
      selectionHandler(null, null);
    } finally {
      notifyingClear = false;
    }
  }

  if (shouldRestoreFocus) {
    const selector = document.querySelector('#assetSelect') || activeSelect;
    const target = canRestoreFocus(returnFocus) ? returnFocus : selector;
    target?.focus?.({ preventScroll: true });
  }
}
