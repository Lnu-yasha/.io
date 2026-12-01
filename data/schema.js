/**
 * @typedef {'gmc'|'ch'|'cm'|'noise'} AssetRole
 * @typedef {'normal'|'degraded'|'malicious'|'isolated'} AssetState
 *
 * @typedef {Object} AssetInstance
 * @property {string} id
 * @property {string} kind
 * @property {AssetRole} role
 * @property {number} domain
 * @property {[number, number, number]} position
 * @property {[number, number, number]} rotation
 * @property {number} scale
 * @property {number} drift
 * @property {number} density
 * @property {AssetState} state
 * @property {Record<string, number|string>} telemetry
 *
 * @typedef {Object} FormulaSegment
 * @property {string} text
 * @property {boolean} [italic]
 * @property {string} [sub]
 * @property {string} [sup]
 *
 * @typedef {Object} ActDefinition
 * @property {string} id
 * @property {string} navLabel
 * @property {string} kicker
 * @property {string} title
 * @property {string} lede
 * @property {string[]} body
 * @property {{tag:string, lines:FormulaSegment[][], note:string}} [formula]
 * @property {{value:string, label:string}[]} [stats]
 * @property {{type:'bars', ariaLabel:string, caption:string, baselineLabel?:string, valueLabel?:string, groups:{label:string, baseline:number, value:number}[]}} [chart]
 * @property {'assets'|'inject'|'interval'|'state'|'evidence'} [interaction]
 *
 * @typedef {Object} ScenarioDefinition
 * @property {string} id
 * @property {number} order
 * @property {string} name
 * @property {string} shortName
 * @property {string} tagline
 * @property {{level:'paper-simulation'|'concept-adaptation', label:string, note:string, sources:string[]}} evidence
 * @property {{accent:string, accentSoft:string, surfaceTint:string, domainColors:string[]}} theme
 * @property {{simulatedNodes:number, displayedAssets:number, domains:number, representation:string}} scale
 * @property {ActDefinition[]} acts
 * @property {{environment:string, seed:number, assets:AssetInstance[], cameraPoses:Record<string, {p:number[], l:number[]}>}} scene
 */

const ROLES = new Set(['gmc', 'ch', 'cm', 'noise']);
const STATES = new Set(['normal', 'degraded', 'malicious', 'isolated']);
const ACT_IDS = ['field', 'hierarchy', 'topology', 'cadence', 'state', 'evidence'];
const EVIDENCE_LEVELS = new Set(['paper-simulation', 'concept-adaptation']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireObject(value, path) {
  if (!isObject(value)) throw new Error(`${path} must be an object`);
  return value;
}

function requireString(value, path, { allowEmpty = false } = {}) {
  if (typeof value !== 'string' || (!allowEmpty && value.trim() === '')) {
    throw new Error(`${path} must be ${allowEmpty ? 'a string' : 'a non-empty string'}`);
  }
  return value;
}

function requireNumber(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path} must be a finite number`);
  }
  return value;
}

function requireInteger(value, path, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${path} must be an integer >= ${minimum}`);
  }
  return value;
}

function requireArrayItem(array, index, path) {
  if (!Object.prototype.hasOwnProperty.call(array, index)) {
    throw new Error(`${path}[${index}] is missing because of a sparse array hole`);
  }
  return array[index];
}

function requireVector(value, path, length) {
  if (!Array.isArray(value) || value.length !== length) {
    throw new Error(`${path} must be an array of ${length} finite numbers`);
  }
  for (let index = 0; index < value.length; index += 1) {
    requireNumber(requireArrayItem(value, index, path), `${path}[${index}]`);
  }
}

function validateEvidence(evidence) {
  requireObject(evidence, 'scenario.evidence');
  if (typeof evidence.level !== 'string' || !EVIDENCE_LEVELS.has(evidence.level.trim())) {
    throw new Error('scenario.evidence.level must be paper-simulation or concept-adaptation');
  }
  requireString(evidence.label, 'scenario.evidence.label');
  requireString(evidence.note, 'scenario.evidence.note', { allowEmpty: true });
  if (!Array.isArray(evidence.sources)) throw new Error('scenario.evidence.sources must be an array of strings');
  for (let index = 0; index < evidence.sources.length; index += 1) {
    requireString(requireArrayItem(evidence.sources, index, 'scenario.evidence.sources'), `scenario.evidence.sources[${index}]`);
  }
  if (evidence.level.trim() === 'concept-adaptation') {
    for (const field of ['label', 'note']) {
      if (hasEmpiricalClaim(evidence[field])) {
        throw new Error(`concept scenario evidence.${field} cannot claim empirical validation or improvement`);
      }
    }
  }
}

function hasEmpiricalClaim(text) {
  // Normalize only a detection copy; validation never rewrites caller data.
  const normalized = text.normalize('NFKC').toLowerCase();
  const boundaryLanguage = /待验证|需要验证|仍需验证|尚待验证|未验证|非论文验证|概念迁移|不宣称|尚未经(?:过)?(?:论文)?(?:仿真|实验)?验证|未经(?:论文)?(?:仿真|实验)?验证|notvalidated|requiresvalidation|tobevalidated/;
  const englishMetric = '(?:f1|nmse|accuracy|performance|recall|precision)';
  const chineseMetric = '(?:包速率|准确率|召回率|精度|误报率|性能)';
  const metric = `(?:${englishMetric}|${chineseMetric})`;
  const englishImprovement = '(?:improved|increased|enhanced|outperformed|better)';
  const chineseImprovement = '(?:提升|提高|改善|优于|超过)';
  // Colons bind metrics to values; only commas, periods, semicolons, and line breaks split clauses.
  const clauses = normalized.split(/[，,。;；\r\n]+|\.(?!\d)/).map((clause) => clause.trim()).filter(Boolean);
  return clauses.some((clause) => {
    const compactClause = clause.replace(/\s+/g, '');
    // Boundary language excuses only its own clause, never a neighboring claim.
    if (boundaryLanguage.test(compactClause)) return false;
    const hasEnglishImprovement = [
      new RegExp(`\\b${englishMetric}\\b.{0,24}\\b${englishImprovement}\\b`),
      new RegExp(`\\b${englishImprovement}\\b.{0,24}\\b${englishMetric}\\b`)
    ].some((pattern) => pattern.test(clause));
    return hasEnglishImprovement || [
      /%/,
      new RegExp(`${metric}.{0,24}\\d`),
      new RegExp(`\\d.{0,24}${metric}`),
      new RegExp(`${chineseMetric}.{0,24}${chineseImprovement}`),
      new RegExp(`${chineseImprovement}.{0,24}${chineseMetric}`),
      /(?:论文|paper)(?:(?:实验|仿真)|(?:experiment|simulation))?(?:证明|验证|证实|表明|显示|proven|validated)/,
      /(?:实验|仿真|实测)(?:结果)?(?:证明|表明|显示|证实|获得|实现|使)/,
      /(?:experiment|simulation|measurement)(?:results?)?(?:achieved|showed|demonstrated|proved|proves|shows|achieves|demonstrates)/,
      /(?:demonstrated|proved)/,
      /显著(?:提升|降低|减少|提高)/
    ].some((pattern) => pattern.test(compactClause));
  });
}

function validateTheme(theme) {
  requireObject(theme, 'scenario.theme');
  for (const field of ['accent', 'accentSoft', 'surfaceTint']) {
    requireString(theme[field], `scenario.theme.${field}`);
  }
  if (!Array.isArray(theme.domainColors)) {
    throw new Error('scenario.theme.domainColors must be an array of strings');
  }
  for (let index = 0; index < theme.domainColors.length; index += 1) {
    requireString(requireArrayItem(theme.domainColors, index, 'scenario.theme.domainColors'), `scenario.theme.domainColors[${index}]`);
  }
}

function validateActs(acts) {
  if (!Array.isArray(acts) || acts.length !== ACT_IDS.length) {
    throw new Error('scenario.acts requires six acts');
  }
  for (let index = 0; index < acts.length; index += 1) {
    const act = requireArrayItem(acts, index, 'scenario.acts');
    const path = `scenario.acts[${index}]`;
    requireObject(act, path);
    for (const field of ['id', 'navLabel', 'kicker', 'title', 'lede']) {
      requireString(act[field], `${path}.${field}`);
    }
    if (!Array.isArray(act.body)) {
      throw new Error(`${path}.body must be an array of strings`);
    }
    for (let paragraphIndex = 0; paragraphIndex < act.body.length; paragraphIndex += 1) {
      requireString(requireArrayItem(act.body, paragraphIndex, `${path}.body`), `${path}.body[${paragraphIndex}]`);
    }
  }
  const ids = [];
  for (let index = 0; index < acts.length; index += 1) ids.push(acts[index].id);
  if (new Set(ids).size !== ids.length) throw new Error('duplicate act id');
  for (let index = 0; index < ids.length; index += 1) {
    if (!ACT_IDS.includes(ids[index])) throw new Error(`invalid act: ${ids[index]}`);
    if (ids[index] !== ACT_IDS[index]) throw new Error('scenario acts must follow canonical six-act order');
  }
}

function validateConceptClaims(def) {
  const screen = (value, path) => {
    if (typeof value === 'string' && hasEmpiricalClaim(value)) {
      throw new Error(`concept scenario ${path} cannot claim empirical validation or improvement`);
    }
  };
  const screenArray = (values, path) => {
    if (!Array.isArray(values)) return;
    values.forEach((value, index) => screen(value, `${path}[${index}]`));
  };

  screen(def.tagline, 'scenario.tagline');
  screen(def.scale?.representation, 'scenario.scale.representation');
  def.acts.forEach((act, actIndex) => {
    const path = `scenario.acts[${actIndex}]`;
    for (const field of ['navLabel', 'kicker', 'title', 'lede']) screen(act[field], `${path}.${field}`);
    screenArray(act.body, `${path}.body`);
    if (act.formula && typeof act.formula === 'object') {
      screen(act.formula.tag, `${path}.formula.tag`);
      screen(act.formula.note, `${path}.formula.note`);
      screenArray(act.formula.lines, `${path}.formula.lines`);
      for (const [lineIndex, line] of (act.formula.lines || []).entries()) {
        if (!Array.isArray(line)) continue;
        line.forEach((segment, segmentIndex) => {
          if (!segment || typeof segment !== 'object') return;
          for (const field of ['text', 'sub', 'sup']) {
            screen(segment[field], `${path}.formula.lines[${lineIndex}][${segmentIndex}].${field}`);
          }
        });
      }
    }
    for (const [statIndex, stat] of (act.stats || []).entries()) {
      if (!stat || typeof stat !== 'object') continue;
      screen(stat.value, `${path}.stats[${statIndex}].value`);
      screen(stat.label, `${path}.stats[${statIndex}].label`);
    }
    if (act.chart && typeof act.chart === 'object') {
      for (const field of ['ariaLabel', 'caption', 'baselineLabel', 'valueLabel']) {
        screen(act.chart[field], `${path}.chart.${field}`);
      }
      for (const [groupIndex, group] of (act.chart.groups || []).entries()) {
        if (group && typeof group === 'object') screen(group.label, `${path}.chart.groups[${groupIndex}].label`);
      }
    }
  });
}

function validateScale(scale) {
  requireObject(scale, 'scenario.scale');
  requireInteger(scale.simulatedNodes, 'scenario.scale.simulatedNodes', 1);
  requireInteger(scale.displayedAssets, 'scenario.scale.displayedAssets');
  requireInteger(scale.domains, 'scenario.scale.domains', 1);
  requireString(scale.representation, 'scenario.scale.representation');
  if (scale.displayedAssets > 50) throw new Error('scenario exceeds 50 visible assets');
}

function validateScene(scene, scale) {
  requireObject(scene, 'scenario.scene');
  requireString(scene.environment, 'scenario.scene.environment');
  requireNumber(scene.seed, 'scenario.scene.seed');
  if (!Array.isArray(scene.assets)) throw new Error('scenario.scene.assets must be an array');
  if (scene.assets.length > 50) throw new Error('scene exceeds 50 visible assets');
  if (scene.assets.length !== scale.displayedAssets) {
    throw new Error('scale.displayedAssets must match the rendered scene.assets count');
  }
  const assetIds = new Set();
  for (let index = 0; index < scene.assets.length; index += 1) {
    const asset = requireArrayItem(scene.assets, index, 'scenario.scene.assets');
    const path = `scenario.scene.assets[${index}]`;
    requireObject(asset, path);
    requireString(asset.id, `${path}.id`);
    requireString(asset.kind, `${path}.kind`);
    if (!ROLES.has(asset.role)) throw new Error(`invalid role at ${path}.role: ${asset.role}`);
    requireInteger(asset.domain, `${path}.domain`);
    if (asset.domain >= scale.domains) throw new Error(`${path}.domain must be less than scale.domains`);
    requireVector(asset.position, `${path}.position`, 3);
    requireVector(asset.rotation, `${path}.rotation`, 3);
    for (const field of ['scale', 'drift', 'density']) requireNumber(asset[field], `${path}.${field}`);
    if (!STATES.has(asset.state)) throw new Error(`invalid state at ${path}.state: ${asset.state}`);
    const telemetry = requireObject(asset.telemetry, `${path}.telemetry`);
    for (const [key, value] of Object.entries(telemetry)) {
      if (typeof value !== 'string') requireNumber(value, `${path}.telemetry.${key}`);
    }
    if (assetIds.has(asset.id)) throw new Error(`duplicate asset id: ${asset.id}`);
    assetIds.add(asset.id);
  }
  const cameraPoses = requireObject(scene.cameraPoses, 'scenario.scene.cameraPoses');
  for (const [id, pose] of Object.entries(cameraPoses)) {
    const path = `scenario.scene.cameraPoses.${id}`;
    requireObject(pose, path);
    requireVector(pose.p, `${path}.p`, 3);
    requireVector(pose.l, `${path}.l`, 3);
  }
}

export function validateScenario(def) {
  requireObject(def, 'scenario');
  requireString(def.id, 'scenario.id');
  requireInteger(def.order, 'scenario.order');
  for (const field of ['name', 'shortName', 'tagline']) requireString(def[field], `scenario.${field}`);
  validateEvidence(def.evidence);
  validateTheme(def.theme);
  validateActs(def.acts);
  if (def.evidence.level.trim() === 'concept-adaptation') validateConceptClaims(def);
  validateScale(def.scale);
  validateScene(def.scene, def.scale);
  return true;
}
