/**
 * Shared test fixtures and lightweight DOM / ECharts / IntersectionObserver mocks.
 */
import { readFileSync } from 'node:fs';

let _cachedData = null;

export function loadRealData() {
  if (_cachedData) return _cachedData;
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  _cachedData = {
    cases:             read('data/cases_by_region_date.json'),
    demographics:      read('data/demographics.json'),
    policies:          read('data/policy_events.json'),
    borderPoE:         read('data/border_poe.json'),
    geoOutbreak:       read('data/geo/outbreak_region.geojson'),
    ugaDistrictRegion: read('data/geo/uga_district_region_map.json'),
    zoneCoords:        read('data/zone_coords.json'),
  };
  return _cachedData;
}

export function createFakeDom(id = '') {
  const classes = new Set();
  const el = {
    id,
    style: {},
    dataset: {},
    textContent: '',
    children: [],
    parentElement: null,
    _html: '',
    _handlers: new Map(),
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
      contains: (c) => classes.has(c),
    },
    addEventListener(evt, fn) {
      if (!this._handlers.has(evt)) this._handlers.set(evt, []);
      this._handlers.get(evt).push(fn);
    },
    removeEventListener(evt, fn) {
      const list = this._handlers.get(evt);
      if (list) this._handlers.set(evt, list.filter(f => f !== fn));
    },
    trigger(evt, payload = { stopPropagation() {} }) {
      for (const fn of (this._handlers.get(evt) || [])) fn(payload);
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      }
    },
    querySelector(sel) {
      const key = `_q_${sel}`;
      return this[key] || (this[key] = createFakeDom(sel));
    },
    querySelectorAll() { return []; },
    getContext: () => null,
    scrollIntoView() {},
  };
  return el;
}

export function installMocks() {
  const charts = [];
  const registeredMaps = new Set();
  const domById = new Map();

  globalThis.echarts = {
    init(dom) {
      const handlers = new Map();
      const optionHistory = [];
      let disposed = false;
      const inst = {
        dom,
        _handlers: handlers,
        _optionHistory: optionHistory,
        _actions: [],
        get disposed() { return disposed; },
        get lastOption() { return optionHistory[optionHistory.length - 1] || null; },
        setOption(opt) { optionHistory.push(opt); },
        on(evt, fn) {
          if (!handlers.has(evt)) handlers.set(evt, []);
          handlers.get(evt).push(fn);
        },
        emit(evt, params) {
          for (const fn of (handlers.get(evt) || [])) fn(params);
        },
        resize() {},
        dispose() { disposed = true; },
        dispatchAction(act) { inst._actions.push(act); },
        getZr: () => ({ on: () => {} }),
        getOption: () => ({ series: [] }),
      };
      charts.push(inst);
      return inst;
    },
    registerMap(name) { registeredMaps.add(name); },
  };

  globalThis.document = {
    getElementById(id) {
      if (!domById.has(id)) domById.set(id, createFakeDom(id));
      return domById.get(id);
    },
    createElement(tag) { return createFakeDom(tag); },
    querySelectorAll() { return []; },
  };

  globalThis.window = globalThis.window || {
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 1440,
    innerHeight: 900,
    scrollY: 0,
  };

  globalThis.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };

  return {
    charts,
    registeredMaps,
    domById,
    reset() {
      charts.length = 0;
      registeredMaps.clear();
      domById.clear();
    },
  };
}
