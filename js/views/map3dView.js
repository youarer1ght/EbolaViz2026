/**
 * View 01: Cohesive 3D Extruded Terrain Choropleth (ECharts-GL map3D).
 *
 * Improvements per user feedback:
 *   - No autoRotate & no notMerge rebuilds during playback → butter-smooth 60fps.
 *   - Removed cluttered bar3D needles; uses unified province terrain elevation + log-scale color.
 *   - Selection contrast: selected province(s) rise prominently (height 11.5) & glow,
 *     while unselected provinces drop flat (height 0.5) & dim.
 *   - Rich sidebar card showing live global or selected-province stats + child health zones.
 */
import { setSelectedRegions } from '../actions.js';
import { filterCases, summarizeByProvince, summarizeByRegion, stateKeysEqual, resolveAdm1 } from '../utils/dataLoader.js';
import { CHOROPLETH_SCALE, THEME, TOOLTIP_BASE, formatNumber } from '../utils/colors.js';

function choroplethColor(value, max) {
  if (!max || !value) return '#162136';
  const idx = Math.min(6, Math.floor((Math.log(value + 1) / Math.log(max + 1)) * 7));
  return CHOROPLETH_SCALE[Math.max(0, idx)];
}

export function initMap3D(dom, store, data) {
  const chart = echarts.init(dom);
  const hasGeo = Boolean(data.geoOutbreak?.features);
  if (hasGeo) echarts.registerMap('outbreak-region', data.geoOutbreak);

  const unlockBtn  = document.getElementById('btn-map-unlock');
  const legendEl   = document.getElementById('map3d-legend');
  const provListEl = document.getElementById('map3d-prov-list');
  const infoEl     = document.getElementById('map3d-selection-info');

  const BOX_WIDTH = 112;
  // Compute full GeoJSON bounding box + per-province centroids for smooth zoom-to-center
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  const provCentroid = {};
  if (hasGeo) {
    const visitCoords = (arr, acc) => {
      if (typeof arr[0] === 'number') {
        const [lon, lat] = arr;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        acc.sx += lon; acc.sy += lat; acc.n++;
      } else {
        for (const child of arr) visitCoords(child, acc);
      }
    };
    for (const f of data.geoOutbreak.features) {
      const name = f.properties.name || f.properties.shapeName;
      const acc = { sx: 0, sy: 0, n: 0 };
      if (f.geometry?.coordinates) visitCoords(f.geometry.coordinates, acc);
      if (acc.n > 0) provCentroid[name] = [acc.sx / acc.n, acc.sy / acc.n];
    }
  }

  const lonSpan = Math.max(1e-6, maxLon - minLon);
  const latSpan = Math.max(1e-6, maxLat - minLat);
  const midLon = (minLon + maxLon) / 2;
  const midLat = (minLat + maxLat) / 2;
  const boxDepth = BOX_WIDTH * (latSpan / lonSpan);

  // Default overview shifted slightly east so DRC+Uganda outbreak belt sits visually centered
  const DEFAULT_VIEW = { center: [12, 0, -2], distance: 78, alpha: 48, beta: 6 };

  function viewForProvince(provName) {
    const c = provCentroid[provName];
    if (!c) return DEFAULT_VIEW;
    const cx = Number((((c[0] - midLon) / lonSpan) * BOX_WIDTH).toFixed(2));
    const cz = Number((((midLat - c[1]) / latSpan) * boxDepth).toFixed(2));
    return { center: [cx, 3, cz], distance: 44, alpha: 42, beta: 6 };
  }

  // Province ↔ health zones lookup
  const provinceToZones = {};
  const zoneToProvince = {};
  for (const d of (data.demographics || [])) {
    const adm1 = resolveAdm1(d, data.ugaDistrictRegion);
    const list = (provinceToZones[adm1] ||= []);
    if (!list.includes(d.region)) list.push(d.region);
    zoneToProvince[d.region] = adm1;
  }

  let unlocked = false;
  let initialized = false;

  function applyControlMode() {
    if (unlockBtn) {
      unlockBtn.innerHTML = unlocked
        ? '<i data-lucide="unlock" class="ico"></i><span>自由探索中（点击锁定）</span>'
        : '<i data-lucide="lock" class="ico"></i><span>滚轮已锁（翻页优先）</span>';
      unlockBtn.classList?.toggle('is-unlocked', unlocked);
      globalThis.lucide?.createIcons?.();
    }
    if (!initialized) return;
    try {
      chart.setOption({
        series: [{
          id: 'map3d-terrain',
          viewControl: {
            zoomSensitivity: unlocked ? 1.2 : 0,
            rotateSensitivity: unlocked ? 1.2 : 0,
            panSensitivity: unlocked ? 1.0 : 0,
          },
        }],
      });
    } catch (_) {}
  }

  const onToggleUnlock = () => { unlocked = !unlocked; applyControlMode(); };
  unlockBtn?.addEventListener?.('click', onToggleUnlock);

  function toggleProvince(prov) {
    const zones = provinceToZones[prov] || [];
    if (!zones.length) return;
    const cur = new Set(store.getState().selectedRegions);
    const allIn = zones.every(z => cur.has(z));
    if (allIn) zones.forEach(z => cur.delete(z));
    else store.dispatch(setSelectedRegions([...zones])); // clean single-province focus
    if (allIn) store.dispatch(setSelectedRegions([...cur]));
  }

  const onProvClick = (e) => {
    const prov = e.target?.closest?.('.prov-item')?.dataset?.prov;
    if (prov) toggleProvince(prov);
  };
  provListEl?.addEventListener?.('click', onProvClick);

  const onInfoClick = (e) => {
    const clearBtn = e.target?.closest?.('[data-clear-sel]');
    if (clearBtn) {
      store.dispatch(setSelectedRegions([]));
      return;
    }
    const zoneBtn = e.target?.closest?.('.zone-pill');
    if (zoneBtn?.dataset?.zone) {
      const z = zoneBtn.dataset.zone;
      const cur = new Set(store.getState().selectedRegions);
      cur.has(z) ? cur.delete(z) : cur.add(z);
      store.dispatch(setSelectedRegions([...cur]));
    }
  };
  infoEl?.addEventListener?.('click', onInfoClick);

  function renderSidebar(state, provSummary, zoneSummary, globalMax, selectedSet, selectedProvs) {
    // 1. Selection / Snapshot Intelligence Card
    if (infoEl && infoEl.innerHTML !== undefined) {
      const timeLabel = state.animatingDate
        ? `单日快照 · ${state.animatingDate}`
        : `统计窗 · ${state.timeRange[0].slice(5)} ~ ${state.timeRange[1].slice(5)}`;

      if (selectedProvs.size > 0) {
        const focusProv = [...selectedProvs][0];
        const zones = (provinceToZones[focusProv] || [])
          .map(z => ({ name: z, ...(zoneSummary[z] || { totalConfirmed: 0, totalDeaths: 0, totalSuspected: 0 }) }))
          .sort((a, b) => b.totalConfirmed - a.totalConfirmed);

        let c = 0, d = 0, s = 0;
        for (const z of zones) {
          if (selectedSet.has(z.name)) { c += z.totalConfirmed; d += z.totalDeaths; s += z.totalSuspected; }
        }
        const cfr = c > 0 ? (d / c * 100).toFixed(1) : '0.0';
        const topPills = zones.filter(z => z.totalConfirmed > 0).slice(0, 6).map(z => {
          const on = selectedSet.has(z.name);
          return `<button type="button" class="zone-pill${on ? ' is-on' : ''}" data-zone="${z.name}">${z.name} <b>${formatNumber(z.totalConfirmed)}</b></button>`;
        }).join('');

        infoEl.innerHTML = `
          <div class="sel-head">
            <div>
              <div class="sel-tag">已突出聚焦 · ${timeLabel}</div>
              <div class="sel-title">${focusProv}${selectedProvs.size > 1 ? ` 等 ${selectedProvs.size} 省` : ''}</div>
            </div>
            <button type="button" class="sel-clear" data-clear-sel="1" title="恢复全域视图"><i data-lucide="x" class="ico-xs"></i></button>
          </div>
          <div class="sel-metrics">
            <div><span>确诊</span><b style="color:#f87171;">${formatNumber(c)}</b></div>
            <div><span>死亡</span><b>${formatNumber(d)}</b></div>
            <div><span>CFR</span><b style="color:#fbbf24;">${cfr}%</b></div>
            <div><span>疑似</span><b style="color:#38bdf8;">${formatNumber(s)}</b></div>
          </div>
          ${topPills ? `<div class="sel-zones-lbl">省内高发卫生区（点击单选）</div><div class="sel-zones">${topPills}</div>` : ''}`;
        globalThis.lucide?.createIcons?.();
      } else {
        const allProvs = Object.values(provSummary).filter(p => p.totalConfirmed > 0);
        const totalC = allProvs.reduce((a, p) => a + p.totalConfirmed, 0);
        const totalD = allProvs.reduce((a, p) => a + p.totalDeaths, 0);
        const cfr = totalC > 0 ? (totalD / totalC * 100).toFixed(1) : '0.0';
        const topP = allProvs.sort((a, b) => b.totalConfirmed - a.totalConfirmed)[0];
        infoEl.innerHTML = `
          <div class="sel-head">
            <div>
              <div class="sel-tag">全域态势 · ${timeLabel}</div>
              <div class="sel-title">刚果(金) & 乌干达</div>
            </div>
          </div>
          <div class="sel-metrics">
            <div><span>确诊</span><b style="color:#f87171;">${formatNumber(totalC)}</b></div>
            <div><span>死亡</span><b>${formatNumber(totalD)}</b></div>
            <div><span>CFR</span><b style="color:#fbbf24;">${cfr}%</b></div>
            <div><span>疫省</span><b style="color:#38bdf8;">${allProvs.length} 省</b></div>
          </div>
          <div class="sel-hint">最高发：<b>${topP ? topP.province : '-'}</b> · 点击任意省份使其隆起聚焦</div>`;
      }
    }

    // 2. Color & Elevation Legend
    if (legendEl && legendEl.innerHTML !== undefined) {
      const swatches = CHOROPLETH_SCALE.map(c => `<span style="background:${c}"></span>`).join('');
      legendEl.innerHTML = `
        <div class="legend-swatches">${swatches}</div>
        <div class="legend-ticks"><span>低 (平缓)</span><span>${formatNumber(Math.sqrt(globalMax))}</span><b>${formatNumber(globalMax)} (高隆起)</b></div>`;
    }

    // 3. Top 8 Provinces List
    if (provListEl && provListEl.innerHTML !== undefined) {
      const top8 = Object.values(provSummary)
        .filter(s => s.totalConfirmed > 0)
        .sort((a, b) => b.totalConfirmed - a.totalConfirmed)
        .slice(0, 8);
      provListEl.innerHTML = top8.map(p => {
        const sel = selectedProvs.has(p.province);
        const pct = Math.max(4, Math.round((Math.log(p.totalConfirmed + 1) / Math.log(globalMax + 1)) * 100));
        return `<div class="prov-item${sel ? ' is-selected' : ''}" data-prov="${p.province}">
          <div class="prov-row"><span>${p.province}</span><b>${formatNumber(p.totalConfirmed)}</b></div>
          <div class="prov-bar"><i style="width:${pct}%;background:${sel ? '#fbbf24' : choroplethColor(p.totalConfirmed, globalMax)}"></i></div>
        </div>`;
      }).join('');
    }
  }

  function buildMapData(state) {
    const timeOnly = { ...state, selectedRegions: [], highlightedRegions: [] };
    const cases = filterCases(data.cases, timeOnly);
    const provSummary = summarizeByProvince(cases, data.ugaDistrictRegion);
    const zoneSummary = summarizeByRegion(cases);
    const globalMax = Math.max(1, ...Object.values(provSummary).map(s => s.totalConfirmed));

    const selectedSet = new Set(state.selectedRegions);
    const selectedProvs = new Set(state.selectedRegions.map(r => zoneToProvince[r] || r));
    const hasSelection = selectedProvs.size > 0;

    renderSidebar(state, provSummary, zoneSummary, globalMax, selectedSet, selectedProvs);

    return (data.geoOutbreak?.features || []).map(f => {
      const name = f.properties.name || f.properties.shapeName;
      const s = provSummary[name] || { totalConfirmed: 0, totalDeaths: 0, totalSuspected: 0 };
      const val = s.totalConfirmed;
      const isSel = selectedProvs.has(name);
      const logRatio = val > 0 ? Math.log(val + 1) / Math.log(globalMax + 1) : 0;

      // Cohesive terrain height encoding:
      // - No selection: smooth relief 1.0 → 8.5 based on log(cases)
      // - Selection active: selected province rises to 11.5; unselected provinces drop flat to 0.5
      let height;
      if (hasSelection) {
        height = isSel ? 11.5 : 0.5;
      } else {
        height = val > 0 ? Number((1.6 + logRatio * 7.2).toFixed(2)) : 0.9;
      }

      const color = hasSelection
        ? (isSel ? '#f59e0b' : (val > 0 ? '#1c273d' : '#111829'))
        : choroplethColor(val, globalMax);

      return {
        name,
        value: val,
        deaths: s.totalDeaths,
        suspected: s.totalSuspected,
        height,
        itemStyle: {
          color,
          opacity: hasSelection && !isSel ? 0.48 : 0.98,
        },
        label: {
          show: isSel || (!hasSelection && logRatio > 0.62),
          formatter: name,
          textStyle: {
            color: isSel ? '#fef3c7' : '#f8fafc',
            fontSize: isSel ? 12 : 10,
            fontWeight: isSel ? 'bold' : 'normal',
            backgroundColor: 'rgba(7,11,20,0.78)',
            padding: [2, 6],
            borderRadius: 3,
          },
        },
      };
    });
  }

  function buildBaseOption(mapData) {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'item',
        formatter: p => {
          if (!p.name) return '';
          const val = p.value || 0;
          const d = p.data?.deaths ?? 0;
          const cfr = val > 0 ? (d / val * 100).toFixed(1) : '0.0';
          return `<div style="line-height:1.6;">
            <b style="color:#f8fafc;font-size:12px;">${p.name}</b><br/>
            确诊: <b style="color:#f87171;">${formatNumber(val)}</b> | 死亡: <b>${formatNumber(d)}</b> | CFR: <b style="color:#fbbf24;">${cfr}%</b><br/>
            <span style="color:#60a5fa;font-size:10px;">点击省份使其隆起聚焦，再次点击恢复</span>
          </div>`;
        },
      },
      series: [{
        id: 'map3d-terrain',
        type: 'map3D',
        map: 'outbreak-region',
        boxWidth: 112,
        boxHeight: 16,
        regionHeight: 1.5,
        shading: 'lambert',
        light: {
          main: { intensity: 1.25, shadow: false, alpha: 52, beta: 25 },
          ambient: { intensity: 0.48 },
        },
        groundPlane: { show: false },
        itemStyle: {
          borderColor: '#2a3d5e',
          borderWidth: 0.8,
        },
        emphasis: {
          label: {
            show: true,
            textStyle: { color: '#ffffff', fontSize: 12, fontWeight: 'bold', backgroundColor: 'rgba(7,11,20,0.88)', padding: [3, 7], borderRadius: 4 },
          },
          itemStyle: { color: '#fbbf24', opacity: 1 },
        },
        viewControl: {
          projection: 'perspective',
          ...DEFAULT_VIEW,
          minDistance: 32,
          maxDistance: 155,
          autoRotate: false, // Disabled to prevent playback stutter
          animation: true,
          animationDurationUpdate: 650,
          zoomSensitivity: unlocked ? 1.2 : 0,
          rotateSensitivity: unlocked ? 1.2 : 0,
          panSensitivity: unlocked ? 1.0 : 0,
        },
        data: mapData,
      }],
    };
  }

  let _justClickedRegion = false;
  let _downPos = null;
  let _wasDragging = false;

  const onDomMouseDown = (e) => { _downPos = [e.clientX, e.clientY]; _wasDragging = false; };
  const onDomMouseMove = (e) => {
    if (_downPos && Math.hypot(e.clientX - _downPos[0], e.clientY - _downPos[1]) > 6) _wasDragging = true;
  };
  const onDomClick = () => {
    if (_justClickedRegion) { _justClickedRegion = false; return; }
    if (_wasDragging) { _wasDragging = false; return; }
    if (store.getState().selectedRegions.length > 0) {
      store.dispatch(setSelectedRegions([]));
    }
  };
  dom.addEventListener?.('mousedown', onDomMouseDown);
  dom.addEventListener?.('mousemove', onDomMouseMove);
  dom.addEventListener?.('click', onDomClick);

  chart.on('click', params => {
    if (params.componentType === 'series' && params.name) {
      _justClickedRegion = true;
      toggleProvince(params.name);
    }
  });

  const KEYS = ['timeRange', 'animatingDate', 'selectedRegions', '_resetId'];
  let _last = null;
  let _lastFocusProv = null;

  function render(state) {
    if (_last && stateKeysEqual(_last, state, KEYS)) return;
    _last = Object.fromEntries(KEYS.map(k => [k, state[k]]));

    const mapData = buildMapData(state);
    const focusProv = state.selectedRegions.length > 0
      ? (zoneToProvince[state.selectedRegions[0]] || state.selectedRegions[0])
      : null;

    if (!initialized) {
      chart.setOption(buildBaseOption(mapData), true);
      initialized = true;
      _lastFocusProv = focusProv;
    } else {
      const seriesPatch = { id: 'map3d-terrain', data: mapData };
      // Only animate camera when selected province changes (never jitter camera during playback!)
      if (focusProv !== _lastFocusProv) {
        seriesPatch.viewControl = focusProv ? viewForProvince(focusProv) : DEFAULT_VIEW;
        _lastFocusProv = focusProv;
      }
      chart.setOption({ series: [seriesPatch] });
    }
  }

  render(store.getState());

  return {
    render,
    resize: () => chart.resize(),
    setActive() {},
    destroy() {
      unlockBtn?.removeEventListener?.('click', onToggleUnlock);
      provListEl?.removeEventListener?.('click', onProvClick);
      infoEl?.removeEventListener?.('click', onInfoClick);
      dom.removeEventListener?.('mousedown', onDomMouseDown);
      dom.removeEventListener?.('mousemove', onDomMouseMove);
      dom.removeEventListener?.('click', onDomClick);
      chart.dispose();
    },
  };
}
