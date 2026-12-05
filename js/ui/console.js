import { el } from './render.js';
import { hideTelemetry, formatDynamicClockOffset } from './telemetry.js';

const ROLE_LABELS = { gmc: 'GMC 总主时钟', ch: '簇头 CH', cm: '簇成员 CM' };
const STATE_LABELS = { normal: '正常', degraded: '退化', compensating: '补偿中', malicious: '恶意', isolated: '隔离' };
const STATUS_LABELS = { nominal: '正常', strained: '抖动', congested: '拥塞', interrupted: '中断' };
const MODE_LABELS = { spatial: '空间', topology: '拓扑', fusion: '融合' };
const LAYERS = [
  { key: 'space', code: '01', label: '空间', en: 'SPACE' },
  { key: 'nodes', code: '02', label: '节点', en: 'NODES' },
  { key: 'links', code: '03', label: '链路', en: 'LINKS' },
  { key: 'flow', code: '04', label: '流场', en: 'FLOW' },
  { key: 'status', code: '05', label: '状态', en: 'STATUS' },
  { key: 'fault', code: '06', label: '异常', en: 'FAULT' },
  { key: 'heat', code: '07', label: '热力', en: 'HEAT' }
];
const PRESETS = {
  spatial: { space: true, nodes: false, links: false, flow: false, status: true, fault: true, heat: false },
  topology: { space: false, nodes: true, links: true, flow: true, status: true, fault: true, heat: false },
  fusion: { space: true, nodes: true, links: true, flow: true, status: true, fault: true, heat: false }
};
const SPEEDS = [0.5, 1, 2, 4];
const HISTORY_LIMIT = 60;

// Persisted across scenario remounts within the session.
const session = {
  mode: 'fusion',
  layers: { ...PRESETS.fusion },
  flowSpeed: 1,
  flowPaused: false,
  linkFilter: 'all',
  transportOpen: true
};

function parseOffset(value) {
  const text = String(value ?? '0').replace('−', '-');
  const parsed = Number.parseFloat(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

function severityClass(health) {
  return health >= 80 ? 'is-good' : health >= 60 ? 'is-warn' : 'is-bad';
}

function rosterOf(definition) {
  const assets = definition.scene.assets.filter((asset) => asset.role !== 'noise');
  const gmc = assets.find((asset) => asset.role === 'gmc');
  const heads = assets.filter((asset) => asset.role === 'ch');
  return [gmc, ...heads].filter(Boolean).slice(0, 6);
}

export function mountTwinConsole({ engine, definition, onSelectAsset, announce }) {
  if (!engine?.available) return null;
  const topbarTools = document.querySelector('.topbar-tools');
  const body = document.body;

  body.classList.add('twin-on');

  /* ---------------------------- mode switch ---------------------------- */
  const modeWrap = el('div', 'twin-mode');
  modeWrap.setAttribute('role', 'group');
  modeWrap.setAttribute('aria-label', '观察模式');
  const modeButtons = new Map();
  for (const [mode, label] of Object.entries(MODE_LABELS)) {
    const button = el('button', 'twin-mode-btn');
    button.type = 'button';
    button.dataset.mode = mode;
    button.append(el('span', 'tm-label', label), el('span', 'tm-en', mode.toUpperCase()));
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => applyMode(mode, true));
    modeWrap.append(button);
    modeButtons.set(mode, button);
  }
  if (topbarTools) topbarTools.insertBefore(modeWrap, topbarTools.firstChild);

  /* ---------------------------- layer spine ---------------------------- */
  const spine = el('aside', 'twin-spine');
  spine.setAttribute('aria-label', '图层控制');
  const spineHead = el('p', 'ts-head');
  spineHead.append(el('span', '', 'LAYERS'), el('em', '', '图层'));
  const spineItems = el('div', 'ts-items');
  const layerButtons = new Map();
  for (const layer of LAYERS) {
    const button = el('button', 'ts-item');
    button.type = 'button';
    button.dataset.layer = layer.key;
    button.setAttribute('aria-pressed', 'true');
    button.title = `${layer.label}图层`;
    button.append(
      el('span', 'ts-code', layer.code),
      el('span', 'ts-label', layer.label),
      el('i', 'ts-dot')
    );
    button.addEventListener('click', () => {
      session.layers[layer.key] = !session.layers[layer.key];
      applyLayers(false);
    });
    spineItems.append(button);
    layerButtons.set(layer.key, button);
  }
  spine.append(spineHead, spineItems);
  body.append(spine);

  /* --------------------------- transport dock --------------------------- */
  const dock = el('section', 'twin-transport');
  dock.setAttribute('aria-label', '数据流传输控制');
  const flowToggle = el('button', 'tt-play');
  flowToggle.type = 'button';
  flowToggle.setAttribute('aria-pressed', 'false');
  flowToggle.setAttribute('aria-label', '暂停数据流');
  const playIcon = el('span', 'tt-play-icon');
  playIcon.setAttribute('aria-hidden', 'true');
  flowToggle.append(playIcon);
  flowToggle.addEventListener('click', () => {
    session.flowPaused = !session.flowPaused;
    engine.setFlowPaused(session.flowPaused);
    syncFlowToggle();
    announce?.(session.flowPaused ? '数据流已暂停' : '数据流恢复');
  });

  const speedGroup = el('div', 'tt-speeds');
  speedGroup.setAttribute('role', 'group');
  speedGroup.setAttribute('aria-label', '数据流速度');
  const speedButtons = new Map();
  for (const speed of SPEEDS) {
    const button = el('button', 'tt-speed', speed === 1 ? '1×' : `${speed}×`);
    button.type = 'button';
    button.dataset.speed = String(speed);
    button.setAttribute('aria-pressed', String(session.flowSpeed === speed));
    button.addEventListener('click', () => {
      session.flowSpeed = speed;
      engine.setFlowSpeed(speed);
      syncSpeedButtons();
      announce?.(`数据流速度 ${speed} 倍`);
    });
    speedGroup.append(button);
    speedButtons.set(speed, button);
  }

  const dockModes = el('div', 'tt-modes');
  dockModes.setAttribute('role', 'group');
  dockModes.setAttribute('aria-label', '观察模式');
  const dockModeButtons = new Map();
  for (const [mode, label] of Object.entries(MODE_LABELS)) {
    const button = el('button', 'tt-mode', label);
    button.type = 'button';
    button.dataset.mode = mode;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => applyMode(mode, true));
    dockModes.append(button);
    dockModeButtons.set(mode, button);
  }

  const timeline = el('div', 'tt-timeline');
  const timelineCanvas = document.createElement('canvas');
  timelineCanvas.width = 380;
  timelineCanvas.height = 56;
  timelineCanvas.className = 'tt-canvas';
  timelineCanvas.setAttribute('role', 'img');
  timelineCanvas.setAttribute('aria-label', '最近 60 秒流量与健康历史');
  const timelineMeta = el('div', 'tt-meta');
  const timelineLabel = el('span', 'tt-label', '60 s · 遥测历史');
  const liveButton = el('button', 'tt-live', 'LIVE');
  liveButton.type = 'button';
  liveButton.hidden = true;
  liveButton.addEventListener('click', () => {
    historyIndex = null;
    engine.clearHistoryHighlight();
    liveButton.hidden = true;
    if (latestSummary) {
      readNodes.textContent = `N${latestSummary.nodes.length}·E${latestSummary.edges.length}`;
      readFlow.textContent = `Φ${latestSummary.flowRate.toFixed(1)}`;
      readHealth.textContent = `H${latestSummary.meanHealth.toFixed(1)}`;
    }
    drawTimeline();
  });
  timelineMeta.append(timelineLabel, liveButton);
  timeline.append(timelineCanvas, timelineMeta);

  const readouts = el('div', 'tt-readouts');
  const readNodes = el('span', 'tt-stat');
  const readFlow = el('span', 'tt-stat');
  const readHealth = el('span', 'tt-stat');
  readouts.append(readNodes, readFlow, readHealth);

  const closeDock = el('button', 'tt-close', '×');
  closeDock.type = 'button';
  closeDock.setAttribute('aria-label', '关闭数据流传输控制');
  closeDock.title = '关闭数据流传输控制';
  closeDock.addEventListener('click', () => setTransportOpen(false, true));

  dock.id = 'twinTransport';
  dock.append(flowToggle, speedGroup, dockModes, timeline, readouts, closeDock);
  dock.title = '映射：粒子密度 ∝ 流量 · 速度 ∝ 同步周期 · 方向 = 上下游 · 颜色 = 链路类型与状态';
  body.append(dock);

  const dockToggle = el('button', 'twin-transport-toggle');
  dockToggle.type = 'button';
  dockToggle.setAttribute('aria-controls', 'twinTransport');
  dockToggle.setAttribute('aria-label', '打开数据流传输控制');
  dockToggle.append(el('span', 'ttw-icon'), el('span', '', '数据流传输'));
  dockToggle.addEventListener('click', () => setTransportOpen(true, true));
  body.append(dockToggle);

  /* --------------------------- analysis panel --------------------------- */
  const panel = el('aside', 'twin-analysis');
  panel.id = 'twinAnalysis';
  panel.setAttribute('aria-label', '智能研判台');
  const panelHead = el('button', 'ta-head');
  panelHead.type = 'button';
  panelHead.setAttribute('aria-expanded', 'false');
  panelHead.setAttribute('aria-controls', 'twinAnalysisBody');
  panelHead.append(
    el('span', 'ta-kicker', '研判台'),
    el('span', 'ta-sub', 'RULE ENGINE'),
    el('span', 'ta-sim', 'DEMO'),
    el('span', 'ta-caret', '+')
  );
  const panelBody = el('div', 'ta-body');
  panelBody.id = 'twinAnalysisBody';
  panel.append(panelHead, panelBody);
  body.append(panel);

  let analysisOpen = false;
  panelHead.addEventListener('click', () => {
    const next = !analysisOpen;
    if (next && document.body.dataset.assetPanel === 'open') {
      try { hideTelemetry(); } catch { /* telemetry may be unmounted */ }
    }
    setAnalysisOpen(next);
    announce?.(next ? '研判台已展开' : '研判台已收起');
  });

  function setAnalysisOpen(open) {
    analysisOpen = Boolean(open);
    panel.classList.toggle('is-open', analysisOpen);
    panelHead.setAttribute('aria-expanded', String(analysisOpen));
    body.dataset.twinAnalysis = analysisOpen ? 'open' : 'closed';
    if (analysisOpen) {
      const summary = latestSummary || engine.getTwinSummary();
      if (summary) lastAnomalyKey = summary.anomalies.map((anomaly) => anomaly.id).sort().join(',');
      renderAnalysis();
    }
  }

  /* ------------------------------ node tag ------------------------------ */
  const tag = el('div', 'twin-tag');
  tag.hidden = true;
  tag.setAttribute('aria-hidden', 'true');
  const tagId = el('span', 'ttg-id');
  const tagMeta = el('span', 'ttg-meta');
  const tagBar = el('span', 'ttg-bar');
  const tagFill = el('i', 'ttg-fill');
  tagBar.append(tagFill);
  tag.append(tagId, tagMeta, tagBar);
  body.append(tag);

  /* ------------------------------ state ------------------------------ */
  let selectedId = null;
  let selectedEdge = null;
  let latestSummary = null;
  let latestRelations = null;
  let tagRefreshedAt = 0;
  let samples = [];
  let historyIndex = null;
  let scrubbing = false;
  let lastAnomalyKey = '';
  let lastDigest = null;
  let pollTimer = null;
  let tagRaf = null;
  let disposed = false;
  const roster = rosterOf(definition);

  /* ------------------------------ apply ------------------------------ */
  function syncModeButtons() {
    for (const [mode, button] of modeButtons) {
      button.setAttribute('aria-pressed', String(session.mode === mode));
    }
    for (const [mode, button] of dockModeButtons) {
      button.setAttribute('aria-pressed', String(session.mode === mode));
    }
  }

  function syncLayerButtons() {
    for (const [key, button] of layerButtons) {
      button.setAttribute('aria-pressed', String(Boolean(session.layers[key])));
    }
  }

  function syncSpeedButtons() {
    for (const [speed, button] of speedButtons) {
      button.setAttribute('aria-pressed', String(session.flowSpeed === speed));
    }
  }

  function syncFlowToggle() {
    flowToggle.setAttribute('aria-pressed', String(session.flowPaused));
    flowToggle.setAttribute('aria-label', session.flowPaused ? '恢复数据流' : '暂停数据流');
    flowToggle.classList.toggle('is-paused', session.flowPaused);
    dock.classList.toggle('is-paused', session.flowPaused);
  }

  function setTransportOpen(open, fromUser) {
    session.transportOpen = Boolean(open);
    dock.hidden = !session.transportOpen;
    dockToggle.hidden = session.transportOpen;
    if (session.transportOpen) {
      drawTimeline();
    } else if (historyIndex !== null) {
      historyIndex = null;
      engine.clearHistoryHighlight();
      liveButton.hidden = true;
    }
    if (fromUser) announce?.(session.transportOpen ? '数据流传输控制已展开' : '数据流传输控制已收起');
  }

  function applyMode(mode, fromUser) {
    session.mode = mode;
    session.layers = { ...PRESETS[mode] };
    engine.setTwinMode(mode);
    applyLayers(true);
    syncModeButtons();
    if (fromUser) announce?.(`观察模式：${MODE_LABELS[mode]}`);
  }

  function applyLayers(force) {
    for (const layer of LAYERS) engine.setTwinLayer(layer.key, session.layers[layer.key]);
    syncLayerButtons();
    if (force) engine.setTwinMode(session.mode);
  }

  setTransportOpen(session.transportOpen !== false, false);
  applyMode(session.mode, false);
  engine.setFlowSpeed(session.flowSpeed);
  engine.setFlowPaused(session.flowPaused);
  engine.setLinkKindFilter(session.linkFilter);
  syncFlowToggle();
  syncSpeedButtons();

  /* --------------------------- history sampling --------------------------- */
  function recordSample() {
    const summary = engine.getTwinSummary();
    if (!summary) return;
    latestSummary = summary;
    const nodeIds = [];
    const edgeIds = [];
    for (const anomaly of summary.anomalies) {
      if (anomaly.kind === 'node') nodeIds.push(anomaly.id);
      else edgeIds.push(anomaly.id);
    }
    samples.push({
      time: Date.now(),
      flow: summary.flowRate,
      health: summary.meanHealth,
      nodeIds,
      edgeIds,
      count: summary.anomalies.length
    });
    if (samples.length > HISTORY_LIMIT) {
      samples.shift();
      if (historyIndex !== null) historyIndex = Math.max(0, historyIndex - 1);
    }
    const anomalyKey = summary.anomalies.map((anomaly) => `${anomaly.id}:${anomaly.type}:${anomaly.label}`).sort().join(',');
    if (analysisOpen && anomalyKey !== lastAnomalyKey) {
      lastAnomalyKey = anomalyKey;
      renderAnalysis();
    }
    readNodes.textContent = `N${summary.nodes.length}·E${summary.edges.length}`;
    readFlow.textContent = `Φ${summary.flowRate.toFixed(1)}`;
    readHealth.textContent = `H${summary.meanHealth.toFixed(1)}`;
    if (historyIndex !== null) {
      const sample = samples[historyIndex];
      if (sample) {
        const age = samples.length - 1 - historyIndex;
        readNodes.textContent = `T-${age}s`;
        readFlow.textContent = `Φ${sample.flow.toFixed(1)}`;
        readHealth.textContent = `H${sample.health.toFixed(1)}`;
      }
    }
    if (historyIndex === null) drawTimeline();
    if (analysisOpen) {
      updateHealthSection();
      refreshTrend();
      const injectButton = panelBody.querySelector('.ta-inject');
      if (injectButton) injectButton.disabled = summary.anomalies.some((anomaly) => anomaly.injected);
    }
  }

  pollTimer = window.setInterval(recordSample, 1000);
  recordSample();

  /* ----------------------------- timeline ----------------------------- */
  function timelineContext() {
    const context2d = timelineCanvas.getContext('2d');
    if (!context2d) return null;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = timelineCanvas.clientWidth || 190;
    const height = timelineCanvas.clientHeight || 28;
    if (timelineCanvas.width !== Math.round(width * ratio) || timelineCanvas.height !== Math.round(height * ratio)) {
      timelineCanvas.width = Math.round(width * ratio);
      timelineCanvas.height = Math.round(height * ratio);
    }
    context2d.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { context2d, width, height };
  }

  function drawTimeline() {
    if (disposed) return;
    const ctx = timelineContext();
    if (!ctx) return;
    const { context2d, width, height } = ctx;
    context2d.clearRect(0, 0, width, height);
    context2d.strokeStyle = 'rgba(235,240,230,0.10)';
    context2d.lineWidth = 1;
    for (let row = 1; row < 3; row += 1) {
      const y = (height / 3) * row;
      context2d.beginPath();
      context2d.moveTo(0, y);
      context2d.lineTo(width, y);
      context2d.stroke();
    }
    if (samples.length < 2) return;
    const values = samples.map((sample) => sample.flow);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const mid = (max + min) / 2;
    const span = Math.max(max - mid, mid - min, 0.8) * 2;
    const low = mid - span / 2;
    const mapX = (index) => (index / Math.max(1, samples.length - 1)) * width;
    const mapY = (value) => height - 4 - ((value - low) / span) * (height - 9);
    context2d.beginPath();
    samples.forEach((sample, index) => {
      const x = mapX(index);
      const y = mapY(sample.flow);
      if (index === 0) context2d.moveTo(x, y);
      else context2d.lineTo(x, y);
    });
    context2d.lineTo(width, height);
    context2d.lineTo(0, height);
    context2d.closePath();
    context2d.fillStyle = 'rgba(111, 227, 193, 0.10)';
    context2d.fill();
    context2d.strokeStyle = 'rgba(111,227,193,0.92)';
    context2d.lineWidth = 1.4;
    context2d.beginPath();
    samples.forEach((sample, index) => {
      const x = mapX(index);
      const y = mapY(sample.flow);
      if (index === 0) context2d.moveTo(x, y);
      else context2d.lineTo(x, y);
    });
    context2d.stroke();
    context2d.fillStyle = 'rgba(226,178,92,0.95)';
    samples.forEach((sample, index) => {
      if (sample.count > 0) {
        const x = mapX(index);
        context2d.fillRect(x - 0.5, 2, 1.4, 5);
      }
    });
    const headIndex = historyIndex === null ? samples.length - 1 : Math.min(samples.length - 1, historyIndex);
    const headX = mapX(headIndex);
    context2d.fillStyle = '#ffe9b5';
    context2d.fillRect(headX - 0.5, 1, 1.2, height - 2);
    if (historyIndex !== null) {
      const sample = samples[headIndex];
      context2d.fillStyle = 'rgba(255,233,181,0.9)';
      context2d.fillRect(headX - 2, mapY(sample.flow) - 2, 4, 4);
    }
  }

  function scrubFromEvent(event) {
    if (samples.length === 0) return;
    const rect = timelineCanvas.getBoundingClientRect();
    const ratio = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    historyIndex = Math.round(ratio * (samples.length - 1));
    const sample = samples[historyIndex];
    if (!sample) return;
    const age = samples.length - 1 - historyIndex;
    readNodes.textContent = `T-${age}s`;
    readFlow.textContent = `Φ${sample.flow.toFixed(1)}`;
    readHealth.textContent = `H${sample.health.toFixed(1)}`;
    engine.setHistoryHighlight({ nodeIds: sample.nodeIds, edgeIds: sample.edgeIds });
    liveButton.hidden = false;
    drawTimeline();
  }

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  timelineCanvas.addEventListener('pointerdown', (event) => {
    scrubbing = true;
    timelineCanvas.setPointerCapture?.(event.pointerId);
    scrubFromEvent(event);
  });
  timelineCanvas.addEventListener('pointermove', (event) => {
    if (scrubbing) scrubFromEvent(event);
  });
  const endScrub = () => { scrubbing = false; };
  timelineCanvas.addEventListener('pointerup', endScrub);
  timelineCanvas.addEventListener('pointercancel', endScrub);

  /* ----------------------------- trend data ----------------------------- */
  function simTime() {
    const time = engine.getFrameState?.().time;
    return Number.isFinite(time) ? time : 0;
  }

  function meanOffsetAt(absoluteTime) {
    if (roster.length === 0) return 0;
    let total = 0;
    for (const asset of roster) total += parseOffset(formatDynamicClockOffset(asset, absoluteTime));
    return total / roster.length;
  }

  function drawTrend(canvas, now = 0) {
    const context2d = canvas.getContext('2d');
    if (!context2d) return null;
    const width = 280;
    const height = 64;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context2d.setTransform(ratio, 0, 0, ratio, 0, 0);
    context2d.clearRect(0, 0, width, height);
    const past = [];
    for (let second = 60; second >= 0; second -= 1) past.push(meanOffsetAt(now - second));
    const future = [];
    for (let second = 5; second <= 30; second += 5) future.push(meanOffsetAt(now + second));
    const values = [...past, ...future];
    const max = Math.max(...values);
    const min = Math.min(...values);
    const span = Math.max(0.01, max - min);
    const x = (index) => (index / (values.length - 1)) * (width - 8) + 4;
    const y = (value) => height - 8 - ((value - min) / span) * (height - 18);
    context2d.strokeStyle = 'rgba(235,240,230,0.12)';
    context2d.lineWidth = 1;
    for (let row = 1; row <= 2; row += 1) {
      context2d.beginPath();
      context2d.moveTo(0, (height / 3) * row);
      context2d.lineTo(width, (height / 3) * row);
      context2d.stroke();
    }
    context2d.strokeStyle = 'rgba(111,227,193,0.92)';
    context2d.lineWidth = 1.3;
    context2d.beginPath();
    past.forEach((value, index) => {
      if (index === 0) context2d.moveTo(x(index), y(value));
      else context2d.lineTo(x(index), y(value));
    });
    context2d.stroke();
    context2d.setLineDash([3, 3]);
    context2d.strokeStyle = 'rgba(226,178,92,0.85)';
    context2d.beginPath();
    context2d.moveTo(x(past.length - 1), y(past[past.length - 1]));
    future.forEach((value, index) => context2d.lineTo(x(past.length + index), y(value)));
    context2d.stroke();
    context2d.setLineDash([]);
    context2d.fillStyle = '#ffe9b5';
    const nowX = x(past.length - 1);
    context2d.fillRect(nowX - 0.5, 2, 1.2, height - 4);
    return {
      now: past[past.length - 1],
      projected: future[future.length - 1],
      min,
      max
    };
  }

  function trendSummary(trend) {
    return `当前均值 ${trend.now.toFixed(2)} µs · 外推 +30s ${trend.projected.toFixed(2)} µs · 区间 [${trend.min.toFixed(2)}, ${trend.max.toFixed(2)}] µs`;
  }

  let trendState = null;
  let healthState = null;

  function refreshTrend() {
    if (!analysisOpen || !trendState?.canvas?.isConnected) return;
    const trend = drawTrend(trendState.canvas, simTime());
    if (trend && trendState.note) trendState.note.textContent = trendSummary(trend);
  }

  /* --------------------------- analysis render --------------------------- */
  function renderAnalysis() {
    if (!analysisOpen || disposed) return;
    const summary = latestSummary || engine.getTwinSummary();
    if (!summary) {
      panelBody.replaceChildren(el('p', 'ta-empty', '场景数据加载中…'));
      return;
    }
    latestSummary = summary;
    const previousScroll = panelBody.scrollTop;
    panelBody.replaceChildren();

    /* health */
    const healthSection = el('section', 'ta-sec');
    const healthHead = el('header', 'ta-sec-head');
    const healthScore = el('b', 'ta-score', summary.meanHealth.toFixed(1));
    healthHead.append(
      el('span', 'ta-code', '01'),
      el('h3', '', 'SYSTEM HEALTH'),
      healthScore
    );
    const ticks = el('div', 'ta-ticks');
    ticks.setAttribute('role', 'img');
    ticks.setAttribute('aria-label', `节点健康刻度，均值 ${summary.meanHealth.toFixed(1)}`);
    const healthTicks = [];
    for (const node of summary.nodes) {
      const tick = el('i', `ta-tick ${severityClass(node.health)}`);
      tick.style.setProperty('--tick-level', `${4 + (node.health / 100) * 14}px`);
      tick.title = `${node.id} · ${ROLE_LABELS[node.role] || node.role} · 健康 ${node.health}`;
      ticks.append(tick);
      healthTicks.push({ element: tick, id: node.id, role: node.role });
    }
    const healthFine = el('p', 'ta-fine');
    healthFine.textContent = `${summary.nodes.length} nodes · ${summary.edges.length} links · Φ ${summary.flowRate.toFixed(1)} pkt/s · ${summary.flowPaused ? 'FLOW PAUSED' : `${summary.flowSpeed}× FLOW`}`;
    healthSection.append(healthHead, ticks, healthFine);
    healthState = { score: healthScore, ticks: healthTicks, fine: healthFine };

    /* anomalies */
    const anomalySection = el('section', 'ta-sec');
    const anomalyHead = el('header', 'ta-sec-head');
    anomalyHead.append(
      el('span', 'ta-code', '02'),
      el('h3', '', 'ANOMALY QUEUE'),
      el('b', `ta-score ${summary.anomalies.length ? 'is-alert' : ''}`, String(summary.anomalies.length).padStart(2, '0'))
    );
    anomalySection.append(anomalyHead);
    if (summary.anomalies.length === 0) {
      anomalySection.append(el('p', 'ta-fine', '当前无异常链路或节点，拓扑保持标定状态。'));
    } else {
      const severity = { isolated: 6, malicious: 6, degraded: 5, compensating: 4, interrupted: 3, congested: 2, strained: 1 };
      const sorted = [...summary.anomalies].sort((a, b) => (
        (severity[b.type] || 0) - (severity[a.type] || 0) || a.id.localeCompare(b.id)
      ));
      const list = el('ul', 'ta-anoms');
      for (const anomaly of sorted.slice(0, 6)) {
        const item = el('li');
        const button = el('button', 'ta-anom');
        button.type = 'button';
        button.dataset.kind = anomaly.kind;
        const meta = anomaly.kind === 'edge'
          ? `${anomaly.sourceId} → ${anomaly.targetId}${anomaly.injectedPhase === 'recovering' ? ' · 补偿中' : ''}`
          : `${ROLE_LABELS[summary.nodes.find((node) => node.id === anomaly.id)?.role] || ''}${anomaly.compensation?.phase === 'compensating' ? ` · ${Math.round(anomaly.compensation.progress * 100)}%` : ''}`;
        button.append(
          el('span', 'ta-anom-type', anomaly.label),
          el('span', 'ta-anom-id', `${anomaly.id}`),
          el('span', 'ta-anom-meta', meta),
          el('span', 'ta-anom-go', '⌖')
        );
        button.addEventListener('click', () => locateAnomaly(anomaly));
        item.append(button);
        list.append(item);
      }
      anomalySection.append(list);
      if (summary.anomalies.length > 6) {
        anomalySection.append(el('p', 'ta-fine', `另有 ${summary.anomalies.length - 6} 条异常未列出`));
      }
    }

    /* critical chain */
    const criticalSection = el('section', 'ta-sec');
    const criticalHead = el('header', 'ta-sec-head');
    criticalHead.append(el('span', 'ta-code', '03'), el('h3', '', 'CRITICAL CHAIN'));
    criticalSection.append(criticalHead);
    const reference = summary.edges.filter((edge) => edge.kind === 'reference');
    const worst = reference.reduce((candidate, edge) => (
      !candidate || edge.quality < candidate.quality ? edge : candidate
    ), null);
    const worstNode = worst ? summary.nodes.find((node) => node.id === worst.targetId) : null;
    const chainText = el('p', 'ta-chain');
    if (worst) {
      chainText.textContent = `${summary.gmcId} ▸ D${worst.domain + 1} ${worst.targetId} · Q ${worst.quality}% · T ${worst.cadence}s${worstNode ? ` · 健康 ${worstNode.health}` : ''}`;
    } else {
      chainText.textContent = '—';
    }
    const chainHint = el('p', 'ta-fine', 'GMC → CH → CM 为唯一时间基准链，所有同步流沿此链下行。');
    const chainActions = el('div', 'ta-actions ta-chain-actions');
    for (const [kind, label] of [['all', '全部链路'], ['reference', '基准链'], ['member', '成员链']]) {
      const filterButton = el('button', 'ta-action', label);
      filterButton.type = 'button';
      filterButton.setAttribute('aria-pressed', String(session.linkFilter === kind));
      filterButton.addEventListener('click', () => {
        session.linkFilter = kind;
        engine.setLinkKindFilter(kind);
        renderAnalysis();
        announce?.(`链路筛选：${label}`);
      });
      chainActions.append(filterButton);
    }
    if (worst) {
      const locateWorst = el('button', 'ta-action ta-action-accent', '定位最弱基准链');
      locateWorst.type = 'button';
      locateWorst.addEventListener('click', () => {
        engine.selectEdge(worst.id);
        const info = engine.getSelectedEdge();
        if (info) setSelectedEdge(info);
        announce?.(`已定位最弱基准链 ${worst.id}`);
      });
      chainActions.append(locateWorst);
    }
    criticalSection.append(chainText, chainHint, chainActions);

    /* trend */
    const trendSection = el('section', 'ta-sec');
    const trendHead = el('header', 'ta-sec-head');
    trendHead.append(el('span', 'ta-code', '04'), el('h3', '', 'SYNC ERROR · 60 s + 30 s'));
    const trendCanvas = document.createElement('canvas');
    trendCanvas.className = 'ta-trend';
    trendCanvas.setAttribute('role', 'img');
    trendCanvas.setAttribute('aria-label', '平均钟差过去 60 秒与未来 30 秒模型外推');
    const trend = drawTrend(trendCanvas, simTime());
    const trendNote = el('p', 'ta-fine ta-trend-note');
    if (trend) {
      trendNote.textContent = trendSummary(trend);
    }
    trendSection.append(trendHead, trendCanvas, trendNote);
    trendState = { canvas: trendCanvas, note: trendNote };

    /* edge selection */
    if (selectedEdge) {
      const edgeSection = el('section', 'ta-sec ta-edge');
      const edgeHead = el('header', 'ta-sec-head');
      edgeHead.append(el('span', 'ta-code', '05'), el('h3', '', 'LINK DOSSIER'));
      const rows = el('dl', 'ta-facts');
      const addFact = (label, value) => {
        const row = el('div');
        row.append(el('dt', '', label), el('dd', '', String(value)));
        rows.append(row);
      };
      addFact('链路', `${selectedEdge.id} · ${selectedEdge.kind === 'reference' ? '基准' : '成员'}`);
      addFact('方向', `${selectedEdge.sourceId} → ${selectedEdge.targetId}`);
      addFact('状态', STATUS_LABELS[selectedEdge.status] || selectedEdge.status);
      addFact('质量', `${selectedEdge.quality}%`);
      addFact('周期', `${selectedEdge.cadence} s`);
      const actions = el('div', 'ta-actions');
      const traceButton = el('button', 'ta-action', '追踪来源链');
      traceButton.type = 'button';
      traceButton.addEventListener('click', () => {
        engine.traceAssetPath(selectedEdge.targetId);
        announce?.('已追踪上游同步链');
      });
      const sourceButton = el('button', 'ta-action', '定位源节点');
      sourceButton.type = 'button';
      sourceButton.addEventListener('click', () => {
        onSelectAsset?.(selectedEdge.sourceId);
        engine.focusAsset(selectedEdge.sourceId);
      });
      const clearButton = el('button', 'ta-action', '清除选择');
      clearButton.type = 'button';
      clearButton.addEventListener('click', () => {
        engine.selectAsset(null);
        setSelectedEdge(null);
      });
      actions.append(traceButton, sourceButton, clearButton);
      edgeSection.append(edgeHead, rows, actions);
      panelBody.append(edgeSection);
    }

    /* node selection */
    if (selectedId && !selectedEdge) {
      const relations = engine.getNodeRelations(selectedId);
      latestRelations = relations;
      if (relations) {
        const nodeSection = el('section', 'ta-sec ta-node');
        const nodeHead = el('header', 'ta-sec-head');
        nodeHead.append(
          el('span', 'ta-code', '05'),
          el('h3', '', 'NODE DOSSIER'),
          el('b', `ta-score ${severityClass(relations.health)}`, String(relations.health))
        );
        const facts = el('dl', 'ta-facts');
        const addFact = (label, value) => {
          const row = el('div');
          row.append(el('dt', '', label), el('dd', '', String(value)));
          facts.append(row);
        };
        addFact('节点', `${relations.id} · D${relations.domain + 1}`);
        addFact('角色', ROLE_LABELS[relations.role] || relations.role);
        addFact('状态', STATE_LABELS[relations.state] || relations.state);
        addFact('上游 / 下游', `${relations.upstream.length} / ${relations.downstream.length}`);
        addFact('下游影响', `${relations.impactCount} 个节点`);
        addFact('链路质量', `${Math.round(relations.linkQuality)}%`);
        if (relations.compensation) {
          addFact('补偿进度', `${Math.round(relations.compensation.progress * 100)}% · 剩余 ${Math.ceil(relations.compensation.remaining)}s`);
        }
        const verdict = el('p', 'ta-verdict');
        verdict.textContent = nodeVerdict(relations);
        const actions = el('div', 'ta-actions');
        const locate = el('button', 'ta-action', '定位视角');
        locate.type = 'button';
        locate.addEventListener('click', () => engine.focusAsset(relations.id));
        const trace = el('button', 'ta-action', '追踪上游链');
        trace.type = 'button';
        trace.addEventListener('click', () => {
          engine.traceAssetPath(relations.id);
          announce?.('已追踪上游同步链');
        });
        const expand = el('button', 'ta-action', `展开邻近 · L${relations.depth}`);
        expand.type = 'button';
        expand.addEventListener('click', () => {
          const next = relations.depth >= 3 ? 1 : relations.depth + 1;
          engine.setTopologyDepth(next);
          renderAnalysis();
          announce?.(`拓扑展开层级 L${next}`);
        });
        actions.append(locate, trace, expand);
        nodeSection.append(nodeHead, facts, verdict, actions);
        panelBody.append(nodeSection);
      }
    }

    /* rule console */
    const consoleSection = el('section', 'ta-sec ta-console');
    const consoleHead = el('header', 'ta-sec-head');
    consoleHead.append(el('span', 'ta-code', '06'), el('h3', '', 'DIAGNOSTIC PROMPTS'));
    const chips = el('div', 'ta-chips');
    const digest = el('p', 'ta-digest', lastDigest || '选择一条研判请求，或点击异常队列进行定位。');
    digest.setAttribute('aria-live', 'polite');
    const prompts = [
      { id: 'overview', label: '系统概览' },
      { id: 'anomaly', label: '异常传播' },
      { id: 'chain', label: '关键路径' },
      { id: 'trend', label: '趋势预测' }
    ];
    for (const prompt of prompts) {
      const chip = el('button', 'ta-chip', prompt.label);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        lastDigest = promptDigest(prompt.id, summary);
        digest.textContent = lastDigest;
        for (const other of chips.children) other.setAttribute('aria-pressed', String(other === chip));
      });
      chip.setAttribute('aria-pressed', 'false');
      chips.append(chip);
    }
    const inject = el('button', 'ta-inject', '注入链路扰动 · 演示');
    inject.type = 'button';
    inject.disabled = summary.anomalies.some((anomaly) => anomaly.injected);
    inject.addEventListener('click', () => {
      const result = engine.injectDisturbance(null, 25);
      if (result) {
        lastDigest = `已对链路 ${result.edgeId}（${result.sourceId} → ${result.targetId}）注入 25 s 扰动：先拥塞降速，随后自动补偿并恢复。`;
        recordSample();
        renderAnalysis();
        const freshDigest = panelBody.querySelector('.ta-digest');
        if (freshDigest) freshDigest.textContent = lastDigest;
        announce?.('已注入演示扰动');
      }
    });
    consoleSection.append(consoleHead, chips, digest, inject);

    const keySection = el('section', 'ta-sec');
    const keyHead = el('header', 'ta-sec-head');
    keyHead.append(el('span', 'ta-code', '00'), el('h3', '', 'FLOW KEY'));
    const key = el('div', 'ta-key');
    const keyItem = (swatchClass, text) => {
      const item = el('span');
      item.append(el('i', `ta-sw ${swatchClass}`), document.createTextNode(text));
      return item;
    };
    key.append(
      keyItem('is-sync', '同步流 下行 →'),
      keyItem('is-telemetry', '遥测流 上行 ←'),
      keyItem('is-link', '基准 / 成员链路')
    );
    keySection.append(keyHead, key, el('p', 'ta-fine', '密度 ∝ 流量 · 速度 ∝ 同步周期 · 颜色 = 类型与状态'));

    const footer = el('footer', 'ta-foot');
    footer.textContent = '数据源：本地遥测模型 · 推理：内置规则引擎 · 非真实 AI 服务';
    panelBody.append(healthSection, anomalySection, criticalSection, trendSection, consoleSection, keySection, footer);

    panelBody.querySelectorAll('.ta-sec').forEach((section, index) => {
      const code = section.querySelector('.ta-code');
      if (code) code.textContent = String(index + 1).padStart(2, '0');
    });
    if (previousScroll > 0) panelBody.scrollTop = previousScroll;
  }

  function nodeVerdict(relations) {
    if (relations.state === 'compensating') {
      const remaining = Math.max(1, Math.ceil(relations.compensation?.remaining ?? 0));
      return `节点正在执行自动补偿调度，链路质量回升中，预计 ${remaining} 秒后恢复标定。`;
    }
    if (relations.state === 'isolated') {
      return `节点已隔离，${relations.impactCount} 个下游节点失去基准同步；建议优先恢复此节点。`;
    }
    if (relations.state === 'malicious') {
      return `检测到恶意行为标记，下游 ${relations.impactCount} 个节点已受影响；建议立即阻断。`;
    }
    if (relations.state === 'degraded') {
      return `节点处于退化状态，链路质量 ${Math.round(relations.linkQuality)}%；建议检查上游链路并复核漂移统计。`;
    }
    if (relations.role === 'gmc') {
      return '总主时钟为全网唯一基准源，其稳定性直接决定全部同步域精度。';
    }
    if (relations.role === 'ch') {
      return `簇头承担 D${relations.domain + 1} 的基准分发，下游 ${relations.downstream.length} 个成员跟随其节奏。`;
    }
    if (relations.impactCount > 0) {
      return `节点位于 ${relations.id} 的下游链路上，异常会继续向 ${relations.impactCount} 个节点传播。`;
    }
    return '节点运行平稳，钟差处于域内残差范围内，未发现需要干预的异常。';
  }

  function promptDigest(id, summary) {
    if (id === 'overview') {
      return `系统当前平均健康 ${summary.meanHealth.toFixed(1)}，${summary.nodes.length} 个节点 / ${summary.edges.length} 条链路，总流量 Φ ${summary.flowRate.toFixed(1)} pkt/s。最弱基准链为 ${summary.edges.filter((edge) => edge.kind === 'reference').reduce((worst, edge) => (!worst || edge.quality < worst.quality ? edge : worst), null)?.id ?? '—'}（规则推理 · 演示）。`;
    }
    if (id === 'anomaly') {
      if (summary.anomalies.length === 0) return '异常队列为空：当前无链路拥塞、中断或节点退化。';
      const first = summary.anomalies[0];
      const impact = first.kind === 'node'
        ? engine.getNodeRelations(first.id)?.impactCount ?? 0
        : engine.getNodeRelations(first.targetId)?.impactCount ?? 0;
      return `共 ${summary.anomalies.length} 条异常；首要异常「${first.label}」位于 ${first.id}，预计影响下游 ${impact} 个节点。建议先定位该对象，再核对上游链路状态。`;
    }
    if (id === 'chain') {
      const reference = summary.edges.filter((edge) => edge.kind === 'reference');
      const sorted = [...reference].sort((a, b) => a.quality - b.quality);
      return `关键路径为 GMC → 5 个簇头。质量最低的三条基准链：${sorted.slice(0, 3).map((edge) => `${edge.id} ${edge.targetId} Q${edge.quality}%`).join('；')}。基准链拥塞会同时抬升整域钟差。`;
    }
    const trendBase = simTime();
    const trendNow = meanOffsetAt(trendBase);
    const trendFuture = meanOffsetAt(trendBase + 30);
    const delta = trendFuture - trendNow;
    return `平均钟差当前 ${trendNow.toFixed(2)} µs，模型外推 30 s 后为 ${trendFuture.toFixed(2)} µs（${delta >= 0 ? '+' : ''}${delta.toFixed(2)} µs）。该外推基于本地漂移模型，仅用于演示。`;
  }

  function updateHealthSection() {
    if (!analysisOpen || !healthState || !latestSummary) return;
    const summary = latestSummary;
    const mean = summary.meanHealth;
    healthState.score.textContent = mean.toFixed(1);
    healthState.score.className = `ta-score ${severityClass(mean)}`;
    for (const tick of healthState.ticks) {
      const node = summary.nodes.find((item) => item.id === tick.id);
      if (!node) continue;
      tick.element.style.setProperty('--tick-level', `${4 + (node.health / 100) * 14}px`);
      tick.element.className = `ta-tick ${severityClass(node.health)}`;
      tick.element.title = `${node.id} · ${ROLE_LABELS[tick.role] || tick.role} · 健康 ${node.health}`;
    }
    healthState.fine.textContent = `${summary.nodes.length} nodes · ${summary.edges.length} links · Φ ${summary.flowRate.toFixed(1)} pkt/s · ${summary.flowPaused ? 'FLOW PAUSED' : `${summary.flowSpeed}× FLOW`}`;
  }

  function locateAnomaly(anomaly) {
    if (anomaly.kind === 'edge') {
      engine.selectEdge(anomaly.id);
      const info = engine.getSelectedEdge();
      if (info) setSelectedEdge(info);
      announce?.(`已定位异常链路 ${anomaly.id}`);
      return;
    }
    onSelectAsset?.(anomaly.id);
    engine.focusAsset(anomaly.id);
    announce?.(`已定位异常节点 ${anomaly.id}`);
  }

  /* ----------------------------- selection ----------------------------- */
  function setSelected(assetId) {
    if (disposed) return;
    const next = assetId || null;
    if (next === selectedId) {
      if (analysisOpen && next) renderAnalysis();
      return;
    }
    selectedId = next;
    latestRelations = null;
    tagRefreshedAt = 0;
    if (selectedId) selectedEdge = null;
    if (!selectedId) {
      tag.hidden = true;
      stopTagLoop();
    } else {
      tag.hidden = false;
      startTagLoop();
    }
    if (analysisOpen) renderAnalysis();
  }

  function setSelectedEdge(edge) {
    if (disposed) return;
    selectedEdge = edge || null;
    selectedId = null;
    latestRelations = null;
    tagRefreshedAt = 0;
    tag.hidden = true;
    stopTagLoop();
    if (selectedEdge && !analysisOpen) {
      setAnalysisOpen(true);
    }
    if (selectedEdge && document.body.dataset.telemetry === 'open') {
      try { hideTelemetry(); } catch { /* telemetry may be unmounted */ }
    }
    renderAnalysis();
  }

  function startTagLoop() {
    if (tagRaf !== null) return;
    const tick = () => {
      tagRaf = null;
      if (disposed || !selectedId) return;
      const point = engine.projectNode(selectedId);
      const now = performance.now();
      let relations = latestRelations;
      if (!relations || relations.id !== selectedId || now - tagRefreshedAt > 500) {
        relations = engine.getNodeRelations(selectedId);
        latestRelations = relations;
        tagRefreshedAt = now;
      }
      if (!point || !point.visible) {
        tag.hidden = true;
      } else {
        tag.hidden = false;
        const node = definition.scene.assets.find((asset) => asset.id === selectedId);
        const tagX = Math.max(96, Math.min(window.innerWidth - 96, point.x));
        const tagY = Math.max(72, Math.min(window.innerHeight - 40, point.y - 14));
        tag.style.transform = `translate(${Math.round(tagX)}px, ${Math.round(tagY)}px) translate(-50%, -100%)`;
        const stateLabel = relations && relations.state !== 'normal'
          ? ` · ${STATE_LABELS[relations.state] || relations.state}`
          : '';
        tagId.textContent = selectedId;
        tagMeta.textContent = `${ROLE_LABELS[node?.role] || node?.role || ''} · D${(node?.domain ?? 0) + 1}${stateLabel}`;
        const health = relations?.health ?? 100;
        tag.dataset.health = severityClass(health);
        tagFill.style.width = `${health}%`;
        tag.setAttribute('aria-label', `${selectedId} 空间节点标签`);
      }
      tagRaf = requestAnimationFrame(tick);
    };
    tagRaf = requestAnimationFrame(tick);
  }

  function stopTagLoop() {
    if (tagRaf !== null) cancelAnimationFrame(tagRaf);
    tagRaf = null;
  }

  engine.onEdgeSelect = (edge) => {
    if (disposed) return;
    if (!edge) {
      setSelectedEdge(null);
      return;
    }
    setSelectedEdge(edge);
    announce?.(`已选中链路 ${edge.id}`);
  };

  /* ------------------------------ cleanup ------------------------------ */
  function cleanup() {
    if (disposed) return;
    disposed = true;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    stopTagLoop();
    if (engine.onEdgeSelect) engine.onEdgeSelect = null;
    try { engine.clearHistoryHighlight(); } catch { /* engine may be disposed */ }
    modeWrap.remove();
    spine.remove();
    dock.remove();
    dockToggle.remove();
    panel.remove();
    tag.remove();
    body.classList.remove('twin-on');
    delete body.dataset.twinAnalysis;
  }

  return {
    cleanup,
    setSelected,
    openAnalysis: () => {
      if (!analysisOpen) panelHead.click();
    }
  };
}
