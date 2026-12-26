/**
 * View 04: 6×6 Pearson Correlation Matrix (Left) + Click-Linked Pairwise Bubble Scatter (Right).
 * Replaces the unprincipled parallel coordinates plot with honest pairwise statistical exploration.
 */
import { setSelectedRegions } from '../actions.js';
import { filterCases, summarizeByRegion, stateKeysEqual, resolveAdm1 } from '../utils/dataLoader.js';
import { linearFit, pearsonR } from '../utils/analytics.js';
import { TABLEAU, THEME, TOOLTIP_BASE, formatNumber } from '../utils/colors.js';

export const FACTOR_METRICS = [
  { key: 'density', label: '人口密度', unit: '人/km²', clampP95: true },
  { key: 'urban',   label: '城镇化率', unit: '%',      clampP95: false },
  { key: 'docs',    label: '医生/10万', unit: '人/10万', clampP95: false },
  { key: 'beds',    label: '床位/万人', unit: '张/万人', clampP95: true },
  { key: 'cases',   label: '确诊数',   unit: '例',     clampP95: false },
  { key: 'cfr',     label: '病死率',   unit: '%',      clampP95: false },
];

function capValue(arr, useP95) {
  if (!arr.length) return 10;
  if (!useP95) return Math.max(1, ...arr);
  const sorted = [...arr].sort((a, b) => a - b);
  return Math.max(5, Math.ceil(sorted[Math.floor(sorted.length * 0.95)] * 1.15));
}

export function initFactors(dom, store, data) {
  const corrChart = echarts.init(dom);
  const scatterDom = document.getElementById('chart-scatter');
  const scatterChart = scatterDom ? echarts.init(scatterDom) : null;
  const pairTitleEl = document.getElementById('scatter-pair-title');

  const demoByRegion = new Map((data.demographics || []).map(d => [d.region, d]));
  const provColorMap = {};
  let nextIdx = 0;
  const provColor = (p) => (provColorMap[p] ||= TABLEAU[nextIdx++ % TABLEAU.length]);

  // Default pair: Confirmed Cases vs CFR (r = +0.40 — strongest outbreak burden signal)
  let activePair = { xIdx: 4, yIdx: 5 };
  let cachedRows = [];
  let cachedMatrix = [];

  function computeRows(state) {
    const summary = summarizeByRegion(filterCases(data.cases, { ...state, selectedRegions: [], highlightedRegions: [] }));
    return Object.values(summary)
      .filter(s => s.totalConfirmed > 0)
      .map(s => {
        const d = demoByRegion.get(s.region) || {};
        const prov = resolveAdm1({ ...d, country: s.country, region: s.region }, data.ugaDistrictRegion);
        return {
          region: s.region,
          prov,
          density: d.population_density || 0,
          urban:   d.urban_pct || 0,
          docs:    d.doctors_per_100k || 0,
          beds:    d.beds_per_10k || 0,
          cases:   s.totalConfirmed,
          deaths:  s.totalDeaths,
          cfr:     Number((s.totalDeaths / s.totalConfirmed * 100).toFixed(1)),
        };
      });
  }

  function buildCorrOption(rows) {
    const labels = FACTOR_METRICS.map(m => m.label);
    const cols = FACTOR_METRICS.map(m => rows.map(r => r[m.key]));
    const cellData = [];
    cachedMatrix = Array.from({ length: 6 }, () => Array(6).fill(0));

    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        const r = i === j ? 1 : pearsonR(cols[i], cols[j]);
        cachedMatrix[i][j] = r;
        const isSelected = (i === activePair.xIdx && j === activePair.yIdx) || (i === activePair.yIdx && j === activePair.xIdx);
        cellData.push({
          value: [i, j, r],
          itemStyle: isSelected && i !== j
            ? { borderColor: '#fbbf24', borderWidth: 2.5, shadowBlur: 10, shadowColor: 'rgba(251,191,36,0.5)' }
            : { borderColor: '#0b101b', borderWidth: 1.5 },
        });
      }
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'item',
        formatter: p => {
          const [i, j, r] = p.value;
          const mx = FACTOR_METRICS[i], my = FACTOR_METRICS[j];
          const strength = Math.abs(r) >= 0.6 ? '强相关' : Math.abs(r) >= 0.3 ? '中等相关' : '弱/无显著相关';
          const dir = r > 0 ? '正相关' : r < 0 ? '负相关' : '';
          return `<div style="line-height:1.6;">
            <b style="color:#f8fafc;">${mx.label} × ${my.label}</b><br/>
            Pearson r = <b style="color:${r >= 0 ? '#f87171' : '#60a5fa'};">${r > 0 ? '+' : ''}${r.toFixed(2)}</b> (${i === j ? '自相关' : `${strength} · ${dir}`})<br/>
            ${i !== j ? '<span style="color:#fbbf24;font-size:10px;">点击此格在右侧展开散点回归</span>' : ''}
          </div>`;
        },
      },
      grid: { top: 14, right: 20, bottom: 56, left: 72 },
      xAxis: {
        type: 'category', data: labels,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: THEME.textPrimary, fontSize: 11, interval: 0, rotate: 20 },
      },
      yAxis: {
        type: 'category', data: labels, inverse: true,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: THEME.textPrimary, fontSize: 11 },
      },
      visualMap: {
        min: -1, max: 1, calculable: false, orient: 'horizontal',
        left: 'center', bottom: 4, itemWidth: 12, itemHeight: 140,
        text: ['+1 正相关', '-1 负相关'],
        textStyle: { color: THEME.textSecondary, fontSize: 10 },
        inRange: {
          color: ['#1d4ed8', '#3b82f6', '#1e293b', '#dc2626', '#ef4444'],
        },
      },
      series: [{
        id: 'corr-heatmap',
        type: 'heatmap',
        data: cellData,
        label: {
          show: true,
          fontSize: 11,
          fontWeight: 700,
          color: '#f8fafc',
          formatter: p => {
            const v = p.value[2];
            return v === 1 ? '1.00' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
          },
        },
        emphasis: { itemStyle: { borderColor: '#ffffff', borderWidth: 2 } },
      }],
    };
  }

  function buildScatterOption(rows, state) {
    const mx = FACTOR_METRICS[activePair.xIdx];
    const my = FACTOR_METRICS[activePair.yIdx];
    const selectedSet = new Set(state.selectedRegions);

    const xCap = capValue(rows.map(r => r[mx.key]), mx.clampP95);
    const yCap = capValue(rows.map(r => r[my.key]), my.clampP95);
    const maxCases = Math.max(1, ...rows.map(r => r.cases));

    const pts = rows.map(r => [Math.min(r[mx.key], xCap), Math.min(r[my.key], yCap)]);
    const fit = linearFit(pts);
    const rVal = cachedMatrix[activePair.xIdx]?.[activePair.yIdx] ?? pearsonR(pts.map(p => p[0]), pts.map(p => p[1]));

    if (pairTitleEl) {
      pairTitleEl.textContent = `${mx.label} × ${my.label} 散点回归（r = ${rVal > 0 ? '+' : ''}${rVal.toFixed(2)} · R² = ${fit.r2.toFixed(3)} · 气泡大小=确诊数）`;
    }

    const xMin = 0, xMax = xCap;
    const trendData = [
      [xMin, Number(Math.max(0, fit.slope * xMin + fit.intercept).toFixed(2))],
      [xMax, Number(Math.max(0, fit.slope * xMax + fit.intercept).toFixed(2))],
    ];

    const scatterData = rows.map(r => {
      const sel = selectedSet.has(r.region);
      return {
        name: r.region,
        value: [Math.min(r[mx.key], xCap), Math.min(r[my.key], yCap), r[mx.key], r[my.key], r.cases, r.prov],
        symbolSize: 7 + 22 * Math.sqrt(r.cases / maxCases),
        itemStyle: {
          color: sel ? THEME.selection : provColor(r.prov),
          borderColor: sel ? '#ffffff' : 'rgba(7,11,20,0.85)',
          borderWidth: sel ? 2 : 0.8,
          opacity: selectedSet.size === 0 || sel ? 0.86 : 0.2,
        },
      };
    });

    const fmtAxis = v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'item',
        formatter: p => {
          const v = p.value;
          if (!p.name || !Array.isArray(v) || v.length < 6) return '';
          return `<div style="line-height:1.6;">
            <b style="color:#f8fafc;">${p.name}</b> <span style="color:#8b9bb4;font-size:10px;">${v[5]}</span><br/>
            ${mx.label}: <b>${formatNumber(v[2])}</b> ${mx.unit}<br/>
            ${my.label}: <b>${my.unit === '%' ? v[3] : formatNumber(v[3])}</b> ${my.unit}<br/>
            确诊病例: <b style="color:#f87171;">${formatNumber(v[4])}</b><br/>
            <span style="color:#60a5fa;font-size:10px;">点击气泡联动选中/取消该卫生区</span>
          </div>`;
        },
      },
      grid: { top: 24, right: 24, bottom: 44, left: 56 },
      xAxis: {
        type: 'value', min: 0, max: xCap,
        name: `${mx.label} (${mx.unit}${mx.clampP95 ? ', P95' : ''})`,
        nameLocation: 'middle', nameGap: 26,
        nameTextStyle: { color: THEME.textSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 10, formatter: fmtAxis },
        splitLine: { lineStyle: { color: THEME.splitLine } },
      },
      yAxis: {
        type: 'value', min: 0, max: yCap,
        name: `${my.label} (${my.unit})`,
        nameTextStyle: { color: THEME.textSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 10, formatter: fmtAxis },
        splitLine: { lineStyle: { color: THEME.splitLine } },
      },
      series: [
        { id: 'factor-scatter', type: 'scatter', data: scatterData, emphasis: { scale: 1.35 } },
        { id: 'factor-fit', type: 'line', symbol: 'none', silent: true, data: trendData, lineStyle: { color: '#60a5fa', width: 1.8, type: 'dashed' } },
      ],
    };
  }

  corrChart.on('click', params => {
    if (!Array.isArray(params.value) || params.value.length < 2) return;
    const [i, j] = params.value;
    if (i === j) return;
    activePair = { xIdx: i, yIdx: j };
    corrChart.setOption(buildCorrOption(cachedRows), true);
    scatterChart?.setOption(buildScatterOption(cachedRows, store.getState()), true);
  });

  scatterChart?.on('click', params => {
    if (params.seriesType !== 'scatter' || !params.name) return;
    const next = new Set(store.getState().selectedRegions);
    next.has(params.name) ? next.delete(params.name) : next.add(params.name);
    store.dispatch(setSelectedRegions([...next]));
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    cachedRows = computeRows(state);
    corrChart.setOption(buildCorrOption(cachedRows), true);
    scatterChart?.setOption(buildScatterOption(cachedRows, state), true);
  }

  render(store.getState());

  return {
    render,
    resize: () => { corrChart.resize(); scatterChart?.resize(); },
    destroy: () => { corrChart.dispose(); scatterChart?.dispose(); },
  };
}
