#!/usr/bin/env python3
"""
fetch_inrb_data.py — Fetch real epidemiological data from INRB-UMIE GitHub repo.

Downloads cumulative confirmed/suspected cases & deaths from the INRB-UMIE
Ebola_DRC_2026 repository (build/long/ CSVs), computes daily new cases by
differencing consecutive cumulative snapshots, and outputs CSV rows compatible
with data/cases.csv.

Usage:
    python3 scripts/fetch_inrb_data.py              # Output CSV rows to stdout
    python3 scripts/fetch_inrb_data.py --summary    # Print summary statistics
    python3 scripts/fetch_inrb_data.py --diff       # Show diff vs current cases.csv

Data source:
    GitHub: INRB-UMIE/Ebola_DRC_2026 (build/long/)
    Last build: 14 June 2026 (SitRep 023)
    License: CC BY 4.0 (attribution required)

Method:
    1. Fetch 4 CSV files from raw.githubusercontent.com
    2. Map INRB zone names to project zone names
    3. Compute daily new = curr_cumulative - prev_cumulative (per zone)
    4. Output in cases.csv format (date,country,region,province,...)
"""

import sys
import csv
import json
import argparse
import os
from datetime import datetime
from collections import defaultdict
from pathlib import Path
from io import StringIO

try:
    import requests
except ImportError:
    print("ERROR: pip install requests", file=sys.stderr)
    sys.exit(1)

# ── Configuration ──

INRB_BASE = "https://raw.githubusercontent.com/INRB-UMIE/Ebola_DRC_2026/main/build/long"

FILES = {
    "confirmed":  f"{INRB_BASE}/insp_sitrep__cumulative_confirmed_cases.csv",
    "deaths":     f"{INRB_BASE}/insp_sitrep__cumulative_confirmed_deaths.csv",
    "suspected":  f"{INRB_BASE}/insp_sitrep__cumulative_suspected_cases.csv",
    "susp_deaths": f"{INRB_BASE}/insp_sitrep__cumulative_suspected_deaths.csv",
}

HEADERS = {"User-Agent": "Mozilla/5.0"}

# Zone name mapping: INRB name → project cases.csv name
# Some zones have spelling variations between the two datasets.
ZONE_NAME_MAP = {
    "Mongbwalu": "Mongbalu",      # INRB uses updated spelling
    "Gethy": "Gety",               # INRB spelling variant
    "NA": None,                     # "NA" rows = unallocated → skip
}

# Province mapping for outbreak zones (eastern DRC)
ZONE_PROVINCE = {
    "Mongbalu": "Ituri", "Mongbwalu": "Ituri",
    "Bunia": "Ituri", "Rwampara": "Ituri",
    "Nyakunde": "Ituri", "Nyankunde": "Ituri",
    "Nizi": "Ituri", "Kilo": "Ituri",
    "Aungba": "Ituri", "Damas": "Ituri", "Gety": "Ituri", "Gethy": "Ituri",
    "Komanda": "Ituri", "Lita": "Ituri", "Logo": "Ituri",
    "Mangala": "Ituri", "Bambu": "Ituri", "Aru": "Ituri",
    "Mambasa": "Ituri", "Rimba": "Ituri", "Jiba": "Ituri",
    "Fataki": "Ituri", "Tchomia": "Ituri",
    "Kambala": "Ituri", "Nia-Nia": "Ituri",
    "Butembo": "Nord-Kivu", "Katwa": "Nord-Kivu",
    "Beni": "Nord-Kivu", "Kyondo": "Nord-Kivu",
    "Oicha": "Nord-Kivu", "Kalunguta": "Nord-Kivu",
    "Goma": "Nord-Kivu", "Karisimbi": "Nord-Kivu",
    "Manguredjipa": "Nord-Kivu", "Masereka": "Nord-Kivu",
    "Mabalako": "Nord-Kivu", "Vuhovi": "Nord-Kivu",
    "Miti-Murhesa": "Sud-Kivu",
}


def fetch_csv(url, cache_dir=None):
    """Download CSV from URL, return list of dicts. Caches to disk if cache_dir set."""
    if cache_dir:
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_path = cache_dir / url.split("/")[-1]
        if cache_path.exists():
            text = cache_path.read_text(encoding="utf-8-sig")
        else:
            resp = requests.get(url, headers=HEADERS, timeout=30)
            resp.raise_for_status()
            text = resp.text
            cache_path.write_text(text, encoding="utf-8")
    else:
        resp = requests.get(url, headers=HEADERS, timeout=30)
        resp.raise_for_status()
        text = resp.text

    # INRB CSVs have no header row — format is: zone,date,value
    # Some files have a BOM prefix on the first line.
    if text.startswith('﻿'):
        text = text[1:]

    reader = csv.reader(StringIO(text))
    rows = []
    for row in reader:
        if len(row) < 3:
            continue
        zone = row[0].strip()
        date = row[1].strip()
        value = row[2].strip()
        if zone and date:
            rows.append({'zone': zone, 'date': date, 'value': value})
    return rows


def parse_value(v):
    """Parse numeric value, handling 'ND' (no data) and empty strings."""
    if v is None or v == '' or v.upper() == 'ND' or v == 'NA':
        return 0
    try:
        return int(v)
    except (ValueError, TypeError):
        return 0


def map_zone(inrb_zone):
    """Map INRB zone name to project zone name."""
    if inrb_zone in ZONE_NAME_MAP:
        mapped = ZONE_NAME_MAP[inrb_zone]
        if mapped is None:
            return None  # explicitly skip
        return mapped
    return inrb_zone


def normalize_date(d):
    """Ensure date is YYYY-MM-DD."""
    # INRB dates are already YYYY-MM-DD
    return d


def compute_daily_new(cumulative_rows):
    """
    Convert cumulative time series to daily new cases.

    Input: list of {zone, date, value} — cumulative values.
    Returns: list of {zone, date, new_value} — daily new cases.
    """
    # Organize by zone → {date: cumulative_value}
    by_zone = defaultdict(dict)
    all_dates = set()
    for row in cumulative_rows:
        zone = map_zone(row['zone'])
        if zone is None:
            continue
        val = parse_value(row['value'])
        date = normalize_date(row['date'])
        by_zone[zone][date] = val
        all_dates.add(date)

    sorted_dates = sorted(all_dates)

    # For each zone, compute daily differences
    daily_rows = []
    for zone, date_vals in by_zone.items():
        prev_val = 0
        prev_date = None
        for date in sorted_dates:
            cur_val = date_vals.get(date, None)
            if cur_val is None:
                # Zone not mentioned on this date → carry forward previous value
                cur_val = prev_val
            new_val = cur_val - prev_val
            if new_val < 0:
                new_val = 0  # data correction (shouldn't happen with clean data)
            if new_val > 0:
                daily_rows.append({
                    'zone': zone,
                    'date': date,
                    'new_value': new_val,
                })
            prev_val = cur_val
            prev_date = date

    return daily_rows


def merge_daily_data(confirmed, deaths, suspected, susp_deaths):
    """
    Merge daily new cases from all four data sources into unified rows.

    Returns list of dicts with keys:
        date, region, province, confirmed_cases, confirmed_deaths,
        suspected_cases, suspected_deaths
    """
    # Index: (zone, date) → values
    merged = defaultdict(lambda: {
        'confirmed_cases': 0, 'confirmed_deaths': 0,
        'suspected_cases': 0, 'suspected_deaths': 0,
    })

    for row in confirmed:
        key = (row['zone'], row['date'])
        merged[key]['confirmed_cases'] = row['new_value']

    for row in deaths:
        key = (row['zone'], row['date'])
        merged[key]['confirmed_deaths'] = row['new_value']

    for row in suspected:
        key = (row['zone'], row['date'])
        merged[key]['suspected_cases'] = row['new_value']

    for row in susp_deaths:
        key = (row['zone'], row['date'])
        merged[key]['suspected_deaths'] = row['new_value']

    # Convert to sorted list
    result = []
    for (zone, date), vals in sorted(merged.items()):
        province = ZONE_PROVINCE.get(zone, "Ituri")  # Default to Ituri for outbreak zones
        result.append({
            'date': date,
            'country': 'COD',
            'region': zone,
            'province': province,
            'confirmed_cases': vals['confirmed_cases'],
            'confirmed_deaths': vals['confirmed_deaths'],
            'suspected_cases': vals['suspected_cases'],
            'suspected_deaths': vals['suspected_deaths'],
        })

    result.sort(key=lambda r: (r['date'], r['region']))
    return result


def print_csv(rows):
    """Output rows in cases.csv format."""
    print("date,country,region,province,confirmed_cases,confirmed_deaths,"
          "suspected_cases,suspected_deaths")
    for row in rows:
        print(f"{row['date']},{row['country']},{row['region']},{row['province']},"
              f"{row['confirmed_cases']},{row['confirmed_deaths']},"
              f"{row['suspected_cases']},{row['suspected_deaths']}")


def print_summary(rows):
    """Print summary statistics."""
    zones = sorted(set(r['region'] for r in rows))
    dates = sorted(set(r['date'] for r in rows))
    total_conf = sum(r['confirmed_cases'] for r in rows)
    total_deaths = sum(r['confirmed_deaths'] for r in rows)
    total_susp = sum(r['suspected_cases'] for r in rows)

    print(f"Data range: {dates[0]} – {dates[-1]} ({len(dates)} dates)")
    print(f"Health zones: {len(zones)}")
    print(f"Total confirmed cases: {total_conf}")
    print(f"Total confirmed deaths: {total_deaths}")
    print(f"Total suspected cases: {total_susp}")
    print(f"Total data rows: {len(rows)}")

    # Top 10 zones by confirmed cases
    by_zone = defaultdict(int)
    for r in rows:
        by_zone[r['region']] += r['confirmed_cases']
    top = sorted(by_zone.items(), key=lambda x: -x[1])[:10]
    print("\nTop 10 zones by confirmed cases:")
    for zone, count in top:
        prov = ZONE_PROVINCE.get(zone, "?")
        print(f"  {zone} ({prov}): {count}")


def main():
    parser = argparse.ArgumentParser(
        description="Fetch INRB-UMIE Ebola data and output cases.csv rows")
    parser.add_argument('--summary', action='store_true',
                        help='Print summary statistics')
    parser.add_argument('--cache-dir', type=str,
                        default=str(Path(__file__).parent.parent / '.cache' / 'inrb'),
                        help='Cache directory for downloaded CSVs')
    parser.add_argument('--no-cache', action='store_true',
                        help='Disable caching')
    args = parser.parse_args()

    cache_dir = None if args.no_cache else args.cache_dir

    # Step 1: Fetch all CSV files
    print(f"Fetching data from INRB-UMIE/Ebola_DRC_2026 ...", file=sys.stderr)
    all_data = {}
    for name, url in FILES.items():
        try:
            print(f"  {name}: {url.split('/')[-1]}", file=sys.stderr)
            rows = fetch_csv(url, cache_dir=cache_dir)
            all_data[name] = rows
            print(f"    → {len(rows)} rows", file=sys.stderr)
        except Exception as e:
            print(f"  ERROR fetching {name}: {e}", file=sys.stderr)
            all_data[name] = []

    # Step 2: Compute daily new cases from cumulative data
    print(f"\nComputing daily new cases ...", file=sys.stderr)
    daily_confirmed = compute_daily_new(all_data.get('confirmed', []))
    daily_deaths = compute_daily_new(all_data.get('deaths', []))
    daily_suspected = compute_daily_new(all_data.get('suspected', []))
    daily_susp_deaths = compute_daily_new(all_data.get('susp_deaths', []))

    print(f"  Confirmed: {len(daily_confirmed)} daily new-case rows", file=sys.stderr)
    print(f"  Deaths: {len(daily_deaths)} daily new-death rows", file=sys.stderr)
    print(f"  Suspected: {len(daily_suspected)} daily new-suspected rows", file=sys.stderr)

    # Step 3: Merge into unified rows
    rows = merge_daily_data(
        daily_confirmed, daily_deaths,
        daily_suspected, daily_susp_deaths
    )
    print(f"  Merged: {len(rows)} total rows\n", file=sys.stderr)

    if args.summary:
        print_summary(rows)
    else:
        print_csv(rows)


if __name__ == '__main__':
    main()
