/**
 * Data integrity tests — validates static JSON/GeoJSON datasets and cross-file references.
 * Uses aggregate checks across ALL records (no sampling gaps, no loop-inflated assertion counts).
 * Run: node --test tests/data.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { loadRealData } from './helpers.js';
import { POLICY_META, REAL_DATA_CUTOFF } from '../js/utils/colors.js';

const data = loadRealData();

describe('Cases dataset', () => {
  it('has valid schema, date bounds, non-negative counts, and both DRC/UGA records', () => {
    assert.ok(Array.isArray(data.cases) && data.cases.length > 0);

    const required = ['date', 'country', 'region', 'new_cases', 'new_deaths', 'suspected_cases', 'suspected_deaths'];
    const invalidRows = data.cases.filter(c =>
      required.some(f => c[f] === undefined || c[f] === null) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(c.date) ||
      c.new_cases < 0 || c.new_deaths < 0
    );
    assert.equal(invalidRows.length, 0, `found ${invalidRows.length} malformed or negative case records`);

    const countries = new Set(data.cases.map(c => c.country));
    assert.ok(countries.has('COD') && countries.has('UGA'));
  });

  it('covers both INSP real data period (<= 6/13) and SEIR extrapolation period (> 6/13)', () => {
    const realNonZero = data.cases.filter(c => c.date <= REAL_DATA_CUTOFF && c.new_cases > 0);
    const extrapRows  = data.cases.filter(c => c.date > REAL_DATA_CUTOFF);
    assert.ok(realNonZero.length >= 100, `expected >= 100 real records, got ${realNonZero.length}`);
    assert.ok(extrapRows.length > 1000, `expected SEIR extrapolation records after ${REAL_DATA_CUTOFF}`);
  });
});

describe('Demographics & Cross-File Referential Integrity', () => {
  it('all health zones have required fields and positive population', () => {
    assert.ok(Array.isArray(data.demographics) && data.demographics.length > 0);
    const bad = data.demographics.filter(d => !d.region || !d.country || !(d.population > 0));
    assert.equal(bad.length, 0, `found ${bad.length} invalid demographic rows`);
  });

  it('every region in cases exists in demographics (zero orphan regions)', () => {
    const demoSet = new Set(data.demographics.map(d => d.region));
    const orphans = [...new Set(data.cases.map(c => c.region))].filter(r => !demoSet.has(r));
    assert.deepEqual(orphans, [], `orphan case regions: ${orphans.slice(0, 5).join(', ')}`);
  });
});

describe('Policies dataset', () => {
  it('all policy events have valid schema, ISO dates, and recognized policy types', () => {
    assert.ok(Array.isArray(data.policies) && data.policies.length > 0);
    const required = ['id', 'date', 'title', 'type', 'description', 'source'];
    const validTypes = new Set(Object.keys(POLICY_META));

    const bad = data.policies.filter(p =>
      required.some(f => p[f] === undefined || p[f] === null) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ||
      !validTypes.has(p.type)
    );
    assert.equal(bad.length, 0, `found ${bad.length} malformed policy records`);
  });
});

describe('Geospatial datasets (GeoJSON, Zone Coords, Border PoE)', () => {
  it('outbreak_region.geojson is a valid FeatureCollection matching demographic provinces', () => {
    assert.equal(data.geoOutbreak.type, 'FeatureCollection');
    assert.equal(data.geoOutbreak.features.length, 30); // 26 DRC + 4 UGA

    const geoNames = new Set(
      data.geoOutbreak.features.map(f => f.properties?.name || f.properties?.shapeName)
    );
    assert.equal(geoNames.size, 30);

    const demoProvs = new Set(data.demographics.map(d => d.province).filter(Boolean));
    const matched = [...demoProvs].filter(p => geoNames.has(p));
    assert.ok(matched.length >= 20, `only ${matched.length} demographic provinces match GeoJSON`);
  });

  it('zone_coords.json and border_poe.json have valid Central/East Africa coordinates', () => {
    const coordEntries = Object.values(data.zoneCoords || {});
    assert.ok(coordEntries.length > 100);
    assert.ok(coordEntries.every(c => c.lon > 10 && c.lon < 40 && c.lat > -15 && c.lat < 10));

    assert.ok(Array.isArray(data.borderPoE) && data.borderPoE.length > 0);
    assert.ok(data.borderPoE.every(p => p.name && p.lat > -5 && p.lat < 5 && p.lon > 28 && p.lon < 35));
  });
});
