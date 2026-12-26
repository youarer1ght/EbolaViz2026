# CLAUDE.md

This file provides guidance to Claude Code and AI coding assistants working with this repository.

## Project overview

**EbolaViz2026**（2026 年埃博拉疫情 3D 时空可视分析系统）— an 8-screen snap-scrolling multi-view coordinated Ebola outbreak visualization web app. Pure frontend (Vanilla JS ES Modules + ECharts 5 + ECharts-GL 2 + Lucide Icons via CDN) deployed directly to GitHub Pages. No build tools, no bundler, no framework.

Data preprocessing is done offline with Python scripts (`scripts/`), producing static JSON files in `data/` that the frontend loads in parallel via `Promise.all(fetch())`.

## Commands

```bash
# Development
cd /home/yin/EbolaViz2026
python3 -m http.server 8080 -b localhost

# Testing (Node.js built-in node:test, zero dependencies — 15 suites / 21 tests)
node --test tests/*.test.js

# Data preprocessing
conda activate EBOLAVIZ
python3 scripts/build_real_data.py          # CSV → JSON + cross-file consistency validation
python3 scripts/fetch_inrb_data.py --summary
python3 scripts/fetch_who_sitrep.py --dry-run
```

### Datasets (`data/`, all CC BY 4.0)
- `data/cases_by_region_date.json` (from `cases.csv`) — 189 real INSP records (5/14–6/13) + SEIR/gravity extrapolation (6/14–8/15); 10,598 total rows, 84,033 confirmed, 7,948 deaths (CFR 9.5%), 84 affected zones across 92 days.
- `data/demographics.json` (from `demographics.csv`) — 524 health zones: population, density, urban %, doctors/100k, beds/10k, health sites.
- `data/policy_events.json` (from `policy_events.csv`) — 33 policy/humanitarian events across 5 categories (`lockdown`, `vaccination`, `aid`, `surveillance`, `health_response`).
- `data/border_poe.json` (from `border_poe.csv`) — 7 Uganda-DRC border crossings (`lat`, `lon`, `type`, `country`).
- `data/zone_coords.json` — health zone centroids extracted from INRB shapefile.
- `data/geo/outbreak_region.geojson` — merged ADM1 GeoJSON (26 DRC provinces + 4 Uganda regions).

## Architecture

### Data & rendering flow

```
data/*.json (Promise.all in dataLoader.js)
    │
    ▼
js/main.js ──► Store (store.js + actions.js)
    ├── js/core/hud.js       — Persistent sticky HUD: removable filter chips, playback progress, shortcuts
    ├── js/core/effects.js   — Cover particle canvas, count-up KPIs, top scroll progress bar
    ├── js/core/sections.js  — IntersectionObserver lazy-init + dirty-flag re-render + nav dots
    ├── js/utils/analytics.js— Pure stats: dailySeries, movingAverage, cumulative, policyImpact, linearFit, pearsonR, hierarchy
    └── js/views/
        ├── map3dView.js     — Screen 01: ECharts-GL map3D extruded terrain + zoom-to-center + click-outside reset + sidebar intelligence card
        ├── trendView.js     — Screen 02: Daily bars + 7d MA + cumulative + CFR + slider-only dataZoom + Top-6 province stacked area
        ├── policyView.js    — Screen 03: 5-lane policy swimlane + daily cases backdrop + 4 before/after 7-day impact cards
        ├── factorsView.js   — Screen 04: 6×6 Pearson correlation matrix + click-linked pairwise bubble scatter & OLS regression
        ├── sunburstView.js  — Screen 05 (L): Country → Province → Health Zone 3-level sunburst
        ├── rankingView.js   — Screen 05 (R): 2×3 executive KPI grid + Top-15 CFR ranking bar chart
        └── borderView.js    — Screen 06: 2D dark map + 7 border PoE ripples + animated flight arcs + Uganda trend
```

### State management (`js/store.js`)

Single observable Store (~65 lines, zero dependencies):
```js
{
  timeRange, animatingDate, isPlaying,   // Temporal state (single source of truth)
  selectedRegions, highlightedRegions,   // Spatial filter vs transient highlight
  selectedPolicyIds,                     // Policy annotation filter
  activeSection,                         // Active scroll-snap chapter for HUD badge (ignored by data re-renders)
  _resetId,                              // Increments on RESET_ALL
}
```

### View interface & lazy lifecycle

Every view exports `initXxx(dom, store, data) -> { render, resize, destroy }` (optional `setActive(bool)`).
- `sections.js` lazily initializes a section's views the first time it enters the viewport (`IntersectionObserver`).
- When filter state changes (`timeRange`, `animatingDate`, `selectedRegions`, `highlightedRegions`, `selectedPolicyIds`, `_resetId`), active sections re-render immediately while inactive initialized sections are marked `dirty = true` and refresh upon re-entry. Pure `activeSection` changes never dirty views.

## Key design decisions (defendable at oral exam)

1. **8-screen snap-scrolling workbench + persistent HUD**: Eliminated severe overcrowding of the legacy 2D grid while preserving multi-view Brushing & Linking (8% of course grade) via always-visible removable filter chips in the sticky HUD.
2. **Smooth `map3D` extruded terrain (no `bar3D` needles, no `autoRotate`)**: Province height + log-scale color form a cohesive relief. Incremental `setOption` merge updates (never `notMerge: true` after mount) keep playback smooth. Clicking a province elevates it (`height: 11.5`), drops others (`0.5`), and smoothly zooms the camera to its 3D centroid; clicking empty canvas resets selection.
3. **Unified `series.itemStyle` borders in ECharts-GL**: ECharts-GL shares a single WebGL `_linesMesh` material across all regions, so per-item `borderColor`/`borderWidth` lets the last feature (`Western Region`, index 29) overwrite the entire map. Moving border styling to `series.itemStyle` eliminates this artifact.
4. **Replacing parallel coordinates with 6×6 Pearson Correlation Matrix + Dynamic OLS Scatter**: Empirical correlation analysis on the 84 affected zones showed adjacent axes in the old PCP had near-zero correlation (`docs↔cases r=-0.10`, `cfr↔beds r=-0.08`), making polylines statistically misleading. The matrix honestly surfaces real patterns (`urban↔cases r=-0.31`, `cases↔cfr r=+0.40`, `density↔beds r=+0.79`) and lets users click any cell to inspect its scatter + linear fit (`R²`).
5. **Scroll-wheel conflict governance**: 3D map starts wheel-locked (`zoomSensitivity: 0`) so page snap works effortlessly, with a 1-click unlock toggle; `trendView` uses slider-only `dataZoom` (no wheel inside-zoom).
6. **Zero-dependency native test suite (`node:test`)**: Consolidated 5 duplicated legacy scripts (~1,320 lines) into 3 focused suites + `tests/helpers.js` (~580 lines, 15 suites / 21 tests), testing pure analytics, full-dataset integrity, view option semantics, click coordination, and lazy dirty-flag re-rendering.

## Conventions

- ES modules (`<script type="module">`), browser-native JS, no build step.
- Icons: use Lucide (`<i data-lucide="...">`) via CDN — do not add raw emoji icons to UI markup.
- Data: edit `data/*.csv` only, then run `python3 scripts/build_real_data.py` to regenerate JSON.
- Always run `node --test tests/*.test.js` before committing.
