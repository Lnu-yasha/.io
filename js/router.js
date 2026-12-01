const SCENARIO_IDS = new Set(['iiot', 'uav', 'maritime']);

export function parseRoute(hash = '') {
  const clean = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (clean.length === 0) return { view: 'overview', scenarioId: null, actId: null };
  if (!SCENARIO_IDS.has(clean[0])) return { view: 'overview', scenarioId: null, actId: null };
  return { view: 'scenario', scenarioId: clean[0], actId: clean[1] || null };
}

export function serializeRoute(route) {
  if (route.view === 'overview') return '#/';
  const base = `#/${route.scenarioId}`;
  return route.actId ? `${base}/${route.actId}` : base;
}
