"""Refresh the two profile tables. The viewer only needs the generated files."""
import csv
import io
import json
import math
import struct
from pathlib import Path
from urllib.request import urlopen

DATA = Path(__file__).resolve().parents[1] / "src/data"
BASE = "https://raw.githubusercontent.com/ofrohn/d3-celestial/7e720a3de062059d4c5400a379146a601d9010e0/data/"
XHIP = ("https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=V/137D/XHIP"
        "&-out=HIP,Dist,e_Dist,B-V,Lum,SpType,age,HD&-out.max=unlimited")
NASA = ("https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+hip_name,pl_name,st_teff,"
        "st_rad,st_mass,st_age,disc_year,discoverymethod+from+pscomppars+where+hip_name+is+not+null&format=csv")


def fetch(url):
    with urlopen(url, timeout=120) as response:
        return response.read().decode("utf-8")


def number(value):
    return float(value) if value.strip() else None


def planet_system(planets):
    planets.sort(key=lambda p: (p["disc_year"], p["pl_name"]))
    # One HIP can cover several stars. List all the planets, but never assign the
    # parameters of a companion (HIP 81208 C) or a pair (HIP 79098 AB) to the primary.
    components = {" ".join(p["hip_name"].split()[2:]) for p in planets}
    host = [None] * 4
    if components in ({""}, {"A"}):
        host = [next((number(p[key]) for p in planets if p[key].strip()), None)
                for key in ("st_teff", "st_rad", "st_mass", "st_age")]
    return host + [[[p["pl_name"], p["disc_year"], p["discoverymethod"]] for p in planets]]


def profiles():
    rows = {}
    for line in fetch(XHIP).splitlines():
        if not line.split('\t')[0].strip().isdigit():
            continue
        hip, pc, error, bv, lum, spectrum, age, hd = map(str.strip, line.split('\t'))
        hip = int(hip)
        if hip in rows:
            raise ValueError(f"Duplicate XHIP entry for HIP {hip}")
        rows[hip] = [spectrum, number(pc), number(error), number(bv), number(lum), number(age), hd]
    if len(rows) != 117955:  # VizieR V/137D/XHIP
        raise ValueError("Incomplete XHIP data")
    systems = {}
    for planet in csv.DictReader(io.StringIO(fetch(NASA))):
        prefix, hip, *_ = planet["hip_name"].split()
        if prefix != 'HIP' or not hip.isdigit():
            raise ValueError(f"Unexpected Hipparcos ID for {planet['pl_name']}")
        systems.setdefault(int(hip), []).append(planet)
    if len(systems) < 500:
        raise ValueError("Incomplete NASA planetary systems")
    return rows, {hip: planet_system(planets) for hip, planets in systems.items()}


def build():
    rows, systems = profiles()
    # Same stable sort as build-catalog.mjs. Verify every position against the actual shipped files.
    bright = json.loads((DATA / 'SkyCatalog.js').read_text(encoding='utf-8').split('STAR_ROWS = ')[1].split(';')[0])
    packed = (DATA / 'faint-stars.bin').read_bytes()
    seen = set()
    tables = {}
    for faint in (False, True):
        source = json.loads(fetch(BASE + ('stars.8.json' if faint else 'stars.6.json')))['features']
        stars = sorted((s for s in source if (s['properties']['mag'] > 5) == faint),
                       key=lambda s: s['properties']['mag'])
        if len(packed) % 12 or len(stars) != (len(packed) // 12 if faint else len(bright)):
            raise ValueError("Rebuild the sky catalog first")
        output = []
        for i, star in enumerate(stars):
            hip = int(star["id"])
            if hip in seen:
                raise ValueError(f"Duplicate star at HIP {hip}")
            seen.add(hip)
            ra, dec = star['geometry']['coordinates']
            if faint:
                pair = (math.floor(ra % 360 / 360 * 65535 + .5), math.floor((dec + 90) / 180 * 65535 + .5))
                valid = pair == struct.unpack_from('<HH', packed, i * 12)
            else:
                valid = abs(ra % 360 / 15 - bright[i][0]) < .000051 and abs(dec - bright[i][1]) < .000051
            if not valid:
                raise ValueError(f"Catalog order mismatch at HIP {hip}")
            record = [hip] + rows.get(hip, ['', None, None, None, None, None, ''])
            if hip in systems:
                record.append(systems[hip])
            output.append(record)
        path = DATA / ('faint-profiles.json' if faint else 'star-profiles.json')
        lines = (json.dumps(row, separators=(',', ':'), allow_nan=False) for row in output)
        tables[path] = ('[\n' + ',\n'.join(lines) + '\n]\n', len(output), sum(len(r) == 9 for r in output))

    # A failed download or an invalid row in the second table must leave both snapshots intact.
    for path, (text, count, hosts) in tables.items():
        path.write_text(text, encoding='utf-8')
        print(path.name, count, 'stars,', hosts, 'planet hosts')


if __name__ == '__main__':
    build()
