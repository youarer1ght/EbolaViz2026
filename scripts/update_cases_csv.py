#!/usr/bin/env python3
"""
update_cases_csv.py — Merge INRB real data into cases.csv.

Reads the current data/cases.csv, replaces SEIR-extrapolated rows for
May 29 – June 13 with real INSP data from the INRB-UMIE GitHub repo,
and writes an updated cases.csv.

Usage:
    python3 scripts/update_cases_csv.py [--dry-run]

The script:
    1. Fetches real daily case data from INRB GitHub (via fetch_inrb_data.py logic)
    2. Reads current cases.csv
    3. For the overlap period (2026-05-29 to 2026-06-13):
       a. Removes SEIR rows for outbreak-affected zones
       b. Inserts real INRB daily new-case rows
       c. Preserves SEIR rows for zones NOT in the INRB data
    4. Preserves all data outside the overlap period unchanged
    5. Writes updated cases.csv
"""

import sys
import csv
import argparse
import os
from collections import defaultdict
from pathlib import Path
from io import StringIO

try:
    import requests
except ImportError:
    print("ERROR: pip install requests", file=sys.stderr)
    sys.exit(1)

# ── INRB data fetching (same logic as fetch_inrb_data.py) ──

INRB_BASE = "https://raw.githubusercontent.com/INRB-UMIE/Ebola_DRC_2026/main/build/long"
HEADERS = {"User-Agent": "Mozilla/5.0"}

ZONE_NAME_MAP = {
    "Mongbwalu": "Mongbalu",
    "Gethy": "Gety",
    "NA": None,
}

ZONE_PROVINCE = {
    "Mongbalu": "Ituri", "Bunia": "Ituri", "Rwampara": "Ituri",
    "Nyakunde": "Ituri", "Nyankunde": "Ituri", "Nizi": "Ituri",
    "Kilo": "Ituri", "Aungba": "Ituri", "Damas": "Ituri",
    "Gety": "Ituri", "Komanda": "Ituri", "Lita": "Ituri",
    "Logo": "Ituri", "Mangala": "Ituri", "Bambu": "Ituri",
    "Aru": "Ituri", "Mambasa": "Ituri", "Rimba": "Ituri",
    "Jiba": "Ituri", "Fataki": "Ituri", "Tchomia": "Ituri",
    "Kambala": "Ituri", "Nia-Nia": "Ituri",
    "Butembo": "Nord-Kivu", "Katwa": "Nord-Kivu",
    "Beni": "Nord-Kivu", "Kyondo": "Nord-Kivu",
    "Oicha": "Nord-Kivu", "Kalunguta": "Nord-Kivu",
    "Goma": "Nord-Kivu", "Karisimbi": "Nord-Kivu",
    "Manguredjipa": "Nord-Kivu", "Masereka": "Nord-Kivu",
    "Mabalako": "Nord-Kivu", "Vuhovi": "Nord-Kivu",
    "Miti-Murhesa": "Sud-Kivu",
}


def parse_value(v):
    if v is None or v == '' or v.upper() == 'ND' or v == 'NA':
        return 0
    try: return int(v)
    except: return 0


def fetch_cumulative_data(url):
    """Fetch cumulative CSV, return {zone: {date: value}}."""
    cache_dir = Path(__file__).parent.parent / '.cache' / 'inrb'
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / url.split("/")[-1]

    if cache_path.exists():
        text = cache_path.read_text(encoding="utf-8-sig")
    else:
        resp = requests.get(url, headers=HEADERS, timeout=30)
        resp.raise_for_status()
        text = resp.text
        cache_path.write_text(text, encoding="utf-8")

    if text.startswith('﻿'):
        text = text[1:]

    data = defaultdict(dict)
    for row in csv.reader(StringIO(text)):
        if len(row) < 3: continue
        zone_raw, date, val = row[0].strip(), row[1].strip(), row[2].strip()
        zone = ZONE_NAME_MAP.get(zone_raw, zone_raw)
        if zone is None: continue
        data[zone][date] = parse_value(val)
    return data


def compute_daily_new(cumul_by_zone):
    """Compute daily new cases from cumulative. Returns {zone: {date: new_value}}."""
    all_dates = sorted(set(d for zd in cumul_by_zone.values() for d in zd))
    result = defaultdict(dict)
    for zone, date_vals in cumul_by_zone.items():
        prev = 0
        for date in all_dates:
            cur = date_vals.get(date, prev)
            new = max(0, cur - prev)
            if new > 0:
                result[zone][date] = new
            prev = cur
    return result


def build_inrb_rows(confirmed, deaths, suspected, susp_deaths):
    """Merge daily new data from 4 sources into cases.csv format rows."""
    all_zones = set(confirmed) | set(deaths) | set(suspected) | set(susp_deaths)
    all_dates = set()
    for d in (confirmed, deaths, suspected, susp_deaths):
        for zd in d.values():
            all_dates.update(zd)
    all_dates = sorted(all_dates)

    rows = []
    for zone in sorted(all_zones):
        for date in all_dates:
            c = confirmed.get(zone, {}).get(date, 0)
            d = deaths.get(zone, {}).get(date, 0)
            s = suspected.get(zone, {}).get(date, 0)
            sd = susp_deaths.get(zone, {}).get(date, 0)
            if c == 0 and d == 0 and s == 0 and sd == 0:
                continue
            province = ZONE_PROVINCE.get(zone, "Ituri")
            rows.append({
                'date': date, 'country': 'COD', 'region': zone,
                'province': province,
                'confirmed_cases': c, 'confirmed_deaths': d,
                'suspected_cases': s, 'suspected_deaths': sd,
            })
    rows.sort(key=lambda r: (r['date'], r['region']))
    return rows


def main():
    parser = argparse.ArgumentParser(description="Update cases.csv with INRB real data")
    parser.add_argument('--dry-run', action='store_true',
                        help='Show changes without modifying the file')
    args = parser.parse_args()

    csv_path = Path(__file__).parent.parent / 'data' / 'cases.csv'

    # ── 1. Fetch INRB data ──
    print("Fetching INRB data ...", file=sys.stderr)
    files = {
        "confirmed": f"{INRB_BASE}/insp_sitrep__cumulative_confirmed_cases.csv",
        "deaths": f"{INRB_BASE}/insp_sitrep__cumulative_confirmed_deaths.csv",
        "suspected": f"{INRB_BASE}/insp_sitrep__cumulative_suspected_cases.csv",
        "susp_deaths": f"{INRB_BASE}/insp_sitrep__cumulative_suspected_deaths.csv",
    }

    cumul = {}
    for name, url in files.items():
        try:
            cumul[name] = fetch_cumulative_data(url)
            zones = len(cumul[name])
            print(f"  {name}: {zones} zones", file=sys.stderr)
        except Exception as e:
            print(f"  ERROR {name}: {e}", file=sys.stderr)
            cumul[name] = {}

    daily = {}
    for name in files:
        daily[name] = compute_daily_new(cumul[name])

    inrb_rows = build_inrb_rows(
        daily['confirmed'], daily['deaths'],
        daily['suspected'], daily['susp_deaths']
    )
    inrb_set = {(r['date'], r['region']) for r in inrb_rows}
    inrb_zones = set(r['region'] for r in inrb_rows)
    inrb_dates = sorted(set(r['date'] for r in inrb_rows))
    print(f"INRB data: {len(inrb_rows)} rows, {len(inrb_zones)} zones, "
          f"{inrb_dates[0]} – {inrb_dates[-1]}", file=sys.stderr)

    # ── 2. Read current cases.csv ──
    print(f"\nReading {csv_path} ...", file=sys.stderr)
    FIELDNAMES = ['date', 'country', 'region', 'province',
                  'confirmed_cases', 'confirmed_deaths',
                  'suspected_cases', 'suspected_deaths']
    header = ','.join(FIELDNAMES)

    text = csv_path.read_text(encoding='utf-8')
    # Normalize line endings
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    lines = text.strip().split('\n')
    old_rows = []
    for line in lines[1:]:  # skip header
        if not line.strip():
            continue
        parts = line.split(',')
        if len(parts) >= 8:
            old_rows.append({
                'date': parts[0], 'country': parts[1], 'region': parts[2],
                'province': parts[3],
                'confirmed_cases': parts[4], 'confirmed_deaths': parts[5],
                'suspected_cases': parts[6], 'suspected_deaths': parts[7],
            })

    print(f"  Current: {len(old_rows)} rows", file=sys.stderr)

    # ── 3. Merge ──
    # Strategy:
    #   - Keep ALL rows for non-outbreak zones (not in INRB data) unchanged
    #   - For outbreak zones (in INRB data):
    #       * Rows before INRB period: keep existing (real INSP or SEIR)
    #       * Rows during INRB period: replace with INRB real data
    #       * Rows after INRB period: keep existing (SEIR extrapolation)
    #
    # The INRB period is from its first date to its last date.

    inrb_start = inrb_dates[0]   # 2026-05-14
    inrb_end = inrb_dates[-1]    # 2026-06-13

    new_rows = []
    replaced_count = 0
    added_count = 0
    kept_count = 0

    # Keep old rows that are NOT in the replacement zone×date set,
    # OR are for zones not in the INRB data.
    for row in old_rows:
        key = (row['date'], row['region'])
        is_inrb_zone = row['region'] in inrb_zones
        in_period = inrb_start <= row['date'] <= inrb_end

        if is_inrb_zone and in_period and key in inrb_set:
            # This row will be replaced by INRB data
            replaced_count += 1
            continue
        elif is_inrb_zone and in_period:
            # This zone×date exists in old data but NOT in INRB data
            # (e.g., SEIR generated 0 cases for this zone on this date)
            # Keep it if INRB doesn't have a row for this zone×date
            kept_count += 1
            new_rows.append(row)
        else:
            # Outside INRB period or not an outbreak zone — keep unchanged
            kept_count += 1
            new_rows.append(row)

    # Add INRB real data rows
    for r in inrb_rows:
        new_rows.append({
            'date': r['date'],
            'country': r['country'],
            'region': r['region'],
            'province': r['province'],
            'confirmed_cases': str(r['confirmed_cases']),
            'confirmed_deaths': str(r['confirmed_deaths']),
            'suspected_cases': str(r['suspected_cases']),
            'suspected_deaths': str(r['suspected_deaths']),
        })
        added_count += 1

    # Sort by date, then region
    new_rows.sort(key=lambda r: (r['date'], r['region']))

    print(f"\n  Replaced: {replaced_count} rows (SEIR → INRB real data)", file=sys.stderr)
    print(f"  Added: {added_count} rows (new INRB real data)", file=sys.stderr)
    print(f"  Kept: {kept_count} rows unchanged", file=sys.stderr)
    print(f"  New total: {len(new_rows)} rows (was {len(old_rows)})", file=sys.stderr)

    # ── 4. Show summary ──
    real_dates = sorted(set(r['date'] for r in new_rows
                           if (r['date'], r['region']) in inrb_set))
    real_zones = sorted(set(r['region'] for r in new_rows
                           if r['region'] in inrb_zones and r['date'] in inrb_dates))
    total_real = sum(int(r['confirmed_cases']) for r in new_rows
                    if (r['date'], r['region']) in inrb_set)

    if real_dates:
        print(f"\nReal INSP data now covers: {real_dates[0]} – {real_dates[-1]} "
              f"({len(real_dates)} dates, {len(real_zones)} zones, {total_real} confirmed cases)",
              file=sys.stderr)

    # ── 5. Write ──
    if args.dry_run:
        print("\n[DRY RUN] No changes written.", file=sys.stderr)
        return

    out_path = csv_path  # Overwrite
    print(f"\nWriting {out_path} ...", file=sys.stderr)
    with open(out_path, 'w', encoding='utf-8', newline='') as f:
        f.write(header + '\n')
        writer = csv.DictWriter(f, fieldnames=[
            'date', 'country', 'region', 'province',
            'confirmed_cases', 'confirmed_deaths',
            'suspected_cases', 'suspected_deaths',
        ])
        for row in new_rows:
            writer.writerow(row)

    print(f"  ✓ Updated cases.csv ({len(new_rows)} rows)", file=sys.stderr)


if __name__ == '__main__':
    main()
