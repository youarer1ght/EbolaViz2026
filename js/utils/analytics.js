/**
 * Pure analytical helpers for temporal, policy-impact, regression, and hierarchy views.
 */
import { resolveAdm1 } from './dataLoader.js';

/** Aggregate case records into sorted daily totals. */
export function dailySeries(cases) {
  if (!cases?.length) return [];
  const map = new Map();
  for (const c of cases) {
    let row = map.get(c.date);
    if (!row) {
      row = { date: c.date, confirmed: 0, deaths: 0, suspected: 0 };
      map.set(c.date, row);
    }
    row.confirmed += c.new_cases || 0;
    row.deaths    += c.new_deaths || 0;
    row.suspected += c.suspected_cases || 0;
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Trailing k-day moving average on a numeric field (default 'confirmed'). */
export function movingAverage(series, k = 7, field = 'confirmed') {
  if (!series?.length) return [];
  let sum = 0;
  return series.map((item, i) => {
    sum += item[field] || 0;
    if (i >= k) sum -= series[i - k][field] || 0;
    const count = Math.min(i + 1, k);
    return { date: item.date, value: Number((sum / count).toFixed(1)) };
  });
}

/** Cumulative confirmed cases, deaths, and running CFR (%) over dailySeries. */
export function cumulative(series) {
  if (!series?.length) return [];
  let confirmed = 0, deaths = 0;
  return series.map(item => {
    confirmed += item.confirmed || 0;
    deaths += item.deaths || 0;
    const cfr = confirmed > 0 ? Number((deaths / confirmed * 100).toFixed(2)) : 0;
    return { date: item.date, confirmed, deaths, cfr };
  });
}

/**
 * Compare confirmed cases in the w days before vs w days after a policy date.
 * Returns { before, after, changePct }.
 */
export function policyImpact(series, policyDate, w = 7) {
  if (!series?.length || !policyDate) return { before: 0, after: 0, changePct: 0 };
  const targetMs = new Date(policyDate).getTime();
  const dayMs = 86400000;
  let before = 0, after = 0;
  for (const d of series) {
    const diff = Math.round((new Date(d.date).getTime() - targetMs) / dayMs);
    if (diff >= -w && diff < 0) before += d.confirmed || 0;
    else if (diff > 0 && diff <= w) after += d.confirmed || 0;
  }
  const changePct = before > 0
    ? Number(((after - before) / before * 100).toFixed(1))
    : (after > 0 ? 100 : 0);
  return { before, after, changePct };
}

/** Ordinary least-squares linear fit on [[x, y], ...]. Returns { slope, intercept, r2 }. */
export function linearFit(points) {
  const valid = (points || []).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const n = valid.length;
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };

  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (const [x, y] of valid) {
    sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y;
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-12) return { slope: 0, intercept: sy / n, r2: 0 };

  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const meanY = sy / n;
  let ssTot = 0, ssRes = 0;
  for (const [x, y] of valid) {
    ssTot += (y - meanY) ** 2;
    ssRes += (y - (slope * x + intercept)) ** 2;
  }
  const r2 = ssTot > 0 ? Number(Math.max(0, 1 - ssRes / ssTot).toFixed(3)) : 0;
  return { slope, intercept, r2 };
}

/** Pearson correlation coefficient r in [-1, 1]. */
export function pearsonR(xs, ys) {
  const n = Math.min(xs?.length || 0, ys?.length || 0);
  if (n < 2) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx, b = ys[i] - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  return dx > 0 && dy > 0 ? Number((num / Math.sqrt(dx * dy)).toFixed(2)) : 0;
}

/**
 * Build Country → Province → Health Zone hierarchy for Sunburst view.
 */
export function hierarchy(cases, demographics, ugaMap) {
  if (!cases?.length) return [];
  const demoByRegion = new Map((demographics || []).map(d => [d.region, d]));
  const tree = new Map();

  for (const c of cases) {
    const val = c.new_cases || 0;
    if (val <= 0) continue;
    const countryCode = c.country || 'COD';
    const countryName = countryCode === 'UGA' ? '乌干达 (UGA)' : '刚果(金) (DRC)';
    const demo = demoByRegion.get(c.region) || c;
    const prov = resolveAdm1({ ...demo, country: countryCode, region: c.region }, ugaMap);

    if (!tree.has(countryName)) tree.set(countryName, new Map());
    const provMap = tree.get(countryName);
    if (!provMap.has(prov)) provMap.set(prov, new Map());
    const zoneMap = provMap.get(prov);
    const cur = zoneMap.get(c.region) || { confirmed: 0, deaths: 0 };
    cur.confirmed += val;
    cur.deaths += c.new_deaths || 0;
    zoneMap.set(c.region, cur);
  }

  return [...tree.entries()].map(([countryName, provMap]) => ({
    name: countryName,
    level: 'country',
    children: [...provMap.entries()].map(([provName, zoneMap]) => ({
      name: provName,
      level: 'province',
      children: [...zoneMap.entries()]
        .map(([zoneName, stats]) => ({
          name: zoneName,
          level: 'zone',
          value: stats.confirmed,
          deaths: stats.deaths,
        }))
        .sort((a, b) => b.value - a.value),
    })).sort((a, b) =>
      b.children.reduce((s, z) => s + z.value, 0) - a.children.reduce((s, z) => s + z.value, 0)
    ),
  }));
}
