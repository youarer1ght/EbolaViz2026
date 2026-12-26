/**
 * View 05 (Left): 3-Level Outbreak Hierarchy Sunburst (Country → Province → Health Zone).
 */
import { setSelectedRegions } from '../actions.js';
import { filterCases, stateKeysEqual } from '../utils/dataLoader.js';
import { hierarchy } from '../utils/analytics.js';
import { TABLEAU, THEME, TOOLTIP_BASE, formatNumber } from '../utils/colors.js';

export function initSunburst(dom, store, data) {
  const chart = echarts.init(dom);

  function buildOption(state) {
    const cases = filterCases(data.cases, { ...state, selectedRegions: [], highlightedRegions: [] });
    const tree = hierarchy(cases, data.demographics, data.ugaDistrictRegion);
    const selectedSet = new Set(state.selectedRegions);

    let colorIdx = 0;
    const styledTree = tree.map((country, ci) => ({
      ...country,
      itemStyle: { color: ci === 0 ? '#dc2626' : '#2563eb' },
      children: country.children.map(prov => {
        const pColor = TABLEAU[colorIdx++ % TABLEAU.length];
        // Keep top 12 zones per province + bundle tail into "其他" for clean readability
        const topZones = prov.children.slice(0, 12);
        const rest = prov.children.slice(12);
        const children = topZones.map(z => {
          const sel = selectedSet.has(z.name);
          return {
            ...z,
            itemStyle: {
              color: sel ? THEME.selection : pColor,
              opacity: selectedSet.size === 0 || sel ? 0.92 : 0.35,
              borderColor: sel ? '#fff' : '#0b101b',
              borderWidth: sel ? 2 : 0.8,
            },
          };
        });
        if (rest.length > 0) {
          children.push({
            name: `${prov.name} 其余(${rest.length}区)`,
            level: 'other',
            value: rest.reduce((s, z) => s + z.value, 0),
            deaths: rest.reduce((s, z) => s + z.deaths, 0),
            itemStyle: { color: pColor, opacity: 0.3 },
          });
        }
        return {
          ...prov,
          itemStyle: { color: pColor, borderColor: '#0b101b', borderWidth: 1.2 },
          children,
        };
      }),
    }));

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE, trigger: 'item',
        formatter: p => {
          if (!p.name) return '';
          const val = p.value || 0;
          const deaths = p.data?.deaths;
          const extra = deaths != null ? `<br/>死亡: <b>${formatNumber(deaths)}</b>` : '';
          return `<div style="line-height:1.6;">
            <b style="color:#f8fafc;">${p.name}</b><br/>
            确诊病例: <b style="color:#f87171;">${formatNumber(val)}</b>${extra}<br/>
            <span style="color:#60a5fa;font-size:10px;">点击扇区联动筛选对应区域</span>
          </div>`;
        },
      },
      series: [{
        id: 'outbreak-sunburst',
        type: 'sunburst',
        radius: ['14%', '92%'],
        sort: 'desc',
        nodeClick: false,
        emphasis: { focus: 'ancestor' },
        data: styledTree,
        label: {
          color: '#f8fafc',
          fontSize: 10,
          minAngle: 7,
          overflow: 'truncate',
        },
        levels: [
          {},
          { r0: '14%', r: '34%', label: { rotate: 'tangential', fontSize: 11, fontWeight: 'bold' } },
          { r0: '34%', r: '64%', label: { align: 'right', fontSize: 10 } },
          { r0: '64%', r: '92%', label: { position: 'outside', silent: false, fontSize: 9, color: THEME.textSecondary } },
        ],
      }],
    };
  }

  chart.on('click', params => {
    const d = params.data;
    if (!d) return;
    if (d.level === 'zone') {
      const next = new Set(store.getState().selectedRegions);
      next.has(d.name) ? next.delete(d.name) : next.add(d.name);
      store.dispatch(setSelectedRegions([...next]));
    } else if (d.level === 'province' && d.children) {
      const zones = d.children.filter(c => c.level === 'zone').map(c => c.name);
      if (!zones.length) return;
      const cur = new Set(store.getState().selectedRegions);
      const allIn = zones.every(z => cur.has(z));
      if (allIn) zones.forEach(z => cur.delete(z));
      else zones.forEach(z => cur.add(z));
      store.dispatch(setSelectedRegions([...cur]));
    }
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions'];
  let _last = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));
    chart.setOption(buildOption(state), true);
  }

  render(store.getState());

  return { render, resize: () => chart.resize(), destroy: () => chart.dispose() };
}
