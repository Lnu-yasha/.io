import { parseRoute, serializeRoute } from './router.js';
import { iiotScenario } from '../data/iiot.js';
import { uavScenario } from '../data/uav.js';
import { maritimeScenario } from '../data/maritime.js';
import { validateScenario } from '../data/schema.js';
import { renderOverview, renderScenario, setActiveAct, el } from './ui/render.js';
import { mountAssetSelector, showTelemetry, hideTelemetry, setAssetPanelOpen } from './ui/telemetry.js';
import { mountTwinConsole } from './ui/console.js';
import { ObservatoryEngine } from './engine/ObservatoryEngine.js';
import { buildIIoTScene } from './scenes/iiot.js';

const scenarios = [iiotScenario, uavScenario, maritimeScenario];
const lazyAdapters = {
  uav: () => import('./scenes/uav.js').then((module) => module.buildUavScene),
  maritime: () => import('./scenes/maritime.js').then((module) => module.buildMaritimeScene)
};
const adapterPromises = new Map();

function getAdapter(id) {
  if (id === 'iiot') return Promise.resolve(buildIIoTScene);
  if (!adapterPromises.has(id)) {
    const promise = lazyAdapters[id]().catch((error) => {
      adapterPromises.delete(id);
      throw error;
    });
    adapterPromises.set(id, promise);
  }
  return adapterPromises.get(id);
}

scenarios.forEach((scenario) => validateScenario(scenario));
window.__boot?.stage(1, 'loading three.js engine');

const canvas = document.querySelector('#scene');
const appRoot = document.querySelector('#app');
const overviewRoot = document.querySelector('#overviewRoot');
const scenarioRoot = document.querySelector('#scenarioRoot');
const routeStatus = document.querySelector('#routeStatus');
const switcher = document.querySelector('#scenarioSwitcher');
const sourcesBtn = document.querySelector('#sourcesBtn');
const sourcesDialog = document.querySelector('#sourcesDialog');
const sourcesClose = document.querySelector('#sourcesClose');
const controls = document.querySelector('#controls');
const tooltip = document.querySelector('#tooltip');
const engine = new ObservatoryEngine(canvas, {
  onSelect: (asset, assetId) => handleAssetSelection(assetId, asset),
  onHover: renderHover,
  onError: () => {
    if (controls) controls.hidden = true;
  }
});

let currentView = null;
let currentDefinition = null;
let currentScenarioId = null;
let currentActId = 'hero';
let widgetCleanups = [];
let twinConsole = null;
let previewTimer = null;
let previewRequest = 0;
let routeToken = 0;
let bootSettled = false;
let scrollRaf = null;
let suppressScrollSyncUntil = 0;
let sourcesReturnFocus = null;

function initSourcesDialog() {
  if (!sourcesBtn || !sourcesDialog || !sourcesClose) return;
  const rail = document.querySelector('.rail');
  const setBackgroundInert = (inert) => {
    appRoot.inert = inert;
    if (controls) controls.inert = inert;
    if (rail) rail.inert = inert;
    document.querySelector('.topbar')?.toggleAttribute('inert', inert);
    document.querySelector('#telemetryPanel')?.toggleAttribute('inert', inert);
  };
  const open = () => {
    sourcesReturnFocus = document.activeElement;
    sourcesDialog.hidden = false;
    sourcesDialog.setAttribute('aria-hidden', 'false');
    sourcesBtn.setAttribute('aria-expanded', 'true');
    setBackgroundInert(true);
    sourcesClose.focus({ preventScroll: true });
  };
  const close = () => {
    if (sourcesDialog.hidden) return;
    sourcesDialog.hidden = true;
    sourcesDialog.setAttribute('aria-hidden', 'true');
    sourcesBtn.setAttribute('aria-expanded', 'false');
    setBackgroundInert(false);
    if (sourcesReturnFocus?.isConnected) sourcesReturnFocus.focus({ preventScroll: true });
    else sourcesBtn.focus({ preventScroll: true });
    sourcesReturnFocus = null;
  };
  sourcesBtn.addEventListener('click', open);
  sourcesClose.addEventListener('click', close);
  sourcesDialog.addEventListener('click', (event) => {
    if (event.target === sourcesDialog) close();
  });
  sourcesDialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...sourcesDialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((element) => !element.disabled && element.offsetParent !== null);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  });
  sourcesBtn.setAttribute('aria-expanded', 'false');
}

function applyScenarioTheme(definition) {
  document.body.dataset.scenario = definition.id;
  document.body.style.setProperty('--scenario-accent', definition.theme.accent);
  document.body.style.setProperty('--scenario-accent-soft', definition.theme.accentSoft);
  document.body.style.setProperty('--scenario-surface', definition.theme.surfaceTint);
  definition.theme.domainColors.forEach((color, index) => {
    document.body.style.setProperty(`--domain-${index + 1}`, color);
  });
}

function renderScenarioSwitcher(activeId = null) {
  if (!switcher) return;
  let links = [...switcher.querySelectorAll('.scenario-link')];
  if (links.length !== scenarios.length) {
    switcher.replaceChildren();
    links = scenarios.map(() => {
      const link = el('a', 'scenario-link');
      switcher.append(link);
      return link;
    });
  }
  scenarios.forEach((definition, index) => {
    const link = links[index];
    link.href = serializeRoute({ view: 'scenario', scenarioId: definition.id, actId: null });
    link.setAttribute('aria-label', `进入${definition.name}场景`);
    link.textContent = definition.shortName;
    if (definition.id === activeId) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

function announceRoute(text) {
  if (!routeStatus) return;
  routeStatus.textContent = text;
}

function focusRouteHeading() {
  const heading = currentView === 'overview'
    ? overviewRoot?.querySelector('#overview-title')
    : scenarioRoot?.querySelector('#scenario-title');
  heading?.focus?.({ preventScroll: true });
}

function resetPauseState() {
  engine.setPaused(false);
  document.body.classList.remove('is-paused');
}

function cleanupRoute() {
  currentView = null;
  if (previewTimer !== null) {
    clearTimeout(previewTimer);
    previewTimer = null;
  }
  for (const cleanup of widgetCleanups.splice(0)) cleanup();
  hideTelemetry();
  if (twinConsole) {
    twinConsole.cleanup();
    twinConsole = null;
  }
  document.querySelector('#telemetryPanel')?.remove();
  const sheet = document.querySelector('#telemetrySheet');
  if (sheet) {
    sheet.replaceChildren();
    sheet.hidden = true;
    sheet.classList.remove('is-open');
    sheet.dataset.open = 'false';
    sheet.dataset.assetId = '';
    sheet.setAttribute('aria-hidden', 'true');
  }
  if (tooltip) {
    tooltip.hidden = true;
    tooltip.classList.remove('is-visible');
  }
  if (controls) {
    controls.replaceChildren();
    controls.hidden = true;
  }
  currentDefinition = null;
  currentScenarioId = null;
  currentActId = 'hero';
  resetPauseState();
}

async function loadPreview(id) {
  const definition = scenarios.find((scenario) => scenario.id === id);
  if (!definition) return;
  const request = ++previewRequest;
  applyScenarioTheme(definition);
  currentDefinition = definition;
  currentScenarioId = definition.id;
  currentActId = 'hero';
  if (engine.definition?.id === definition.id && engine.preview) {
    engine.setAct('hero');
    return;
  }
  let adapter;
  try {
    adapter = await getAdapter(definition.id);
  } catch (error) {
    return;
  }
  if (request !== previewRequest) return;
  if (engine.definition?.id === definition.id && engine.preview) {
    engine.setAct('hero');
    return;
  }
  window.__boot?.stage(2, 'assembling scene');
  engine.loadScenario(definition, adapter, { preview: true });
  engine.setAct('hero');
}

function schedulePreview(id) {
  if (previewTimer !== null) clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    previewTimer = null;
    void loadPreview(id);
  }, 150);
}

function prefetchScenes() {
  void getAdapter('uav').catch(() => {});
  void getAdapter('maritime').catch(() => {});
}

function settleBoot() {
  if (bootSettled) return;
  bootSettled = true;
  const finish = (message) => {
    requestAnimationFrame(() => {
      window.__boot?.ready(message);
      if (engine.available) {
        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(prefetchScenes, { timeout: 5000 });
        } else {
          window.setTimeout(prefetchScenes, 3500);
        }
      }
    });
  };
  if (!engine.available) {
    finish('webgl unavailable — static view');
    return;
  }
  let frames = 0;
  const wait = () => {
    if (canvas?.classList.contains('ready') || frames >= 30) {
      finish();
      return;
    }
    frames += 1;
    requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

function normalizeActId(definition, actId) {
  return definition.acts.some((act) => act.id === actId) ? actId : 'hero';
}

function handleAssetSelection(id, asset, definition = currentDefinition) {
  const assetId = id || null;
  engine.selectAsset(assetId);
  if (currentView !== 'scenario') {
    hideTelemetry();
    twinConsole?.setSelected(null);
    return;
  }
  const resolved = asset || (assetId
    ? definition?.scene.assets.find((item) => item.id === assetId) || null
    : null);
  const relations = resolved ? engine.getNodeRelations?.(resolved.id) ?? null : null;
  showTelemetry(resolved || null, definition || currentDefinition, {
    getAssetState: (candidate) => engine.getEffectiveAssetState(candidate),
    getAssetPose: (candidate) => engine.getAssetPose(candidate.id),
    getLinkQuality: (candidate) => engine.getNodeQuality?.(candidate.id) ?? null,
    relations,
    onDepthChange: (depth) => {
      engine.setTopologyDepth(depth);
      if (resolved) handleAssetSelection(resolved.id, resolved, definition);
      announceRoute(`拓扑展开层级 L${depth}`);
    },
    onTrace: () => {
      if (!resolved) return;
      engine.traceAssetPath(resolved.id);
      announceRoute(`已追踪 ${resolved.id} 的上游同步链`);
    },
    onFocus: () => {
      if (resolved) engine.focusAsset(resolved.id);
    }
  });
  twinConsole?.setSelected(assetId);
}

function renderHover(asset, point) {
  if (!tooltip) return;
  if (!asset || !point) {
    tooltip.hidden = true;
    tooltip.classList.remove('is-visible');
    return;
  }
  const domain = Number.isFinite(asset.domain) ? `D${asset.domain + 1}` : '—';
  const health = engine.getNodeHealth?.(asset.id);
  const quality = engine.getNodeQuality?.(asset.id);
  tooltip.replaceChildren(
    el('span', 'tip-id', asset.id),
    el('span', 'tip-domain', `${domain} · ${asset.role.toUpperCase()} · ${engine.getEffectiveAssetState(asset)}`),
    el('span', 'tip-row', `钟差 ${asset.telemetry?.clockOffset ?? '—'}`),
    el('span', 'tip-row', `链路 ${quality != null ? `${Math.round(quality)}%` : asset.telemetry?.linkQuality ?? '—'}`),
    el('span', 'tip-row', `健康 ${health ?? '—'}`)
  );
  tooltip.hidden = false;
  tooltip.classList.add('is-visible');
  const left = Math.max(12, Math.min(point.x + 16, window.innerWidth - 242));
  const top = Math.max(12, Math.min(point.y + 16, window.innerHeight - 130));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function svgIcon(tag, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function iconButton(id, label, icon) {
  const button = el('button', 'icon-btn');
  button.id = id;
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  const svg = svgIcon('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(icon);
  button.append(svg);
  return button;
}

function renderControls() {
  if (!controls) return;
  controls.replaceChildren();
  if (currentView !== 'scenario' || !engine.available) {
    controls.hidden = true;
    return;
  }
  controls.hidden = false;

  const deviceIcon = svgIcon('g');
  deviceIcon.append(
    svgIcon('rect', {
      x: 5, y: 6, width: 10, height: 7, rx: 1,
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5'
    }),
    svgIcon('path', {
      d: 'M7 6V4.5h6V6M8.5 13v2.5h3V13',
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    })
  );
  const device = iconButton('devicePanelBtn', '显示或隐藏设备选择器', deviceIcon);
  device.setAttribute('aria-pressed', 'false');
  device.addEventListener('click', () => {
    const panel = document.querySelector('#telemetryPanel');
    const open = !panel || panel.hidden;
    setAssetPanelOpen(open);
    device.setAttribute('aria-pressed', String(open));
  });

  const resetIcon = svgIcon('path', {
    d: 'M4 12a8 8 0 1 1 2.3 5.7M4 5v5h5',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });
  const reset = iconButton('resetViewBtn', '重置场景视角', resetIcon);
  reset.addEventListener('click', () => engine.resetCamera());

  const orbitIcon = svgIcon('g');
  orbitIcon.append(
    svgIcon('ellipse', {
      cx: 12, cy: 12, rx: 8.4, ry: 3.6,
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4',
      transform: 'rotate(-28 12 12)'
    }),
    svgIcon('circle', {
      cx: 12, cy: 12, r: 2.1,
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5'
    }),
    svgIcon('circle', { cx: 18.8, cy: 8.8, r: 1.3, fill: 'currentColor' })
  );
  const orbit = iconButton('orbitBtn', '开启自由浏览：360° 环绕', orbitIcon);
  const orbitActive = engine.getOrbitMode();
  orbit.setAttribute('aria-pressed', String(orbitActive));
  document.body.dataset.orbit = orbitActive ? 'active' : 'idle';
  const syncOrbitButton = (active) => {
    orbit.setAttribute('aria-pressed', String(active));
    orbit.setAttribute('aria-label', active ? '退出自由浏览' : '开启自由浏览：360° 环绕');
    orbit.title = orbit.getAttribute('aria-label');
    document.body.dataset.orbit = active ? 'active' : 'idle';
  };
  orbit.addEventListener('click', () => {
    const active = engine.setOrbitMode(!engine.getOrbitMode());
    syncOrbitButton(active);
    announceRoute(active ? '自由浏览：拖拽环绕，Shift 或中键拖拽平移，滚轮缩放' : '固定机位浏览');
  });

  const pauseIcon = svgIcon('g', { class: 'icon-pause' });
  pauseIcon.append(
    svgIcon('rect', { x: 7, y: 5, width: 3.5, height: 14, rx: 1 }),
    svgIcon('rect', { x: 14, y: 5, width: 3.5, height: 14, rx: 1 })
  );
  const playIcon = svgIcon('path', { class: 'icon-play', d: 'M8 5.5v13l11-6.5z' });
  const pause = iconButton('pauseBtn', '暂停场景动画', pauseIcon);
  pause.querySelector('svg').append(playIcon);
  pause.setAttribute('aria-pressed', 'false');
  pause.addEventListener('click', () => {
    engine.setPaused(!engine.paused);
    document.body.classList.toggle('is-paused', engine.paused);
    pause.setAttribute('aria-pressed', String(engine.paused));
    pause.setAttribute('aria-label', engine.paused ? '继续场景动画' : '暂停场景动画');
    pause.title = engine.paused ? '继续场景动画' : '暂停场景动画';
  });

  controls.append(reset, orbit, device, pause);
}

function scrollToAct(actId) {
  const reduced = engine.reducedMotion;
  suppressScrollSyncUntil = performance.now() + (reduced ? 80 : 850);
  if (actId === 'hero') {
    const previousBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    document.documentElement.style.scrollBehavior = previousBehavior;
    return;
  }
  requestAnimationFrame(() => {
    const target = document.querySelector(`#act-${actId}`);
    if (!target?.isConnected) return;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  });
}

function updateActiveAct(actId, updateHash = true) {
  if (actId === currentActId && document.body.dataset.act === actId) return;
  currentActId = actId;
  setActiveAct(actId);
  engine.setAct(actId);
  if (updateHash && currentScenarioId) {
    history.replaceState(null, '', serializeRoute({
      view: 'scenario',
      scenarioId: currentScenarioId,
      actId: actId === 'hero' ? null : actId
    }));
  }
}

function syncActiveAct() {
  if (currentView !== 'scenario' || performance.now() < suppressScrollSyncUntil) return;
  if (window.scrollY < 24) {
    updateActiveAct('hero');
    return;
  }
  const marker = window.scrollY + window.innerHeight * 0.38;
  const chapters = [...document.querySelectorAll('.scenario-main .chapter')];
  if (!chapters.length) return;
  let actId = chapters[0].dataset.act;
  for (const chapter of chapters) {
    const top = chapter.getBoundingClientRect().top + window.scrollY;
    if (top <= marker) actId = chapter.dataset.act;
    else break;
  }
  updateActiveAct(actId);
}

function onScroll() {
  if (scrollRaf !== null) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = null;
    syncActiveAct();
  });
}

async function navigate() {
  const token = ++routeToken;
  const route = parseRoute(location.hash);
  if (route.view === 'overview') {
    previewRequest += 1;
    cleanupRoute();
    currentView = 'overview';
    document.body.dataset.view = 'overview';
    document.body.dataset.act = '-1';
    engine.resize();
    document.title = 'HDCSP · 数字孪生展示';
    renderScenarioSwitcher();
    document.body.dataset.orbit = 'idle';
    overviewRoot.hidden = false;
    scenarioRoot.hidden = true;
    renderOverview(overviewRoot, scenarios, (id) => {
      location.hash = serializeRoute({ view: 'scenario', scenarioId: id, actId: null });
    }, schedulePreview);
    announceRoute('总览：HDCSP 数字孪生展示');
    void loadPreview(scenarios[0].id).then(
      () => { if (token === routeToken) settleBoot(); },
      () => { if (token === routeToken) settleBoot(); }
    );
    window.scrollTo({ top: 0, behavior: 'auto' });
    focusRouteHeading();
    return;
  }

  const definition = scenarios.find((scenario) => scenario.id === route.scenarioId);
  if (!definition) {
    location.hash = '#/';
    return;
  }
  const actId = normalizeActId(definition, route.actId);

  if (currentView === 'scenario' && currentScenarioId === definition.id) {
    currentDefinition = definition;
    currentActId = actId;
    engine.setAct(actId);
    setActiveAct(actId);
    renderScenarioSwitcher(definition.id);
    const act = definition.acts.find((item) => item.id === actId);
    announceRoute(`${definition.name}：${act?.navLabel ?? '总览'}`);
    scrollToAct(actId);
    return;
  }

  previewRequest += 1;
  window.__boot?.stage(2, 'assembling scene');
  let adapter;
  try {
    adapter = await getAdapter(definition.id);
  } catch (error) {
    if (token === routeToken) {
      announceRoute('场景加载失败，请检查网络后重试');
      window.__boot?.fail('scene load failed — retry');
    }
    return;
  }
  if (token !== routeToken) return;

  cleanupRoute();
  currentView = 'scenario';
  document.body.dataset.view = 'scenario';
  applyScenarioTheme(definition);
  engine.resize();
  currentDefinition = definition;
  currentScenarioId = definition.id;
  currentActId = actId;
  document.title = `${definition.name} · HDCSP 数字孪生`;
  renderScenarioSwitcher(definition.id);
  overviewRoot.hidden = true;
  scenarioRoot.hidden = false;
  engine.loadScenario(definition, adapter);
  renderScenario(scenarioRoot, definition, { ...route, actId }, {
    onActivate: () => {
      suppressScrollSyncUntil = performance.now() + 850;
    },
    onRendered: () => {
      engine.setAct(actId);
      setActiveAct(actId);
      const cleanup = mountAssetSelector(
        document.querySelector('#telemetryPanel'),
        definition.scene.assets,
        (id, asset) => handleAssetSelection(id, asset, definition)
      );
      if (cleanup) widgetCleanups.push(cleanup);
      renderControls();
      twinConsole?.cleanup();
      twinConsole = mountTwinConsole({
        engine,
        definition,
        announce: announceRoute,
        onSelectAsset: (id) => {
          const asset = definition.scene.assets.find((item) => item.id === id) || null;
          handleAssetSelection(id, asset, definition);
        }
      });
      scrollToAct(actId);
      const act = definition.acts.find((item) => item.id === actId);
      announceRoute(`${definition.name}：${act?.navLabel ?? '总览'}`);
      focusRouteHeading();
      settleBoot();
    }
  });
}

const skipLink = document.querySelector('.skip-link');
skipLink?.addEventListener('click', (event) => {
  event.preventDefault();
  appRoot.setAttribute('tabindex', '-1');
  appRoot.focus({ preventScroll: true });
  appRoot.scrollIntoView({ behavior: engine.reducedMotion ? 'auto' : 'smooth', block: 'start' });
});

function runNavigation() {
  void navigate().catch((error) => {
    console.error(error);
    window.__boot?.fail('page load failed — retry');
  });
}

window.addEventListener('hashchange', runNavigation);
window.addEventListener('scroll', onScroll, { passive: true });
initSourcesDialog();
runNavigation();
