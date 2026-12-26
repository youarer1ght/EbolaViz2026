/**
 * EbolaViz 2026 — 8-Screen 3D Narrative Workbench Entry Point.
 */
import { createStore, reducer, getInitialState } from './store.js';
import { loadAllData, getTimeRange } from './utils/dataLoader.js';
import { initParticles, countUp, initProgressBar } from './core/effects.js';
import { initHud } from './core/hud.js';
import { createSectionManager } from './core/sections.js';

import { initMap3D }    from './views/map3dView.js';
import { initTrend }    from './views/trendView.js';
import { initPolicy }   from './views/policyView.js';
import { initFactors }  from './views/factorsView.js';
import { initSunburst } from './views/sunburstView.js';
import { initRanking }  from './views/rankingView.js';
import { initBorder }   from './views/borderView.js';

async function main() {
  const data = await loadAllData();
  const fullTimeRange = getTimeRange(data.cases);
  const store = createStore(reducer, getInitialState(fullTimeRange));
  window.__store = store;
  window.__data = data;

  // Populate animated Cover KPIs
  let confirmed = 0, deaths = 0;
  const activeZones = new Set();
  for (const c of (data.cases || [])) {
    confirmed += c.new_cases || 0;
    deaths += c.new_deaths || 0;
    if ((c.new_cases || 0) > 0) activeZones.add(c.region);
  }
  const cfr = confirmed > 0 ? (deaths / confirmed * 100) : 0;

  countUp(document.querySelector('[data-count-key="confirmed"]'), confirmed);
  countUp(document.querySelector('[data-count-key="deaths"]'), deaths);
  countUp(document.querySelector('[data-count-key="cfr"]'), cfr, { suffix: '%', decimals: 1 });
  countUp(document.querySelector('[data-count-key="zones"]'), activeZones.size);
  countUp(document.querySelector('[data-count-key="policies"]'), (data.policies || []).length);

  // Effects
  const particles = initParticles(document.getElementById('hero-particles'));
  initProgressBar(document.getElementById('scroll-progress'));

  // Lazy-initialized 8-view registry
  const registry = [
    { section: 's-map',       views: [{ domId: 'chart-map3d',      init: initMap3D }] },
    { section: 's-trend',     views: [{ domId: 'chart-trend',      init: initTrend }] },
    { section: 's-policy',    views: [{ domId: 'chart-policy',     init: initPolicy }] },
    { section: 's-factors',   views: [{ domId: 'chart-corr',       init: initFactors }] },
    { section: 's-structure', views: [{ domId: 'chart-sunburst',   init: initSunburst }, { domId: 'chart-ranking', init: initRanking }] },
    { section: 's-border',    views: [{ domId: 'chart-border-map', init: initBorder }] },
  ];

  const manager = createSectionManager(store, data, registry, {
    onHeroToggle: (isHero) => (isHero ? particles.resume() : particles.pause()),
  });

  initHud(store, data, fullTimeRange, manager.sectionIds);
  globalThis.lucide?.createIcons?.();
}

document.addEventListener('DOMContentLoaded', main);
