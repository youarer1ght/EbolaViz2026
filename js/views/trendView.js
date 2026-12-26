/**
 * View 02: Temporal Trajectory (Daily bars + 7-day MA + Cumulative + CFR)
 *          + Bottom Top-6 Province Stacked Area Chart.
 * Note: dataZoom uses slider-only (no wheel inside-zoom) so scroll-snap is unobstructed.
 */
import { setTimeRange } from '../actions.js';
import { filterCases, getTimeRange, stateKeysEqual, resolveAdm1 } from '../utils/dataLoader.js';
import { dailySeries, movingAverage, cumulative } from '../utils/analytics.js';
import { TABLEAU, THEME, TOOLTIP_BASE, REAL_DATA_CUTOFF, formatNumber, formatMonthDay, areaGradient } from '../utils/colors.js';

export function initTrend(dom, store, data) {
  const chart = echarts.init(dom);
  const stackDom = document.getElementById('chart-trend-stack');
  const stackChart = stackDom ? echarts.init(stackDom) : null;
  const fullTimeRange = getTimeRange(data.cases);
  let needsReset = true;

  function buildMainOption(state) {
    const filtered = filterCases(data.cases, { ...state, animatingDate: null });
    const daily = dailySeries(filtered);
    const ma7 = movingAverage(daily, 7, 'confirmed');
    const cum = cumulative(daily);

    const markLineData = [{
      xAxis: REAL_DATA_CUTOFF,
      lineStyle: { color: '#60a5fa', type: 'dashed', width: 1.4 },
      label: {
        show: true, formatter: '6/13 INSP 实测｜SEIR 外推', position: 'insideEndTop',
        color: '#93c5fd', fontSize: 10, backgroundColor: 'rgba(15,23,42,0.88)', padding: [3, 7], borderRadius: 4,
      },
    }];
    if (state.animatingDate) {
      markLineData.push({
        xAxis: state.animatingDate,
        lineStyle: { color: THEME.selection, type: 'solid', width: 2 },
        label: {
          show: true, formatter: state.animatingDate.slice(5), position: 'insideStartTop',
          color: '#070b14', fontSize: 10, fontWeight: 'bold', backgroundColor: THEME.selection, padding: [2, 5], borderRadius: 3,
        },
      });
    }

    const dz = [{
      type: 'slider', height: 22, bottom: 6, left: 56, right: 66,
      borderColor: THEME.border, backgroundColor: THEME.subBg,
      fillerColor: 'rgba(59,130,246,0.22)',
      handleStyle: { color: '#60a5fa', borderColor: '#93c5fd' },
      textStyle: { color: THEME.textSecondary, fontSize: 10 },
    }];
    if (needsReset) { dz[0].start = 0; dz[0].end = 100; needsReset = false; }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: '#64748b', type: 'dashed' } },
        formatter: params => {
          if (!params?.length) return '';
          const dateStr = params[0].value?.[0] || '';
          const phase = dateStr <= REAL_DATA_CUTOFF ? 'INSP 实测' : 'SEIR 外推';
          const rows = params.map(p => {
            const v = p.value?.[1];
            const txt = p.seriesName.includes('CFR') ? `${v}%` : formatNumber(v);
            return `<div style="display:flex;justify-content:space-between;gap:16px;">
              <span><span style="color:${p.color}">●</span> ${p.seriesName}</span>
              <b style="color:#f8fafc;">${txt}</b>
            </div>`;
          }).join('');
          return `<div style="min-width:175px;"><div style="font-weight:700;color:#f8fafc;margin-bottom:4px;">${dateStr} <span style="font-weight:400;color:#60a5fa;font-size:10px;">(${phase})</span></div>${rows}</div>`;
        },
      },
      grid: { top: 26, right: 66, bottom: 58, left: 56 },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 10, hideOverlap: true, formatter: formatMonthDay },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value', name: '每日新增',
          nameTextStyle: { color: THEME.textSecondary, fontSize: 10 },
          axisLabel: { color: THEME.textSecondary, fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v },
          splitLine: { lineStyle: { color: THEME.splitLine } },
        },
        {
          type: 'value', name: '累计确诊',
          nameTextStyle: { color: '#38bdf8', fontSize: 10 },
          axisLabel: { color: '#38bdf8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
          splitLine: { show: false },
        },
        {
          type: 'value', show: false, min: 0, max: 30,
        },
      ],
      dataZoom: dz,
      series: [
        {
          name: '每日新增', type: 'bar', yAxisIndex: 0, barMaxWidth: 10,
          data: daily.map(d => [d.date, d.confirmed]),
          itemStyle: { color: 'rgba(239, 68, 68, 0.58)', borderRadius: [3, 3, 0, 0] },
          markLine: { silent: true, symbol: 'none', data: markLineData },
          markArea: { silent: true, data: [[{ xAxis: REAL_DATA_CUTOFF, itemStyle: { color: 'rgba(59,130,246,0.06)' } }, { xAxis: fullTimeRange[1] }]] },
        },
        {
          name: '7日均线', type: 'line', yAxisIndex: 0, smooth: 0.3, symbol: 'none',
          data: ma7.map(d => [d.date, d.value]),
          lineStyle: { width: 2.5, color: '#f59e0b' }, itemStyle: { color: '#f59e0b' }, z: 8,
        },
        {
          name: '累计确诊', type: 'line', yAxisIndex: 1, smooth: 0.25, symbol: 'none',
          data: cum.map(d => [d.date, d.confirmed]),
          lineStyle: { width: 2, color: '#38bdf8' }, itemStyle: { color: '#38bdf8' },
          areaStyle: { color: areaGradient('rgba(56,189,248,0.12)', 'rgba(56,189,248,0.01)') }, z: 6,
        },
        {
          name: '运行 CFR (%)', type: 'line', yAxisIndex: 2, smooth: 0.3, symbol: 'none',
          data: cum.map(d => [d.date, d.cfr]),
          lineStyle: { width: 1.6, type: 'dashed', color: '#a855f7' }, itemStyle: { color: '#a855f7' }, z: 7,
        },
      ],
    };
  }

  function buildStackOption(state) {
    const filtered = filterCases(data.cases, { ...state, animatingDate: null });
    const provTotals = {};
    const provDaily = {};
    const datesSet = new Set();

    for (const c of filtered) {
      const prov = resolveAdm1(c, data.ugaDistrictRegion);
      const v = c.new_cases || 0;
      provTotals[prov] = (provTotals[prov] || 0) + v;
      (provDaily[prov] ||= {})[c.date] = ((provDaily[prov][c.date]) || 0) + v;
      datesSet.add(c.date);
    }
    const dates = [...datesSet].sort();
    const top6 = Object.entries(provTotals).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p);

    return {
      backgroundColor: 'transparent',
      tooltip: { ...TOOLTIP_BASE, trigger: 'axis' },
      legend: {
        top: 0, right: 12, itemWidth: 10, itemHeight: 8, itemGap: 10,
        textStyle: { color: THEME.textSecondary, fontSize: 10 },
      },
      grid: { top: 24, right: 18, bottom: 24, left: 56 },
      xAxis: {
        type: 'category', boundaryGap: false, data: dates,
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 9, formatter: v => v.slice(5) },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: THEME.textSecondary, fontSize: 9, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v },
        splitLine: { lineStyle: { color: THEME.splitLine } },
      },
      series: top6.map((prov, i) => ({
        name: prov, type: 'line', stack: 'provs', smooth: 0.3, symbol: 'none',
        lineStyle: { width: 1 },
        areaStyle: { opacity: 0.45 },
        itemStyle: { color: TABLEAU[i % TABLEAU.length] },
        data: dates.map(d => provDaily[prov]?.[d] || 0),
      })),
    };
  }

  let zoomTimer = null;
  chart.on('dataZoom', params => {
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => {
      const b = params.batch?.[0] || params;
      if (b?.startValue != null && b?.endValue != null) {
        const toIso = v => typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : v;
        store.dispatch(setTimeRange([toIso(b.startValue), toIso(b.endValue)]));
      }
    }, 250);
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions', '_resetId'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    if (state.timeRange[0] === fullTimeRange[0] && state.timeRange[1] === fullTimeRange[1]) needsReset = true;
    chart.setOption(buildMainOption(state), true);
    stackChart?.setOption(buildStackOption(state), true);
  }

  render(store.getState());

  return {
    render,
    resize: () => { chart.resize(); stackChart?.resize(); },
    destroy: () => { chart.dispose(); stackChart?.dispose(); },
  };
}
