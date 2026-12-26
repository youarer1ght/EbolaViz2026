/**
 * Persistent Sticky HUD: active section badge, removable filter chips,
 * playback controls, and keyboard shortcuts (Space, R, ArrowUp/Down).
 */
import {
  setAnimatingDate, setIsPlaying, setTimeRange,
  setSelectedRegions, setSelectedPolicyIds, resetAll,
} from '../actions.js';
import { REAL_DATA_CUTOFF } from '../utils/colors.js';

export function initHud(store, data, fullTimeRange, sectionIds) {
  const btnPlay     = document.getElementById('btn-play');
  const btnPause    = document.getElementById('btn-pause');
  const btnReset    = document.getElementById('btn-reset');
  const dateDisplay = document.getElementById('current-date');
  const datePill    = document.getElementById('date-pill');
  const filtersEl   = document.getElementById('hud-filters');
  const secNameEl   = document.getElementById('hud-section-name');

  let animTimer = null;
  const uniqueDates = [...new Set((data.cases || []).map(c => c.date))].sort();

  const stopAnim = () => { if (animTimer) { clearInterval(animTimer); animTimer = null; } };

  btnPlay?.addEventListener('click', () => {
    if (store.getState().activeSection === 's-hero') {
      document.getElementById('s-map')?.scrollIntoView({ behavior: 'smooth' });
    }
    store.dispatch(setIsPlaying(true));
    const cur = store.getState().animatingDate;
    let idx = cur ? uniqueDates.indexOf(cur) + 1 : 0;
    if (idx < 0 || idx >= uniqueDates.length) idx = 0;

    stopAnim();
    animTimer = setInterval(() => {
      if (idx >= uniqueDates.length) {
        stopAnim();
        store.dispatch(setIsPlaying(false));
        return;
      }
      store.dispatch(setAnimatingDate(uniqueDates[idx++]));
    }, 450);
  });

  btnPause?.addEventListener('click', () => {
    stopAnim();
    store.dispatch(setIsPlaying(false));
  });

  btnReset?.addEventListener('click', () => {
    stopAnim();
    store.dispatch(resetAll(fullTimeRange));
  });

  // Delegated click handler for individual chip removal
  filtersEl?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('.chip-x');
    if (!btn) return;
    const type = btn.dataset.clear;
    if (type === 'time')    store.dispatch(setTimeRange(fullTimeRange));
    if (type === 'regions') store.dispatch(setSelectedRegions([]));
    if (type === 'policy')  store.dispatch(setSelectedPolicyIds([]));
  });

  function renderHud(state) {
    if (btnPlay)  btnPlay.disabled  = state.isPlaying;
    if (btnPause) btnPause.disabled = !state.isPlaying;
    datePill?.classList?.toggle('is-playing', Boolean(state.isPlaying));

    if (dateDisplay) {
      if (state.animatingDate) {
        const phase = state.animatingDate <= REAL_DATA_CUTOFF ? '实测' : 'SEIR';
        dateDisplay.textContent = `${state.animatingDate} · ${phase}`;
        const idx = uniqueDates.indexOf(state.animatingDate);
        const pct = idx >= 0 && uniqueDates.length > 1 ? (idx / (uniqueDates.length - 1)) * 100 : 0;
        datePill?.style?.setProperty('--play-pct', `${pct.toFixed(1)}%`);
      } else {
        dateDisplay.textContent = `${state.timeRange[0].slice(5)} ~ ${state.timeRange[1].slice(5)}`;
        datePill?.style?.setProperty('--play-pct', '0%');
      }
    }

    if (secNameEl && state.activeSection) {
      const secEl = document.getElementById(state.activeSection);
      if (secEl?.dataset?.title) {
        secNameEl.textContent = `${secEl.dataset.num || ''} ${secEl.dataset.title}`.trim();
      }
    }

    if (filtersEl) {
      const chips = [];
      const timeTrimmed = state.timeRange &&
        (state.timeRange[0] !== fullTimeRange[0] || state.timeRange[1] !== fullTimeRange[1]);
      if (timeTrimmed) {
        chips.push(`<span class="filter-chip">时间窗 ${state.timeRange[0].slice(5)}~${state.timeRange[1].slice(5)} <button class="chip-x" data-clear="time" title="清除时间筛选"><i data-lucide="x" class="ico-xs"></i></button></span>`);
      }
      if (state.selectedRegions.length > 0) {
        const label = state.selectedRegions.length <= 2
          ? state.selectedRegions.join('、')
          : `已选 ${state.selectedRegions.length} 个卫生区`;
        chips.push(`<span class="filter-chip is-warn">${label} <button class="chip-x" data-clear="regions" title="清除区域筛选"><i data-lucide="x" class="ico-xs"></i></button></span>`);
      }
      if (state.selectedPolicyIds.length > 0) {
        chips.push(`<span class="filter-chip is-policy">对照政策 ${state.selectedPolicyIds.length} 项 <button class="chip-x" data-clear="policy" title="清除政策标注"><i data-lucide="x" class="ico-xs"></i></button></span>`);
      }
      filtersEl.innerHTML = chips.join('');
      if (chips.length > 0) globalThis.lucide?.createIcons?.();
    }
  }

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
    if (e.key === ' ') {
      e.preventDefault();
      (store.getState().isPlaying ? btnPause : btnPlay)?.click();
    } else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey) {
      btnReset?.click();
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      const curIdx = Math.max(0, sectionIds.indexOf(store.getState().activeSection));
      const nextIdx = e.key === 'PageDown'
        ? Math.min(sectionIds.length - 1, curIdx + 1)
        : Math.max(0, curIdx - 1);
      document.getElementById(sectionIds[nextIdx])?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  const unsub = store.subscribe(renderHud);
  renderHud(store.getState());
  return { destroy: () => { stopAnim(); unsub(); } };
}
