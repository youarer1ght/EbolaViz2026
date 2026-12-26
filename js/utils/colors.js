/**
 * Shared Dark CDC Theme Tokens, Color Palettes & Chart Helpers.
 */

export const CHOROPLETH_SCALE = [
  '#243652', '#47435c', '#7c3f36', '#b54524', '#d9481e', '#ef3030', '#ff1f4b',
];

export const TABLEAU = [
  '#38bdf8', '#fb923c', '#f43f5e', '#2dd4bf', '#4ade80',
  '#facc15', '#c084fc', '#fb7185', '#a78bfa', '#94a3b8',
];

export const POLICY_META = {
  lockdown:        { label: '封控措施', lane: 4, color: '#d32f2f' },
  vaccination:     { label: '疫苗接种', lane: 3, color: '#22c55e' },
  aid:             { label: '国际援助', lane: 2, color: '#38bdf8' },
  surveillance:    { label: '跨境监测', lane: 1, color: '#f59e0b' },
  health_response: { label: '医疗响应', lane: 0, color: '#a855f7' },
};

export const POLICY = Object.fromEntries(
  Object.entries(POLICY_META).map(([k, v]) => [k, v.color])
);

export const REAL_DATA_CUTOFF = '2026-06-13';

export const THEME = {
  subBg:         '#1a2438',
  border:        '#233047',
  borderStrong:  '#354768',
  textStrong:    '#f1f5fb',
  textPrimary:   '#cbd5e1',
  textSecondary: '#8b9bb4',
  splitLine:     'rgba(148, 163, 184, 0.12)',
  axisLine:      '#334155',
  tooltipBg:     'rgba(15, 23, 42, 0.96)',
  tooltipBorder: '#3b4d6b',
  accent:        '#3b82f6',
  selection:     '#f59e0b',
};

export const TOOLTIP_BASE = {
  confine: true,
  backgroundColor: THEME.tooltipBg,
  borderColor: THEME.tooltipBorder,
  textStyle: { color: THEME.textPrimary, fontSize: 11 },
};

const _numFmt = new Intl.NumberFormat('zh-CN');
export function formatNumber(n) {
  return n == null || Number.isNaN(n) ? '0' : _numFmt.format(Math.round(n));
}

export function formatMonthDay(val) {
  const d = new Date(val);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function areaGradient(topColor, bottomColor) {
  return {
    type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
    colorStops: [{ offset: 0, color: topColor }, { offset: 1, color: bottomColor }],
  };
}

const regionColorMap = {};
let colorIdx = 0;

export function getRegionColor(region) {
  if (!regionColorMap[region]) {
    regionColorMap[region] = TABLEAU[colorIdx++ % TABLEAU.length];
  }
  return regionColorMap[region];
}
