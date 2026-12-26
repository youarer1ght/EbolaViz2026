/**
 * Unit tests — Store, DataLoader, Analytics, and Color/Format utilities.
 * Run: node --test tests/unit.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createStore, reducer, getInitialState } from '../js/store.js';
import {
  setTimeRange, setSelectedRegions, setHighlightedRegions,
  setSelectedPolicyIds, setAnimatingDate, setIsPlaying, setActiveSection, resetAll,
} from '../js/actions.js';
import {
  filterCases, aggregateByRegion, summarizeByRegion, summarizeByProvince,
  getTimeRange, getAllRegions, resolveAdm1, stateKeysEqual,
} from '../js/utils/dataLoader.js';
import {
  dailySeries, movingAverage, cumulative, policyImpact, linearFit, pearsonR, hierarchy,
} from '../js/utils/analytics.js';
import { getRegionColor, formatNumber, TABLEAU } from '../js/utils/colors.js';

const SAMPLE_CASES = [
  { date: '2026-05-14', region: 'Mongbalu', country: 'COD', province: 'Ituri',     new_cases: 5,  new_deaths: 1, suspected_cases: 2, suspected_deaths: 0 },
  { date: '2026-05-15', region: 'Mongbalu', country: 'COD', province: 'Ituri',     new_cases: 3,  new_deaths: 0, suspected_cases: 1, suspected_deaths: 0 },
  { date: '2026-05-14', region: 'Bunia',    country: 'COD', province: 'Ituri',     new_cases: 2,  new_deaths: 1, suspected_cases: 0, suspected_deaths: 0 },
  { date: '2026-07-15', region: 'Goma',     country: 'COD', province: 'Nord-Kivu', new_cases: 4,  new_deaths: 0, suspected_cases: 1, suspected_deaths: 0 },
  { date: '2026-08-01', region: 'Kampala',  country: 'UGA', province: '',          new_cases: 10, new_deaths: 2, suspected_cases: 3, suspected_deaths: 1 },
  { date: '2026-08-02', region: 'Kampala',  country: 'UGA', province: '',          new_cases: 8,  new_deaths: 1, suspected_cases: 2, suspected_deaths: 0 },
];
const UGA_MAP = { Kampala: 'Central Region' };

describe('Store & Reducer', () => {
  const fullTR = ['2026-05-14', '2026-08-02'];

  it('transitions state immutably and supports activeSection without redundant updates', () => {
    const store = createStore(reducer, getInitialState(fullTR));
    let hits = 0;
    const unsub = store.subscribe(() => { hits++; });

    store.dispatch(setTimeRange(['2026-05-20', '2026-07-01']));
    store.dispatch(setSelectedRegions(['Mongbalu', 'Bunia']));
    store.dispatch(setHighlightedRegions(['Goma']));
    store.dispatch(setSelectedPolicyIds(['P001']));
    store.dispatch(setAnimatingDate('2026-06-13'));
    store.dispatch(setIsPlaying(true));
    store.dispatch(setActiveSection('s-map'));
    store.dispatch(setActiveSection('s-map')); // same section → no-op

    assert.equal(hits, 7);
    assert.equal(store.getState().activeSection, 's-map');

    unsub();
    store.dispatch(setIsPlaying(false));
    assert.equal(hits, 7);
  });

  it('RESET_ALL restores defaults and increments _resetId', () => {
    const store = createStore(reducer, getInitialState(fullTR));
    store.dispatch(setSelectedRegions(['Mongbalu']));
    store.dispatch(resetAll(fullTR));
    const s = store.getState();
    assert.deepEqual(s.selectedRegions, []);
    assert.equal(s._resetId, 1);
  });
});

describe('DataLoader pipeline', () => {
  it('filters by timeRange, selectedRegions, animatingDate, and memoizes cleanly', () => {
    assert.deepEqual(getTimeRange(SAMPLE_CASES), ['2026-05-14', '2026-08-02']);
    assert.deepEqual(getAllRegions(SAMPLE_CASES), ['Bunia', 'Goma', 'Kampala', 'Mongbalu']);

    const s1 = { timeRange: ['2026-05-14', '2026-05-30'], selectedRegions: [], animatingDate: null };
    const r1 = filterCases(SAMPLE_CASES, s1);
    assert.equal(r1, filterCases(SAMPLE_CASES, s1)); // memoized reference
    assert.equal(r1.length, 3);

    const anim = filterCases(SAMPLE_CASES, { ...s1, animatingDate: '2026-08-01' });
    assert.equal(anim.length, 1);
    assert.equal(anim[0].region, 'Kampala');
  });

  it('summarizes by region/province and checks stateKeysEqual', () => {
    assert.equal(aggregateByRegion(SAMPLE_CASES).Mongbalu.length, 2);
    assert.equal(summarizeByRegion(SAMPLE_CASES).Mongbalu.totalConfirmed, 8);
    const prov = summarizeByProvince(SAMPLE_CASES, UGA_MAP);
    assert.equal(prov.Ituri.totalConfirmed, 10);
    assert.equal(prov['Central Region'].totalConfirmed, 18);
    assert.equal(resolveAdm1({ country: 'UGA', region: 'Kampala' }, UGA_MAP), 'Central Region');

    const a = { sel: ['A'], n: 1 };
    assert.equal(stateKeysEqual(a, { sel: ['A'], n: 2 }, ['sel']), true);
    assert.equal(stateKeysEqual(a, { sel: ['B'], n: 1 }, ['sel']), false);
  });
});

describe('Analytics pure functions', () => {
  it('computes dailySeries, movingAverage, cumulative, and policyImpact', () => {
    const daily = dailySeries(SAMPLE_CASES);
    assert.equal(daily[0].date, '2026-05-14');
    assert.equal(daily[0].confirmed, 7); // Mongbalu 5 + Bunia 2

    const ma = movingAverage(daily, 2);
    assert.equal(ma[0].value, 7);
    assert.equal(ma[1].value, 5); // (7 + 3) / 2

    const cum = cumulative(daily);
    assert.equal(cum[cum.length - 1].confirmed, 32);

    const synth = [
      { date: '2026-06-01', confirmed: 10 },
      { date: '2026-06-02', confirmed: 10 },
      { date: '2026-06-05', confirmed: 5 },
      { date: '2026-06-06', confirmed: 5 },
    ];
    const imp = policyImpact(synth, '2026-06-04', 7);
    assert.equal(imp.before, 20);
    assert.equal(imp.after, 10);
    assert.equal(imp.changePct, -50);
  });

  it('computes OLS linearFit, pearsonR, and Country → Province → Zone hierarchy', () => {
    const fit = linearFit([[0, 2], [2, 6], [4, 10]]);
    assert.ok(Math.abs(fit.slope - 2) < 1e-6);
    assert.ok(Math.abs(fit.intercept - 2) < 1e-6);
    assert.equal(fit.r2, 1);
    assert.equal(pearsonR([1, 2, 3], [2, 4, 6]), 1);
    assert.equal(pearsonR([1, 2, 3], [6, 4, 2]), -1);

    const tree = hierarchy(SAMPLE_CASES, [], UGA_MAP);
    assert.equal(tree.length, 2); // DRC + UGA
    const drc = tree.find(n => n.name.includes('DRC'));
    assert.ok(drc && drc.children.some(p => p.name === 'Ituri'));
  });
});

describe('Color & Formatting utilities', () => {
  it('assigns stable palette colors and formats numbers', () => {
    assert.equal(getRegionColor('Mongbalu'), getRegionColor('Mongbalu'));
    assert.ok(TABLEAU.includes(getRegionColor('Mongbalu')));
    assert.equal(formatNumber(84033), '84,033');
  });
});
