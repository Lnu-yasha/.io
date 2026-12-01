import { serializeRoute } from '../router.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text != null) node.textContent = text;
  return node;
}

function renderFormulaSegment(segment) {
  const text = segment.text ?? '';
  const subText = segment.sub === true ? text : segment.sub;
  const supText = segment.sup === true ? text : segment.sup;
  let node = null;

  if (supText != null) node = el('sup', '', supText);
  if (subText != null) {
    const sub = el('sub', '', subText);
    if (node) sub.append(node);
    node = sub;
  }
  if (!node) return segment.italic ? el('i', '', text) : el('span', '', text);

  if (text !== '' && text !== subText && text !== supText) {
    const wrapper = el(segment.italic ? 'i' : 'span');
    wrapper.append(document.createTextNode(text), node);
    return wrapper;
  }
  if (segment.italic) {
    const wrapper = el('i');
    wrapper.append(node);
    return wrapper;
  }
  return node;
}

function renderFormula(formula) {
  const plate = el('div', 'formula');
  plate.append(el('p', 'formula-tag', formula.tag));
  for (const line of formula.lines) {
    const body = el('div', 'formula-body');
    for (const segment of line) body.append(renderFormulaSegment(segment));
    plate.append(body);
  }
  plate.append(el('p', 'formula-note', formula.note));
  return plate;
}

function renderStats(stats, wide) {
  const row = el('div', wide ? 'metrics' : 'stat-row');
  for (const stat of stats) {
    const item = el('div', wide ? 'metric' : 'stat');
    item.append(el('b', '', stat.value), el('span', '', stat.label));
    row.append(item);
  }
  return row;
}

function formatChartNumber(value) {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(6)));
}

function niceChartMaximum(values) {
  const raw = Math.max(0, ...values);
  if (raw === 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function renderChart(chart, wide) {
  if (chart.type !== 'bars') return null;

  const figure = el('figure', wide ? 'chart chart-tall' : 'chart');
  const svg = svgEl('svg', {
    viewBox: '0 0 320 176',
    role: 'img',
    'aria-label': chart.ariaLabel
  });
  const left = 36;
  const right = 304;
  const top = 20;
  const bottom = 130;
  const plotHeight = bottom - top;
  const plotWidth = right - left;
  const groups = chart.groups ?? [];
  const maximum = niceChartMaximum(groups.flatMap((group) => [group.baseline, group.value]));
  const decimals = maximum < 1 ? 2 : maximum <= 2 ? 1 : 0;
  const grid = svgEl('g', { class: 'chart-grid' });
  const axis = svgEl('g', { class: 'chart-axis' });

  for (let index = 0; index < 4; index += 1) {
    const fraction = index / 3;
    const y = bottom - fraction * plotHeight;
    grid.append(svgEl('line', { x1: left, x2: right, y1: y, y2: y }));
    axis.append(svgEl('text', {
      x: left - 6,
      y: y + 3,
      'text-anchor': 'end'
    }, (maximum * fraction).toFixed(decimals)));
  }
  svg.append(grid, axis);

  const slotWidth = groups.length ? plotWidth / groups.length : plotWidth;
  const barWidth = Math.min(24, slotWidth * 0.24);
  const barGap = Math.min(8, slotWidth * 0.08);
  groups.forEach((group, index) => {
    const pair = svgEl('g', { class: 'bar-pair' });
    const pairWidth = barWidth * 2 + barGap;
    const startX = left + index * slotWidth + (slotWidth - pairWidth) / 2;
    const baselineX = startX;
    const valueX = startX + barWidth + barGap;
    const baseline = Number.isFinite(group.baseline) ? Math.max(0, group.baseline) : 0;
    const value = Number.isFinite(group.value) ? Math.max(0, group.value) : 0;
    const baselineHeight = Math.min(plotHeight, baseline / maximum * plotHeight);
    const valueHeight = Math.min(plotHeight, value / maximum * plotHeight);

    pair.append(
      svgEl('rect', {
        class: 'bar-track', x: baselineX, y: top, width: barWidth, height: plotHeight
      }),
      svgEl('rect', {
        class: 'bar-baseline', x: baselineX, y: bottom - baselineHeight,
        width: barWidth, height: baselineHeight
      }),
      svgEl('rect', {
        class: 'bar-brass', x: valueX, y: bottom - valueHeight,
        width: barWidth, height: valueHeight
      })
    );
    if (baseline < maximum) {
      pair.append(svgEl('text', {
        class: 'bar-value baseline-value', x: baselineX - 4,
        y: Math.max(12, bottom - baselineHeight - 4), 'text-anchor': 'end'
      }, formatChartNumber(group.baseline)));
    }
    pair.append(
      svgEl('text', {
        class: 'bar-value', x: valueX + barWidth + 4,
        y: Math.max(12, bottom - valueHeight - 4)
      }, formatChartNumber(group.value)),
      svgEl('text', {
        class: 'bar-label', x: startX + pairWidth / 2, y: 150, 'text-anchor': 'middle'
      }, group.label)
    );
    svg.append(pair);
  });

  const legend = svgEl('g', { class: 'chart-legend' });
  legend.append(
    svgEl('rect', { class: 'bar-baseline', x: 58, y: 162, width: 10, height: 6 }),
    svgEl('text', { x: 74, y: 168 }, chart.baselineLabel ?? '基线'),
    svgEl('rect', { class: 'bar-brass', x: 150, y: 162, width: 10, height: 6 }),
    svgEl('text', { x: 166, y: 168 }, chart.valueLabel ?? '数值')
  );
  svg.append(legend);
  figure.append(svg, el('figcaption', '', chart.caption));
  return figure;
}

function renderBodyParagraphs(body) {
  const fragment = document.createDocumentFragment();
  for (const copy of body) {
    const note = copy.match(/^NOTE\s*·\s*([\s\S]*)$/);
    if (note) {
      const callout = el('p', 'callout');
      callout.append(el('span', '', 'NOTE'), document.createTextNode(note[1]));
      fragment.append(callout);
    } else {
      fragment.append(el('p', 'body-copy', copy));
    }
  }
  return fragment;
}

export function renderAct(act, index) {
  const wide = act.id === 'evidence';
  const panel = el('article', wide ? 'panel panel-wide' : 'panel');
  panel.id = `act-panel-${act.id}`;
  const close = el('button', 'chapter-close', '×');
  close.type = 'button';
  close.title = '关闭说明卡片';
  close.setAttribute('aria-label', `关闭「${act.title}」说明卡片`);
  close.setAttribute('aria-controls', panel.id);
  const kicker = act.kicker.match(/^(\d+)\s*·\s*([\s\S]*)$/);
  const meta = el('p', 'chapter-meta');
  meta.append(
    el('span', '', kicker?.[1] ?? String(index).padStart(2, '0')),
    el('span', '', kicker?.[2] ?? act.kicker)
  );
  const title = el('h2', '', act.title);
  title.id = `act-title-${act.id}`;

  panel.append(close, meta, title, el('p', 'lede', act.lede), renderBodyParagraphs(act.body));
  if (act.formula) panel.append(renderFormula(act.formula));
  if (act.stats?.length) panel.append(renderStats(act.stats, wide));
  if (act.chart) {
    const chart = renderChart(act.chart, wide);
    if (chart) panel.append(chart);
  }
  if (act.interaction) {
    const mount = el('div', 'interaction-mount');
    mount.id = `mount-${act.id}-${act.interaction}`;
    mount.dataset.interaction = act.interaction;
    mount.dataset.mount = act.interaction;
    mount.setAttribute('aria-label', `${act.navLabel}交互挂载点`);
    panel.append(mount);
  }
  return panel;
}

export function renderScenarioSwitcher(root, scenarios, activeId = null) {
  if (!root) return;
  let links = [...root.querySelectorAll('.scenario-link')];
  if (links.length !== scenarios.length) {
    root.replaceChildren();
    links = scenarios.map((definition) => {
      const link = el('a', 'scenario-link', definition.shortName);
      root.append(link);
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

export function renderOverview(root, scenarios, onSelect, onPreview) {
  root.replaceChildren();
  const hero = el('section', 'overview-hero');
  hero.setAttribute('aria-labelledby', 'overview-title');
  hero.append(el('p', 'kicker', 'HDCSP · DIGITAL TWIN SHOWCASE'));
  const title = el('h1', 'overview-title');
  title.id = 'overview-title';
  title.setAttribute('tabindex', '-1');
  title.append(
    el('span', 'line', '从车间到海面，'),
    el('span', 'line', '校准同一个时间基准。')
  );
  hero.append(title);
  hero.append(el(
    'p',
    'overview-lede',
    '以 28 个代表性设备、5 个漂移域和可检查遥测，展示 GMC→CH→CM 分层、按域同步节奏与异常隔离。它回答三个工程问题：哪些设备可以共用节奏，哪些链路必须先标定，哪些异常必须在现场被隔离。'
  ));
  const directory = el('nav', 'scenario-directory');
  directory.setAttribute('aria-label', '场景入口');
  for (const [index, scenario] of scenarios.entries()) {
    const entry = el('button', 'scenario-entry');
    entry.type = 'button';
    entry.dataset.scenario = scenario.id;
    entry.style.setProperty('--scenario-accent', scenario.theme.accent);
    entry.setAttribute('aria-label', `进入${scenario.name}场景`);
    entry.append(
      el('span', 'scenario-entry-index', String(index + 1).padStart(2, '0')),
      el('span', 'scenario-entry-name', scenario.name),
      el('span', 'scenario-entry-scale', scenario.scale.representation),
      el('span', 'scenario-entry-arrow', '↗')
    );
    entry.addEventListener('click', () => onSelect(scenario.id));
    entry.addEventListener('focus', () => onPreview?.(scenario.id));
    entry.addEventListener('mouseenter', () => onPreview?.(scenario.id));
    directory.append(entry);
  }
  hero.append(directory);
  root.append(hero);
}

export function renderScenario(root, definition, route = {}, callbacks = {}) {
  root.replaceChildren();
  const shell = el('div', 'scenario-shell');
  shell.dataset.scenario = definition.id;
  shell.dataset.scenarioName = definition.name;
  shell.dataset.scenarioTagline = definition.tagline;
  shell.dataset.scenarioKicker = `HDCSP · ${definition.shortName}`;
  shell.style.setProperty('--scenario-accent', definition.theme.accent);
  shell.style.setProperty('--scenario-accent-soft', definition.theme.accentSoft);
  shell.style.setProperty('--scenario-surface', definition.theme.surfaceTint);
  definition.theme.domainColors.forEach((color, index) => {
    shell.style.setProperty(`--domain-${index + 1}`, color);
  });

  const rail = el('nav', 'rail');
  rail.setAttribute('aria-label', '章节导航');
  definition.acts.forEach((act) => {
    const link = el('a', 'rail-item');
    link.setAttribute('href', serializeRoute({
      view: 'scenario', scenarioId: definition.id, actId: act.id
    }));
    link.dataset.act = act.id;
    link.dataset.target = `act-${act.id}`;
    link.setAttribute('aria-label', `跳转到${act.navLabel}`);
    link.append(
      el('span', 'rail-no', String(definition.acts.indexOf(act)).padStart(2, '0')),
      el('span', 'rail-label', act.navLabel)
    );
    link.addEventListener('click', (event) => {
      setActiveAct(act.id);
      callbacks.onActivate?.(act.id, event);
    });
    rail.append(link);
  });

  const content = el('div', 'scenario-main');
  content.id = 'scenario-content';
  const heading = el('h1', 'sr-only', definition.name);
  heading.id = 'scenario-title';
  heading.setAttribute('tabindex', '-1');
  content.append(heading);
  for (const act of definition.acts) {
    const section = el('section', 'chapter');
    section.id = `act-${act.id}`;
    section.dataset.act = act.id;
    section.dataset.kicker = act.kicker;
    section.dataset.title = act.title;
    section.dataset.lede = act.lede;
    section.setAttribute('aria-labelledby', `act-title-${act.id}`);
    const hidden = el('div', 'sr-only');
    const actTitle = el('h2', '', act.title);
    actTitle.id = `act-title-${act.id}`;
    hidden.append(actTitle, el('p', '', act.lede));
    for (const paragraph of act.body) hidden.append(el('p', '', paragraph));
    section.append(hidden);
    content.append(section);
  }

  const caption = el('div', 'scene-caption');
  caption.id = 'sceneCaption';
  caption.setAttribute('aria-hidden', 'true');
  caption.append(
    el('p', 'scene-caption-kicker'),
    el('h2', 'scene-caption-title'),
    el('p', 'scene-caption-lede')
  );
  shell.append(rail, content, caption);
  root.append(shell);
  applyActiveAct(route.actId ?? 'hero', root);
  callbacks.onRendered?.(definition);
}

function applyActiveAct(id, searchRoot) {
  if (typeof document === 'undefined') return;
  document.body.dataset.act = id || '-1';
  const chapters = searchRoot.querySelectorAll('.chapter');
  const activeChapter = [...chapters].find((chapter) => chapter.dataset.act === id) || null;
  chapters.forEach((chapter) => {
    const active = chapter === activeChapter;
    chapter.classList.toggle('is-active', active);
    chapter.classList.toggle('is-visible', active);
  });

  const railItems = searchRoot.querySelectorAll('.rail-item');
  for (const item of railItems) {
    if (item.dataset.act === id) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }

  const shell = searchRoot.querySelector('.scenario-shell');
  const kicker = searchRoot.querySelector('.scene-caption-kicker');
  const title = searchRoot.querySelector('.scene-caption-title');
  const lede = searchRoot.querySelector('.scene-caption-lede');
  if (kicker) kicker.textContent = activeChapter?.dataset.kicker ?? shell?.dataset.scenarioKicker ?? '';
  if (title) title.textContent = activeChapter?.dataset.title ?? shell?.dataset.scenarioName ?? '';
  if (lede) lede.textContent = activeChapter?.dataset.lede ?? shell?.dataset.scenarioTagline ?? '';
}

export function setActiveAct(id) {
  if (typeof document !== 'undefined') applyActiveAct(id, document);
}
