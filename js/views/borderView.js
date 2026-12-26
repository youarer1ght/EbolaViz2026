/**
 * View 06: Cross-Border Spread (2D Map + 7 Border PoE Ripples + Animated Flight Arcs + Uganda Curve).
 */
import { setSelectedRegions } from '../actions.js';
import { filterCases, summarizeByRegion, stateKeysEqual } from '../utils/dataLoader.js';
import { dailySeries, cumulative } from '../utils/analytics.js';
import { THEME, TOOLTIP_BASE, REAL_DATA_CUTOFF, formatNumber, formatMonthDay, areaGradient } from '../utils/colors.js';

export function initBorder(dom, store, data) {
  const mapChart = echarts.init(dom);
  const trendDom = document.getElementById('chart-border-trend');
  const trendChart = trendDom ? echarts.init(trendDom) : null;
  const poeChipsEl = document.getElementById('poe-chips');

  if (data.geoOutbreak?.features) {
    echarts.registerMap('outbreak-region', data.geoOutbreak);
  }

  let activePoe = null;

  // Find nearest 3 health zones to a given [lon, lat] crossing
  function nearestZones(lon, lat, count = 3) {
    const entries = Object.entries(data.zoneCoords || {});
    return entries
      .map(([name, c]) => ({ name, dist: Math.hypot((c.lon || 0) - lon, (c.lat || 0) - lat) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, count)
      .map(x => x.name);
  }

  function selectPoe(poeName) {
    const poe = (data.borderPoE || []).find(p => p.name === poeName);
    if (!poe) return;
    if (activePoe === poeName) {
      activePoe = null;
      store.dispatch(setSelectedRegions([]));
    } else {
      activePoe = poeName;
      store.dispatch(setSelectedRegions(nearestZones(poe.lon, poe.lat, 3)));
    }
    updatePoeChips();
  }

  function updatePoeChips() {
    if (!poeChipsEl || poeChipsEl.innerHTML === undefined) return;
    poeChipsEl.innerHTML = (data.borderPoE || []).map(p =>
      `<button type="button" class="poe-chip${activePoe === p.name ? ' is-active' : ''}" data-poe="${p.name}">
        ${p.name} <span style="opacity:.65;font-size:.68rem;">(${p.country})</span>
      </button>`
    ).join('');
  }

  const onChipClick = (e) => {
    const btn = e.target?.closest?.('.poe-chip');
    if (btn?.dataset?.poe) selectPoe(btn.dataset.poe);
  };
  poeChipsEl?.addEventListener?.('click', onChipClick);
  updatePoeChips();

  function buildMapOption(state) {
    const cases = filterCases(data.cases, { ...state, selectedRegions: [], highlightedRegions: [] });
    const summary = summarizeByRegion(cases);
    const coords = data.zoneCoords || {};

    // Top 3 DRC epicenters with coordinates
    const drcTop = Object.values(summary)
      .filter(s => s.country === 'COD' && s.totalConfirmed > 0 && coords[s.region])
      .sort((a, b) => b.totalConfirmed - a.totalConfirmed)
      .slice(0, 3);

    // Uganda affected districts with coordinates (fallback to Kampala if coords missing)
    const ugaZones = Object.values(summary)
      .filter(s => s.country === 'UGA' && s.totalConfirmed > 0)
      .sort((a, b) => b.totalConfirmed - a.totalConfirmed)
      .slice(0, 6);

    const linesData = [];
    for (const src of drcTop) {
      const c1 = coords[src.region];
      for (const dst of ugaZones) {
        const c2 = coords[dst.region] || { lon: 32.58, lat: 0.32 };
        linesData.push({
          fromName: src.region,
          toName: dst.region,
          coords: [[c1.lon, c1.lat], [c2.lon, c2.lat]],
          value: dst.totalConfirmed,
        });
      }
    }

    const poeData = (data.borderPoE || []).map(p => ({
      name: p.name,
      value: [p.lon, p.lat, p.type || 'road', p.country],
      itemStyle: { color: activePoe === p.name ? '#fbbf24' : '#38bdf8' },
    }));

    const epicenterData = drcTop.map(s => ({
      name: s.region,
      value: [coords[s.region].lon, coords[s.region].lat, s.totalConfirmed],
      itemStyle: { color: '#ef4444' },
    }));

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'item',
        formatter: p => {
          if (p.seriesName === '跨境口岸') {
            return `<b style="color:#38bdf8;">口岸: ${p.name}</b><br/>类型: ${p.value[2]} | 国家: ${p.value[3]}<br/><span style="color:#fbbf24;font-size:10px;">点击高亮周边 3 个卫生区</span>`;
          }
          if (p.seriesName === '外溢路径') {
            return `<b>${p.data.fromName} → ${p.data.toName}</b><br/>目标区确诊: <b style="color:#f87171;">${formatNumber(p.data.value)}</b>`;
          }
          return `<b>${p.name}</b><br/>确诊: <b style="color:#f87171;">${formatNumber(p.value?.[2] || 0)}</b>`;
        },
      },
      geo: {
        map: 'outbreak-region',
        roam: false,
        zoom: 3.6,
        center: [30.6, 0.5],
        itemStyle: { areaColor: '#131f36', borderColor: '#2c4166', borderWidth: 0.9 },
        emphasis: { itemStyle: { areaColor: '#1c2d4d' }, label: { show: false } },
      },
      series: [
        {
          name: '外溢路径',
          type: 'lines',
          coordinateSystem: 'geo',
          zlevel: 2,
          effect: { show: true, period: 4, trailLength: 0.35, color: '#fbbf24', symbolSize: 5 },
          lineStyle: { color: 'rgba(245, 158, 11, 0.35)', width: 1.4, curveness: 0.24 },
          data: linesData,
        },
        {
          name: '跨境口岸',
          type: 'effectScatter',
          coordinateSystem: 'geo',
          zlevel: 3,
          rippleEffect: { brushType: 'stroke', scale: 3.2 },
          symbolSize: 9,
          label: {
            show: true, formatter: '{b}', position: 'right',
            fontSize: 10, color: '#bae6fd',
            backgroundColor: 'rgba(7,11,20,0.75)', padding: [1, 4], borderRadius: 3,
          },
          data: poeData,
        },
        {
          name: '核心疫源',
          type: 'effectScatter',
          coordinateSystem: 'geo',
          zlevel: 3,
          rippleEffect: { brushType: 'stroke', scale: 2.6 },
          symbolSize: 11,
          label: { show: true, formatter: '{b}', position: 'left', fontSize: 10, color: '#fca5a5', fontWeight: 'bold' },
          data: epicenterData,
        },
      ],
    };
  }

  function buildUgandaTrendOption(state) {
    const ugaCases = filterCases(data.cases, { ...state, animatingDate: null, selectedRegions: [] })
      .filter(c => c.country === 'UGA');
    const daily = dailySeries(ugaCases);
    const cum = cumulative(daily);

    return {
      backgroundColor: 'transparent',
      tooltip: { ...TOOLTIP_BASE, trigger: 'axis' },
      legend: {
        top: 0, right: 12, itemWidth: 10, itemHeight: 8,
        textStyle: { color: THEME.textSecondary, fontSize: 10 },
      },
      grid: { top: 28, right: 48, bottom: 26, left: 46 },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 9, hideOverlap: true, formatter: formatMonthDay },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value', name: '日增', nameTextStyle: { color: THEME.textSecondary, fontSize: 9 },
          axisLabel: { color: THEME.textSecondary, fontSize: 9 },
          splitLine: { lineStyle: { color: THEME.splitLine } },
        },
        {
          type: 'value', name: '累计', nameTextStyle: { color: '#38bdf8', fontSize: 9 },
          axisLabel: { color: '#38bdf8', fontSize: 9 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '乌干达日增', type: 'bar', yAxisIndex: 0, barMaxWidth: 8,
          data: daily.map(d => [d.date, d.confirmed]),
          itemStyle: { color: 'rgba(245, 158, 11, 0.72)', borderRadius: [2, 2, 0, 0] },
          markLine: {
            silent: true, symbol: 'none',
            data: [{ xAxis: REAL_DATA_CUTOFF, lineStyle: { color: '#60a5fa', type: 'dashed', width: 1 }, label: { show: false } }],
          },
        },
        {
          name: '乌干达累计', type: 'line', yAxisIndex: 1, smooth: 0.25, symbol: 'none',
          data: cum.map(d => [d.date, d.confirmed]),
          lineStyle: { width: 2, color: '#38bdf8' }, itemStyle: { color: '#38bdf8' },
          areaStyle: { color: areaGradient('rgba(56,189,248,0.16)', 'rgba(56,189,248,0.01)') },
        },
      ],
    };
  }

  mapChart.on('click', params => {
    if (params.seriesName === '跨境口岸' && params.name) selectPoe(params.name);
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    if (!state.selectedRegions.length) { activePoe = null; updatePoeChips(); }
    mapChart.setOption(buildMapOption(state), true);
    trendChart?.setOption(buildUgandaTrendOption(state), true);
  }

  render(store.getState());

  return {
    render,
    resize: () => { mapChart.resize(); trendChart?.resize(); },
    destroy: () => {
      poeChipsEl?.removeEventListener?.('click', onChipClick);
      mapChart.dispose();
      trendChart?.dispose();
    },
  };
}
