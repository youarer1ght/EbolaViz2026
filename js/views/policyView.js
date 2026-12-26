/**
 * View 03: Policy Intervention Swimlane + Before/After 7-Day Impact Cards.
 */
import { setSelectedPolicyIds } from '../actions.js';
import { filterCases, getTimeRange, stateKeysEqual } from '../utils/dataLoader.js';
import { dailySeries, policyImpact } from '../utils/analytics.js';
import { POLICY, POLICY_META, THEME, TOOLTIP_BASE, REAL_DATA_CUTOFF, formatNumber, formatMonthDay, areaGradient } from '../utils/colors.js';

const LANE_LABELS = ['医疗响应', '跨境监测', '国际援助', '疫苗接种', '封控措施'];
const MARK_POSITIONS = ['insideEndTop', 'insideMiddleTop', 'insideStartTop'];

export function initPolicy(dom, store, data) {
  const chart = echarts.init(dom);
  const impactEl = document.getElementById('policy-impact-grid');
  const fullTimeRange = getTimeRange(data.cases);

  const onImpactClick = (e) => {
    const card = e.target?.closest?.('.impact-card');
    const id = card?.dataset?.pid;
    if (!id) return;
    const cur = store.getState().selectedPolicyIds;
    store.dispatch(setSelectedPolicyIds(cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]));
  };
  impactEl?.addEventListener?.('click', onImpactClick);

  function renderImpactCards(state, daily, visiblePolicies) {
    if (!impactEl || impactEl.innerHTML === undefined) return;
    const allById = new Map((data.policies || []).map(p => [p.id, p]));
    const selected = state.selectedPolicyIds.map(id => allById.get(id)).filter(Boolean);

    // Pick selected policies, or top 4 policies within case date range with largest 7-day activity
    let cards = selected.slice(0, 4);
    if (cards.length === 0) {
      cards = visiblePolicies
        .map(p => ({ p, imp: policyImpact(daily, p.date, 7) }))
        .filter(x => x.imp.before > 0 || x.imp.after > 0)
        .sort((a, b) => Math.abs(b.imp.after - b.imp.before) - Math.abs(a.imp.after - a.imp.before))
        .slice(0, 4)
        .map(x => x.p);
      if (cards.length < 4) {
        for (const p of visiblePolicies) {
          if (cards.length >= 4) break;
          if (!cards.includes(p)) cards.push(p);
        }
      }
    }

    impactEl.innerHTML = cards.map(p => {
      const meta = POLICY_META[p.type] || { label: p.type, color: '#94a3b8' };
      const imp = policyImpact(daily, p.date, 7);
      const isDown = imp.changePct <= 0;
      const sign = imp.changePct > 0 ? '+' : '';
      const sel = state.selectedPolicyIds.includes(p.id);
      return `<article class="impact-card${sel ? ' is-selected' : ''}" data-pid="${p.id}" style="border-left-color:${meta.color}">
        <div class="ic-top">
          <span class="ic-badge" style="background:${meta.color}">${meta.label}</span>
          <span>${p.date}</span>
        </div>
        <div class="ic-title" title="${p.title}">${p.title}</div>
        <div class="ic-metrics">
          <span>前7日 <b>${formatNumber(imp.before)}</b> → 后7日 <b>${formatNumber(imp.after)}</b></span>
          <span class="ic-delta ${isDown ? 'is-down' : 'is-up'}">${sign}${imp.changePct}%</span>
        </div>
      </article>`;
    }).join('');
  }

  function buildOption(state) {
    let policies = data.policies || [];
    if (state.timeRange?.length === 2) {
      policies = policies.filter(p => p.date >= state.timeRange[0] && p.date <= state.timeRange[1]);
    }
    if (state.selectedRegions.length) {
      policies = policies.filter(p => state.selectedRegions.includes(p.region));
    }

    const bgCases = filterCases(data.cases, { ...state, animatingDate: null, selectedRegions: [] });
    const daily = dailySeries(bgCases);
    const dailyMap = Object.fromEntries(daily.map(d => [d.date, d.confirmed]));
    const caseLine = daily.map(d => [d.date, d.confirmed]);

    renderImpactCards(state, daily, policies);

    const slots = {};
    const markerData = policies.map((p, i) => {
      const meta = POLICY_META[p.type] || { label: p.type, lane: 0, color: '#94a3b8' };
      const k = `${p.date}|${meta.lane}`;
      const idx = slots[k] || 0;
      slots[k] = idx + 1;
      const jitter = idx === 0 ? 0 : (idx % 2 ? 0.16 : -0.16) * Math.ceil(idx / 2);
      const sel = state.selectedPolicyIds.includes(p.id);

      return {
        name: p.title,
        value: [p.date, meta.lane + jitter, p.id, p.type, p.description, p.source, dailyMap[p.date] || 0],
        symbolSize: sel ? 18 : 13,
        itemStyle: {
          color: POLICY[p.type] || meta.color,
          borderColor: sel ? '#fff' : 'rgba(7,11,20,0.9)',
          borderWidth: sel ? 2.5 : 1.2,
        },
        policyIndex: i,
      };
    });

    const byId = new Map((data.policies || []).map(p => [p.id, p]));
    const markLines = [{
      xAxis: REAL_DATA_CUTOFF,
      lineStyle: { color: '#60a5fa', type: 'dashed', width: 1.3 },
      label: {
        show: true, formatter: '6/13 实测｜SEIR', position: 'insideEndTop',
        color: '#93c5fd', fontSize: 10, backgroundColor: 'rgba(15,23,42,0.88)', padding: [2, 6], borderRadius: 3,
      },
    }];
    if (state.animatingDate) {
      markLines.push({ xAxis: state.animatingDate, lineStyle: { color: THEME.selection, type: 'solid', width: 2 }, label: { show: false } });
    }

    const sortedSel = [...state.selectedPolicyIds].map(id => byId.get(id)).filter(Boolean)
      .sort((a, b) => a.date.localeCompare(b.date));
    let cluster = 0, prevDate = null;
    for (const p of sortedSel) {
      if (prevDate && (new Date(p.date) - new Date(prevDate)) / 864e5 > 2) cluster = 0;
      markLines.push({
        xAxis: p.date,
        label: {
          show: true, formatter: p.title, fontSize: 10, width: 110, overflow: 'break',
          position: MARK_POSITIONS[cluster++ % 3],
          color: THEME.textStrong, backgroundColor: 'rgba(15,23,42,0.92)',
          borderColor: POLICY[p.type] || '#94a3b8', borderWidth: 1, padding: [3, 6], borderRadius: 4,
        },
        lineStyle: { color: POLICY[p.type] || '#94a3b8', type: 'dashed', width: 1.4 },
      });
      prevDate = p.date;
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'item',
        formatter: params => {
          if (params.seriesType !== 'scatter') return `${params.value[0]}<br/>当日新增: <b>${formatNumber(params.value[1])}</b>`;
          const v = params.value || [];
          const meta = POLICY_META[v[3]] || { label: v[3], color: '#94a3b8' };
          return `<div style="max-width:280px;white-space:normal;line-height:1.55;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
              <span style="padding:1px 6px;border-radius:4px;font-size:10px;background:${meta.color};color:#070b14;font-weight:bold;">${meta.label}</span>
              <b style="color:#f8fafc;">${v[0]}</b>
            </div>
            <div style="font-weight:600;color:#f8fafc;margin-bottom:3px;">${params.name}</div>
            <div style="color:#cbd5e1;font-size:11px;margin-bottom:4px;">${v[4] || ''}</div>
            <div style="color:#8b9bb4;font-size:10px;">来源: ${v[5] || '-'} | 当日新增: ${formatNumber(v[6] || 0)}</div>
          </div>`;
        },
      },
      grid: { top: 34, right: 56, bottom: 32, left: 74 },
      xAxis: {
        type: 'time', splitNumber: 7,
        axisLine: { lineStyle: { color: THEME.axisLine } },
        axisLabel: { color: THEME.textSecondary, fontSize: 10, hideOverlap: true, formatter: formatMonthDay },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value', min: -0.6, max: 4.6, interval: 1,
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: THEME.textSecondary, fontSize: 11, formatter: v => LANE_LABELS[Math.round(v)] || '' },
          splitLine: { lineStyle: { color: THEME.splitLine, type: 'dashed' } },
        },
        {
          type: 'value', name: '每日病例', nameTextStyle: { color: '#60a5fa', fontSize: 10 },
          axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false },
          axisLabel: { color: '#64748b', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v },
        },
      ],
      series: [
        {
          name: '每日病例趋势', type: 'line', yAxisIndex: 1, data: caseLine, smooth: 0.25, symbol: 'none', z: 1, silent: true,
          lineStyle: { color: 'rgba(59,130,246,0.52)', width: 1.8 },
          areaStyle: { color: areaGradient('rgba(59,130,246,0.18)', 'rgba(59,130,246,0.01)') },
          markArea: { silent: true, data: [[{ xAxis: REAL_DATA_CUTOFF, itemStyle: { color: 'rgba(59,130,246,0.05)' } }, { xAxis: fullTimeRange[1] }]] },
        },
        {
          name: '政策/事件节点', type: 'scatter', yAxisIndex: 0, data: markerData, z: 10,
          markLine: { silent: true, symbol: 'none', data: markLines },
        },
      ],
    };
  }

  chart.on('click', params => {
    const id = params.seriesType === 'scatter' ? params.data?.value?.[2] : null;
    if (!id) return;
    const cur = store.getState().selectedPolicyIds;
    store.dispatch(setSelectedPolicyIds(cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]));
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions', 'selectedPolicyIds'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    chart.setOption(buildOption(state), true);
  }

  render(store.getState());

  return {
    render,
    resize: () => chart.resize(),
    destroy: () => { impactEl?.removeEventListener?.('click', onImpactClick); chart.dispose(); },
  };
}
