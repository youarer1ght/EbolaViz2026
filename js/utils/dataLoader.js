/**
 * Data loader & memoized filtering/aggregation helpers.
 */

const DATA_PATHS = {
  cases:             'data/cases_by_region_date.json',
  demographics:      'data/demographics.json',
  policies:          'data/policy_events.json',
  borderPoE:         'data/border_poe.json',
  geoOutbreak:       'data/geo/outbreak_region.geojson',
  ugaDistrictRegion: 'data/geo/uga_district_region_map.json',
  zoneCoords:        'data/zone_coords.json',
};

export async function loadAllData() {
  const entries = await Promise.all(
    Object.entries(DATA_PATHS).map(async ([key, url]) => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return [key, await resp.json()];
      } catch (e) {
        console.warn(`[dataLoader] ${key} unavailable: ${e.message}`);
        return [key, null];
      }
    })
  );
  return Object.fromEntries(entries);
}

export function getTimeRange(cases) {
  if (!cases?.length) return ['2026-05-01', '2026-05-31'];
  const dates = [...new Set(cases.map(c => c.date))].sort();
  return [dates[0], dates[dates.length - 1]];
}

export function getAllRegions(cases) {
  return cases?.length ? [...new Set(cases.map(c => c.region))].sort() : [];
}

let _cacheKey = '';
let _cacheResult = null;

export function filterCases(cases, state) {
  if (!cases?.length) return [];
  const sel = state.selectedRegions ? [...state.selectedRegions].sort().join(',') : '';
  const key = `${cases.length}|${state.animatingDate || ''}|${(state.timeRange || []).join(',')}|${sel}`;
  if (key === _cacheKey && _cacheResult !== null) return _cacheResult;

  _cacheKey = key;
  let res = cases;
  if (state.animatingDate) {
    res = res.filter(c => c.date === state.animatingDate);
  } else if (state.timeRange?.length === 2) {
    res = res.filter(c => c.date >= state.timeRange[0] && c.date <= state.timeRange[1]);
  }
  if (state.selectedRegions?.length) {
    const selSet = new Set(state.selectedRegions);
    res = res.filter(c => selSet.has(c.region));
  }
  _cacheResult = res;
  return res;
}

export function aggregateByRegion(cases) {
  const byRegion = {};
  for (const c of cases) {
    (byRegion[c.region] ||= []).push({ ...c });
  }
  for (const list of Object.values(byRegion)) {
    list.sort((a, b) => a.date.localeCompare(b.date));
  }
  return byRegion;
}

export function summarizeByRegion(cases) {
  const summary = {};
  for (const c of cases) {
    const s = (summary[c.region] ||= {
      region: c.region, country: c.country, province: c.province || '',
      totalConfirmed: 0, totalDeaths: 0, totalSuspected: 0, totalSuspectedDeaths: 0,
      dates: new Set(),
    });
    s.totalConfirmed += c.new_cases || 0;
    s.totalDeaths += c.new_deaths || 0;
    s.totalSuspected += c.suspected_cases || 0;
    s.totalSuspectedDeaths += c.suspected_deaths || 0;
    s.dates.add(c.date);
  }
  for (const s of Object.values(summary)) {
    s.dateCount = s.dates.size;
    delete s.dates;
  }
  return summary;
}

export function resolveAdm1(d, ugaMap) {
  return (d.country === 'UGA' && ugaMap?.[d.region]) || d.province || d.region;
}

export function summarizeByProvince(cases, ugaDistrictRegion) {
  const summary = {};
  for (const c of cases) {
    const adm1 = resolveAdm1(c, ugaDistrictRegion);
    const s = (summary[adm1] ||= {
      province: adm1, country: c.country,
      totalConfirmed: 0, totalDeaths: 0, totalSuspected: 0,
    });
    s.totalConfirmed += c.new_cases || 0;
    s.totalDeaths += c.new_deaths || 0;
    s.totalSuspected += c.suspected_cases || 0;
  }
  return summary;
}

export function stateKeysEqual(prev, next, keys) {
  if (!prev) return false;
  for (const k of keys) {
    const pv = prev[k], nv = next[k];
    if (pv === nv) continue;
    if (Array.isArray(pv) && Array.isArray(nv) && pv.length === nv.length) {
      if (pv.every((v, i) => v === nv[i])) continue;
    }
    return false;
  }
  return true;
}
