/**
 * View 05 (Right): 2×3 Executive KPI Grid + Top-15 CFR Horizontal Ranking Bar Chart.
 */
import { setSelectedRegions } from '../actions.js';
import { filterCases, summarizeByRegion, stateKeysEqual } from '../utils/dataLoader.js';
import { THEME, TOOLTIP_BASE, formatNumber } from '../utils/colors.js';

function cfrColor(cfr) {
  const t = Math.min(1, Math.max(0, cfr / 20));
  const lerp = (a, b, k) => Math.round(a + (b - a) * k);
  return t < 0.5
    ? `rgb(${lerp(34, 245, t * 2)},${lerp(197, 158, t * 2)},${lerp(94, 11, t * 2)})`
    : `rgb(${lerp(245, 239, (t - 0.5) * 2)},${lerp(158, 68, (t - 0.5) * 2)},${lerp(11, 68, (t - 0.5) * 2)})`;
}

export function initRanking(dom, store, data) {
  dom.innerHTML = `<div id="ranking-kpis" class="rk-kpis"></div><div id="ranking-bars" style="flex:1;min-height:0;"></div>`;
  dom.style.display = 'flex';
  dom.style.flexDirection = 'column';

  const kpisDom = dom.querySelector('#ranking-kpis');
  const barChart = echarts.init(dom.querySelector('#ranking-bars'));

  function renderKpis(state, summary) {
    const rows = Object.values(summary);
    let confirmed = 0, deaths = 0, suspected = 0;
    for (const s of rows) { confirmed += s.totalConfirmed; deaths += s.totalDeaths; suspected += s.totalSuspected; }
    const cfr = confirmed > 0 ? (deaths / confirmed * 100).toFixed(1) : '0.0';

    const items = [
      ['c-red',    '累计确诊', formatNumber(confirmed)],
      ['c-orange', '累计死亡', formatNumber(deaths)],
      ['c-amber',  '病死率 CFR', `${cfr}%`],
      ['c-blue',   '含疑似总数', formatNumber(confirmed + suspected)],
      ['c-green',  '受累卫生区', `${rows.filter(r => r.totalConfirmed > 0).length} 区`],
      ['c-purple', '对照政策', state.selectedPolicyIds.length ? `${state.selectedPolicyIds.length} 项` : '未选'],
    ];
    kpisDom.innerHTML = items.map(([cls, lbl, val]) =>
      `<div class="rk-card ${cls}"><span class="rk-lbl">${lbl}</span><span class="rk-val">${val}</span></div>`
    ).join('');
  }

  function buildBarOption(state, summary) {
    const selectedSet = new Set(state.selectedRegions);
    const barData = Object.values(summary)
      .filter(r => r.totalConfirmed > 0)
      .sort((a, b) => b.totalConfirmed - a.totalConfirmed)
      .slice(0, 15)
      .map(r => {
        const rCFR = r.totalDeaths / r.totalConfirmed * 100;
        const sel = selectedSet.has(r.region);
        return {
          name: r.region, value: r.totalConfirmed, deaths: r.totalDeaths, cfr: rCFR,
          itemStyle: {
            color: sel ? THEME.selection : cfrColor(rCFR),
            borderColor: sel ? '#fff' : 'transparent',
            borderWidth: sel ? 1.5 : 0,
            borderRadius: [0, 4, 4, 0],
          },
          label: {
            show: true, position: 'right', formatter: p => formatNumber(p.value),
            fontSize: 10, fontWeight: sel ? 'bold' : 'normal', color: sel ? '#fde68a' : THEME.textSecondary,
          },
        };
      });

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(148,163,184,0.08)' } },
        formatter: p => {
          const d = p?.[0]?.data;
          if (!d) return '';
          return `<div style="line-height:1.6;">
            <b style="color:#f8fafc;">${d.name}</b><br/>
            确诊: <b style="color:#f87171;">${formatNumber(d.value)}</b> | 死亡: <b>${formatNumber(d.deaths)}</b> | CFR: <b style="color:${cfrColor(d.cfr)};">${d.cfr.toFixed(1)}%</b><br/>
            <span style="color:#60a5fa;font-size:10px;">点击条形联动选中/取消</span>
          </div>`;
        },
      },
      grid: { top: 6, right: 54, bottom: 22, left: 96 },
      xAxis: {
        type: 'value',
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
        splitLine: { lineStyle: { color: THEME.splitLine } },
      },
      yAxis: {
        type: 'category', inverse: true, data: barData.map(d => d.name),
        axisLabel: { color: THEME.textPrimary, fontSize: 10, width: 88, overflow: 'truncate' },
        axisTick: { show: false }, axisLine: { lineStyle: { color: THEME.axisLine } },
      },
      series: [{ type: 'bar', data: barData, barMaxWidth: 15 }],
    };
  }

  barChart.on('click', params => {
    if (params.componentType !== 'series' || !params.name) return;
    const next = new Set(store.getState().selectedRegions);
    next.has(params.name) ? next.delete(params.name) : next.add(params.name);
    store.dispatch(setSelectedRegions([...next]));
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions', 'selectedPolicyIds'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    const summary = summarizeByRegion(filterCases(data.cases, state));
    renderKpis(state, summary);
    barChart.setOption(buildBarOption(state, summary), true);
  }

  render(store.getState());

  return { render, resize: () => barChart.resize(), destroy: () => { barChart.dispose(); dom.innerHTML = ''; } };
}
