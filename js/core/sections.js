/**
 * Section lifecycle manager: IntersectionObserver lazy-init, dirty-flag re-render,
 * right-side chapter nav dots, and active section synchronization.
 */
import { setActiveSection } from '../actions.js';
import { stateKeysEqual } from '../utils/dataLoader.js';

const DATA_STATE_KEYS = ['timeRange', 'animatingDate', 'selectedRegions', 'highlightedRegions', 'selectedPolicyIds', '_resetId'];

export function createSectionManager(store, data, registry, { onHeroToggle } = {}) {
  const navEl = document.getElementById('section-nav');
  const sections = [...document.querySelectorAll('section.screen')];
  const entriesById = new Map();

  for (const item of registry) {
    entriesById.set(item.section, {
      ...item,
      instances: null,
      dirty: false,
      active: false,
    });
  }

  // Build right-side navigation dots
  if (navEl) {
    navEl.innerHTML = sections.map(sec =>
      `<button type="button" class="nav-dot" data-target="${sec.id}" data-label="${sec.dataset.num} ${sec.dataset.title}" aria-label="${sec.dataset.title}"></button>`
    ).join('');
    navEl.addEventListener('click', (e) => {
      const dot = e.target?.closest?.('.nav-dot');
      if (dot) document.getElementById(dot.dataset.target)?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function updateDots(activeId) {
    navEl?.querySelectorAll?.('.nav-dot').forEach(dot => {
      dot.classList.toggle('is-active', dot.dataset.target === activeId);
    });
  }

  function ensureInit(sectionId) {
    const entry = entriesById.get(sectionId);
    if (!entry || entry.instances) return entry;
    entry.instances = entry.views.map(v => {
      const dom = document.getElementById(v.domId);
      return dom ? v.init(dom, store, data) : null;
    }).filter(Boolean);
    entry.dirty = false;
    return entry;
  }

  function activate(sectionId) {
    const entry = ensureInit(sectionId);
    if (entry?.instances) {
      entry.active = true;
      for (const inst of entry.instances) {
        if (entry.dirty) inst.render?.(store.getState());
        inst.resize?.();
        inst.setActive?.(true);
      }
      entry.dirty = false;
    }
    updateDots(sectionId);
    store.dispatch(setActiveSection(sectionId));
    onHeroToggle?.(sectionId === 's-hero');
  }

  function deactivate(sectionId) {
    const entry = entriesById.get(sectionId);
    if (!entry?.instances) return;
    entry.active = false;
    for (const inst of entry.instances) inst.setActive?.(false);
  }

  // Mark inactive initialized sections as dirty only when filter/data state changes
  let prevState = store.getState();
  const unsubStore = store.subscribe((state) => {
    const dataChanged = !stateKeysEqual(prevState, state, DATA_STATE_KEYS);
    prevState = state;
    if (!dataChanged) return;
    for (const entry of entriesById.values()) {
      if (!entry.instances) continue;
      if (entry.active) {
        for (const inst of entry.instances) inst.render?.(state);
      } else {
        entry.dirty = true;
      }
    }
  });

  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((obsEntries) => {
        for (const oe of obsEntries) {
          const id = oe.target.id;
          if (oe.isIntersecting) {
            oe.target.classList.add('is-visible');
            activate(id);
          } else {
            deactivate(id);
          }
        }
      }, { threshold: 0.45 })
    : null;

  for (const sec of sections) io?.observe(sec);
  updateDots('s-hero');

  const onResize = () => {
    for (const entry of entriesById.values()) {
      if (entry.active && entry.instances) {
        for (const inst of entry.instances) inst.resize?.();
      }
    }
  };
  window.addEventListener('resize', onResize);

  return {
    sectionIds: sections.map(s => s.id),
    ensureInit,
    activate,
    destroy() {
      unsubStore();
      io?.disconnect();
      window.removeEventListener('resize', onResize);
      for (const entry of entriesById.values()) {
        for (const inst of (entry.instances || [])) inst.destroy?.();
      }
    },
  };
}
