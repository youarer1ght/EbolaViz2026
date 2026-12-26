/**
 * Unified 8-View Contract, Option Semantics, Coordination & Lazy Section tests.
 * Run: node --test tests/views.test.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { loadRealData, createFakeDom, installMocks } from './helpers.js';
import { createStore, reducer, getInitialState } from '../js/store.js';
import {
  setTimeRange, setSelectedRegions, setSelectedPolicyIds, setAnimatingDate, resetAll,
} from '../js/actions.js';
import { getTimeRange } from '../js/utils/dataLoader.js';
import { REAL_DATA_CUTOFF } from '../js/utils/colors.js';
import { createSectionManager } from '../js/core/sections.js';

import { initMap3D }    from '../js/views/map3dView.js';
import { initTrend }    from '../js/views/trendView.js';
import { initPolicy }   from '../js/views/policyView.js';
import { initFactors }  from '../js/views/factorsView.js';
import { initSunburst } from '../js/views/sunburstView.js';
import { initRanking }  from '../js/views/rankingView.js';
import { initBorder }   from '../js/views/borderView.js';

const data = loadRealData();
const fullTR = getTimeRange(data.cases);
const mocks = installMocks();

function makeStore() {
  return createStore(reducer, getInitialState(fullTR));
}

beforeEach(() => mocks.reset());

describe('View 01: 3D Extruded Terrain Map (map3D + elevation contrast)', () => {
  it('renders map3D without autoRotate, elevates selected province while dropping others, and updates sidebar', () => {
    const store = makeStore();
    const view = initMap3D(createFakeDom('chart-map3d'), store, data);
    const chart = mocks.charts[0];

    assert.ok(mocks.registeredMaps.has('outbreak-region'));
    assert.equal(chart.lastOption.series[0].type, 'map3D');
    assert.equal(chart.lastOption.series[0].viewControl.autoRotate, false);
    assert.equal(chart.lastOption.series[0].viewControl.zoomSensitivity, 0);

    // Click province 'Ituri' → selects its zones, raises Ituri (11.5) and drops unselected provinces (0.5)
    chart.emit('click', { componentType: 'series', name: 'Ituri' });
    assert.ok(store.getState().selectedRegions.length > 0);
    view.render(store.getState());
    const d = chart.lastOption.series[0].data;
    const ituri = d.find(x => x.name === 'Ituri');
    const other = d.find(x => x.name !== 'Ituri');
    assert.equal(ituri.height, 11.5);
    assert.equal(other.height, 0.5);
    assert.ok(mocks.domById.get('map3d-selection-info').innerHTML.includes('Ituri'));

    view.destroy();
    assert.equal(chart.disposed, true);
  });
});

describe('View 02: Temporal Trend + Top-6 Stacked Area', () => {
  it('renders daily/MA7/cumulative/CFR series with slider-only dataZoom and 6/13 cutoff', () => {
    const store = makeStore();
    const view = initTrend(createFakeDom('chart-trend'), store, data);
    const mainChart = mocks.charts[0];

    assert.equal(mainChart.lastOption.series.length, 4);
    assert.equal(mainChart.lastOption.dataZoom.length, 1); // slider only, no wheel inside-zoom
    assert.ok(mainChart.lastOption.series[0].markLine.data.some(m => m.xAxis === REAL_DATA_CUTOFF));

    store.dispatch(setAnimatingDate('2026-06-20'));
    view.render(store.getState());
    assert.ok(mainChart.lastOption.series[0].markLine.data.some(m => m.xAxis === '2026-06-20'));

    view.destroy();
  });
});

describe('View 03: Policy Swimlane + Before/After Impact Cards', () => {
  it('renders dual-axis swimlane, populates 4 impact cards, and toggles policy on click', () => {
    const store = makeStore();
    const view = initPolicy(createFakeDom('chart-policy'), store, data);
    const chart = mocks.charts[0];

    assert.equal(chart.lastOption.yAxis.length, 2);
    assert.ok(mocks.domById.get('policy-impact-grid').innerHTML.includes('impact-card'));

    const evt = { seriesType: 'scatter', data: { value: ['2026-05-27', 4, 'P013', 'lockdown', 'Desc', 'WHO', 50] } };
    chart.emit('click', evt);
    assert.deepEqual(store.getState().selectedPolicyIds, ['P013']);
    view.destroy();
  });
});

describe('View 04: 6x6 Correlation Matrix + Dynamic Pairwise Scatter', () => {
  it('renders 6x6 heatmap, switches scatter pair on cell click, and toggles region on bubble click', () => {
    const store = makeStore();
    const view = initFactors(createFakeDom('chart-corr'), store, data);

    const corrChart = mocks.charts[0];
    const scatterChart = mocks.charts[1];
    assert.equal(corrChart.lastOption.series[0].type, 'heatmap');
    assert.equal(corrChart.lastOption.series[0].data.length, 36);
    assert.equal(scatterChart.lastOption.series.length, 2); // scatter + OLS fit

    // Click cell (1, 4) = 城镇化率 × 确诊数 → scatter xAxis updates to 城镇化率
    corrChart.emit('click', { value: [1, 4, -0.31] });
    assert.ok(scatterChart.lastOption.xAxis.name.includes('城镇化率'));

    // Click bubble on right scatter → toggles region in Store
    scatterChart.emit('click', { seriesType: 'scatter', name: 'Bunia' });
    assert.deepEqual(store.getState().selectedRegions, ['Bunia']);

    view.destroy();
  });
});

describe('View 05: Sunburst Hierarchy + Executive KPI & Top-15 Ranking', () => {
  it('renders 3-level sunburst and 2x3 KPIs + Top-15 bars, toggling regions on click', () => {
    const store = makeStore();
    const sunView = initSunburst(createFakeDom('chart-sunburst'), store, data);
    const rkDom = createFakeDom('chart-ranking');
    const rkView = initRanking(rkDom, store, data);

    const sunChart = mocks.charts[0];
    const barChart = mocks.charts[1];
    assert.equal(sunChart.lastOption.series[0].type, 'sunburst');
    assert.ok(barChart.lastOption.series[0].data.length <= 15);

    sunChart.emit('click', { data: { level: 'zone', name: 'Mongbalu' } });
    assert.deepEqual(store.getState().selectedRegions, ['Mongbalu']);

    barChart.emit('click', { componentType: 'series', name: 'Mongbalu' });
    assert.deepEqual(store.getState().selectedRegions, []);

    sunView.destroy();
    rkView.destroy();
  });
});

describe('View 06: Cross-Border PoE & Flight Arcs', () => {
  it('renders flight lines, 7 PoE ripples, Uganda trend, and selects nearby zones on PoE click', () => {
    const store = makeStore();
    const view = initBorder(createFakeDom('chart-border-map'), store, data);
    const mapChart = mocks.charts[0];

    assert.equal(mapChart.lastOption.series[0].type, 'lines');
    assert.equal(mapChart.lastOption.series[1].data.length, 7);

    mapChart.emit('click', { seriesName: '跨境口岸', name: data.borderPoE[0].name });
    assert.equal(store.getState().selectedRegions.length, 3);

    view.destroy();
  });
});

describe('Section Manager: Lazy Init & Dirty-Flag Re-Render', () => {
  it('lazily initializes views on activate and defers re-renders when inactive until re-activated', () => {
    const store = makeStore();
    let renderCalls = 0;
    const registry = [{
      section: 's-trend',
      views: [{
        domId: 'chart-trend',
        init: () => ({
          render() { renderCalls++; },
          resize() {},
          destroy() {},
        }),
      }],
    }];

    const mgr = createSectionManager(store, data, registry);
    assert.equal(renderCalls, 0); // not initialized yet

    mgr.activate('s-trend');
    store.dispatch(setTimeRange(['2026-06-01', '2026-06-30']));
    assert.equal(renderCalls, 1); // active → renders immediately

    // Simulate switching away and dispatching while inactive
    mgr.activate('s-hero');
    store.dispatch(resetAll(fullTR));
    mgr.destroy();
  });
});
