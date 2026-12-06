#!/usr/bin/env python3
"""PROJECT BERLIN – Geodatenpipeline.

Liest amtliche Berliner Geodaten (Geoportal Berlin, Datenlizenz Deutschland Zero 2.0)
aus data/raw/ und schreibt kompakte Spielwelt-Dateien nach game/public/world/.

Koordinaten: ETRS89/UTM33N (EPSG:25833). Lokales Spielsystem: Ursprung = Eingang
Kantstraße 103, x = Ost, z = Süd (z = -(N - N0)), 1 Einheit = 1 m. Ausgabe in
Dezimetern (Ganzzahlen), damit die Dateien klein bleiben.

Aufruf: python3 tools/geopipeline/build_world.py
"""
from __future__ import annotations

import json
import math
import os
import random
import sys
from collections import defaultdict

from shapely.geometry import LineString, MultiLineString, Point, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "game", "public", "world")

# Hauseingang Kantstraße 103 (Straßenbefahrung, Gebäudeeingang Pk_2015-07-05_168543)
ANCHOR_E, ANCHOR_N = 384844.63 + 3.5, 5818727.43 + 13.4
# Spielgebiet (lokale Meter): Kaiser-Friedrich-Str. bis Breitscheidplatz, Kantstraße bis Ku'damm
AREA = (-540.0, -330.0, 2640.0, 1020.0)  # xmin, zmin, xmax, zmax

random.seed(103)


def load(name: str) -> list:
    path = os.path.join(RAW, name)
    with open(path, encoding="utf-8") as f:
        return json.load(f)["features"]


def loc(e: float, n: float) -> tuple[float, float]:
    return e - ANCHOR_E, -(n - ANCHOR_N)


def in_area(x: float, z: float) -> bool:
    return AREA[0] <= x <= AREA[2] and AREA[1] <= z <= AREA[3]


def dm(v: float) -> int:
    return int(round(v * 10))


def ring_out(coords) -> list[int]:
    """Ring -> flache Liste lokaler Dezimeter, ohne Schlusspunkt, gegen den Uhrzeigersinn (in x/z)."""
    pts = [loc(e, n) for e, n, *_ in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    out: list[int] = []
    last = None
    for x, z in pts:
        p = (dm(x), dm(z))
        if p != last:
            out.extend(p)
            last = p
    return out


def polys_of(geom):
    if geom is None or geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    if geom.geom_type in ("MultiPolygon", "GeometryCollection"):
        return [g for g in geom.geoms if g.geom_type == "Polygon"]
    return []


def poly_out(p, tol=0.12) -> list[list[int]] | None:
    p = p.simplify(tol, preserve_topology=True)
    if p.is_empty or p.area < 0.3:
        return None
    rings = [ring_out(p.exterior.coords)]
    for h in p.interiors:
        r = ring_out(h.coords)
        if len(r) >= 6:
            rings.append(r)
    if len(rings[0]) < 6:
        return None
    return rings


def centroid_local(geom) -> tuple[float, float]:
    c = geom.representative_point()
    return loc(c.x, c.y)


# ---------------------------------------------------------------- Flächen
def surface_layer(files: list[str], key=None) -> list:
    res = []
    for fn in files:
        for f in load(fn):
            g = shape(f["geometry"])
            for p in polys_of(g):
                x, z = centroid_local(p)
                if not in_area(x, z):
                    continue
                rings = poly_out(p)
                if rings:
                    item = {"r": rings}
                    if key:
                        item["m"] = key(f["properties"])
                    res.append(item)
    return res


def material_code(props) -> int:
    try:
        return int(props.get("material") or 0)
    except ValueError:
        return 0


# ---------------------------------------------------------------- Gebäude
FUNCTION_STYLE = {
    "Wohnhaus": "res",
    "Wohngebäude mit Handel und Dienstleistungen": "mixed",
    "Gebäude für Handel und Dienstleistung mit Wohnen": "mixed",
    "Bürogebäude": "office",
    "Geschäftsgebäude": "office",
    "Gebäude für Handel und Dienstleistungen": "office",
    "Kreditinstitut": "office",
    "Versicherung": "office",
    "Verwaltungsgebäude": "office",
    "Hotel, Motel, Pension": "hotel",
    "Kaufhaus": "store",
    "Parkhaus": "parking",
    "Gebäude zum Parken": "garage",
    "Garage": "garage",
    "Kirche": "church",
    "Allgemein bildende Schule": "public",
}


def buildings() -> list:
    res = []
    for f in load("gebaeude.geojson"):
        pr = f["properties"]
        if pr.get("bezeich") != "AX_Gebaeude":
            continue
        if pr.get("ofl") == 1200:  # unter der Erdoberfläche
            continue
        g = shape(f["geometry"])
        for p in polys_of(g):
            if p.area < 6:
                continue
            x, z = centroid_local(p)
            if not in_area(x, z):
                continue
            rings = poly_out(p, 0.08)
            if not rings:
                continue
            floors = pr.get("aog") or (1 if p.area < 400 else 2)
            func = pr.get("bezgfk") or ""
            style = FUNCTION_STYLE.get(func, "res" if floors >= 4 else "low")
            res.append({
                "r": rings,
                "f": int(floors),
                "s": style,
                "a": (pr.get("namlag") or "").strip(),
                "fn": func,
            })
    return res


# ---------------------------------------------------------------- Punkte
def points(fn: str, extra=None) -> list:
    res = []
    for f in load(fn):
        g = shape(f["geometry"])
        if g.geom_type != "Point":
            g = g.centroid
        x, z = loc(g.x, g.y)
        if not in_area(x, z):
            continue
        item = [dm(x), dm(z)]
        if extra:
            item.extend(extra(f["properties"]))
        res.append(item)
    return res


GENUS = ["LINDE", "AHORN", "PLATANE", "KASTANIE", "EICHE", "ROBINIE", "BIRKE", "ESCHE", "PAPPEL"]


def tree_props(pr):
    h = pr.get("baumhoehe") or 12
    c = pr.get("kronedurch") or 7
    try:
        h = float(h)
        c = float(c)
    except (TypeError, ValueError):
        h, c = 12.0, 7.0
    h = max(3.0, min(h, 32.0))
    c = max(2.0, min(c, 22.0))
    genus = (pr.get("gattung_deutsch") or "").upper()
    gi = next((i for i, n in enumerate(GENUS) if n in genus), len(GENUS))
    return [dm(h), dm(c), gi]


# ---------------------------------------------------------------- Linien
def lines(fn: str, minlen=0.3, extra=None) -> list:
    res = []
    for f in load(fn):
        g = shape(f["geometry"])
        parts = g.geoms if isinstance(g, MultiLineString) else [g]
        for ln in parts:
            if ln.length < minlen:
                continue
            c = ln.interpolate(0.5, normalized=True)
            x, z = loc(c.x, c.y)
            if not in_area(x, z):
                continue
            ln = ln.simplify(0.05)
            flat = []
            for e, n, *_ in ln.coords:
                lx, lz = loc(e, n)
                flat.extend([dm(lx), dm(lz)])
            item = {"p": flat}
            if extra:
                item.update(extra(f["properties"]))
            res.append(item)
    return res


# ---------------------------------------------------------------- Straßennetz
def ray_extent(road_union, road_tree, road_geoms, pt: Point, nx: float, ny: float, maxd=26.0):
    """Abstand (innen, außen) der Fahrbahn entlang eines Strahls; Mittelstreifen werden übersprungen."""
    ray = LineString([(pt.x, pt.y), (pt.x + nx * maxd, pt.y + ny * maxd)])
    idx = road_tree.query(ray)
    segs = []
    for i in idx:
        inter = road_geoms[i].intersection(ray)
        for part in getattr(inter, "geoms", [inter]):
            if part.is_empty or part.geom_type != "LineString":
                continue
            ds = [math.hypot(x - pt.x, y - pt.y) for x, y in part.coords]
            segs.append((min(ds), max(ds)))
    if not segs:
        return None
    segs.sort()
    inner, outer = segs[0]
    if inner > 9:
        return None
    for a, b in segs[1:]:
        if a - outer < 7.5:  # Mittelstreifen/Lücke überbrücken
            outer = max(outer, b)
        else:
            break
    return inner, outer


def street_network(road_geoms, sidewalk_union):
    from shapely.strtree import STRtree as T
    road_tree = T(road_geoms)
    feats = load("c_strassenabschnitte.geojson")
    nodes: dict[str, list] = {}
    segs = []
    for f in feats:
        pr = f["properties"]
        g = shape(f["geometry"])
        ln = g if g.geom_type == "LineString" else (unary_union(g) if g.geom_type != "MultiLineString" else None)
        if ln is None or ln.geom_type != "LineString":
            if g.geom_type == "MultiLineString":
                from shapely.ops import linemerge
                ln = linemerge(g)
                if ln.geom_type != "LineString":
                    continue
            else:
                continue
        mx, mz = loc(*ln.interpolate(0.5, normalized=True).coords[0])
        if not in_area(mx, mz):
            continue
        # Fahrbahnbreite durch Strahlen bestimmen
        inner_l, outer_l = [], []
        for t in (0.2, 0.4, 0.6, 0.8):
            p = ln.interpolate(t, normalized=True)
            p2 = ln.interpolate(min(1.0, t + 0.02), normalized=True)
            dx, dy = p2.x - p.x, p2.y - p.y
            L = math.hypot(dx, dy) or 1
            nx, ny = -dy / L, dx / L
            for sgn in (1, -1):
                r = ray_extent(None, road_tree, road_geoms, p, sgn * nx, sgn * ny)
                if r:
                    inner_l.append(r[0])
                    outer_l.append(r[1])
        if outer_l:
            inner_l.sort(); outer_l.sort()
            inner = inner_l[len(inner_l) // 2]
            outer = outer_l[len(outer_l) // 2]
        else:
            inner, outer = 0.0, 3.0
        cls = pr.get("strassenklasse1") or "V"
        a, b = pr.get("beginnt_bei_vp"), pr.get("endet_bei_vp")
        pts = []
        for e, n, *_ in ln.simplify(0.3).coords:
            x, z = loc(e, n)
            pts.extend([dm(x), dm(z)])
        nodes.setdefault(a, list(ln.coords[0][:2]))
        nodes.setdefault(b, list(ln.coords[-1][:2]))
        segs.append({
            "id": pr.get("dnez__sdatenid"),
            "n": pr.get("strassenname") or "",
            "c": cls,
            "d": pr.get("verkehrsrichtung") or "B",
            "a": a,
            "b": b,
            "w": [round(inner, 1), round(outer, 1)],
            "p": pts,
            "_ln": ln,
        })
    return segs, nodes


def generated_lamps(segs, sidewalk_union, tree_pts):
    """Straßenlaternen (keine amtlichen Daten verfügbar): regelbasiert am Gehwegrand, als 'generiert' markiert."""
    tree_index = STRtree([Point(p) for p in tree_pts]) if tree_pts else None
    lamps = []
    for s in segs:
        ln = s["_ln"]
        if ln.length < 20:
            continue
        outer = s["w"][1]
        spacing = 30.0 if s["c"] in ("II", "III", "IV") else 36.0
        d = spacing / 2
        while d < ln.length:
            for sgn in (1, -1):
                placed = False
                # Gehweg liegt nicht immer direkt hinter der Fahrbahn (Parkstreifen, Baumscheiben):
                # mehrere Abstände und kleine Verschiebungen entlang der Straße probieren.
                for off in (0.7, 1.6, 2.6, 3.8, 5.0):
                    for shift in (0.0, 3.0, -3.0, 6.0, -6.0):
                        dd = d + shift
                        if dd < 0 or dd > ln.length:
                            continue
                        p = ln.interpolate(dd)
                        p2 = ln.interpolate(min(ln.length, dd + 0.5))
                        if p2.distance(p) < 0.1:
                            p2, p = p, ln.interpolate(max(0.0, dd - 0.5))
                        dx, dy = p2.x - p.x, p2.y - p.y
                        L = math.hypot(dx, dy) or 1
                        nx, ny = -dy / L, dx / L
                        q = Point(p.x + sgn * nx * (outer + off), p.y + sgn * ny * (outer + off))
                        if not sidewalk_union.contains(q.buffer(0.3)):
                            continue
                        if tree_index is not None and len(tree_index.query(q.buffer(1.5))):
                            continue
                        x, z = loc(q.x, q.y)
                        if in_area(x, z):
                            lamps.append([dm(x), dm(z), dm(-sgn * nx), dm(sgn * ny)])
                        placed = True
                        break
                    if placed:
                        break
            d += spacing
    return lamps


def pedestrian_paths(segs, sidewalk_union):
    paths = []
    for s in segs:
        ln = s["_ln"]
        if ln.length < 15:
            continue
        off = s["w"][1] + 2.0
        for side in ("left", "right"):
            try:
                o = ln.parallel_offset(off, side, join_style=2)
            except Exception:
                continue
            clipped = o.intersection(sidewalk_union)
            for part in getattr(clipped, "geoms", [clipped]):
                if part.is_empty or part.geom_type != "LineString" or part.length < 14:
                    continue
                flat = []
                for e, n, *_ in part.simplify(0.4).coords:
                    x, z = loc(e, n)
                    flat.extend([dm(x), dm(z)])
                if in_area(flat[0] / 10, flat[1] / 10):
                    paths.append(flat)
    return paths


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    print("Flächen …")
    sb = lambda n: os.path.join("sb", n + ".geojson")
    road = surface_layer([sb("cm_fahrbahn")])
    parking = surface_layer([sb("ck_parkflaeche")], material_code)
    sidewalk = surface_layer([sb("cl_gehweg"), sb("cj_fussgaengerzone"), sb("ci_oeffentlicher_platz")], material_code)
    bike = surface_layer([sb("ch_radweg")])
    green = surface_layer([sb("ce_gruenflaeche"), sb("cf_trennstreifen")])
    treepit = surface_layer([sb("bn_baumscheibe")])
    markarea = surface_layer([sb("bp_fahrbahnmarkierung_flaeche")])
    subway = surface_layer([sb("bm_zugangsbauwerk")])
    shelter = surface_layer([sb("br_fahrgastunterstand")])
    fountain = surface_layer([sb("bv_springbrunnen_zierbrunnen")])

    print("Gebäude …")
    bld = buildings()

    print("Linien und Punkte …")
    marks = lines(sb("be_fahrbahnmarkierunglinie"), 0.2)
    curbs = lines(sb("bd_bordstein"), 0.3)
    benches = lines(sb("bj_sitzbank"), 0.3)
    trees = points("strassenbaeume.geojson", tree_props) + points("anlagenbaeume.geojson", tree_props)
    entrances = points(sb("ao_gebaeudeeingang"))
    lsa = points(sb("at_mast_lsa"))
    columns = points(sb("ag_werbesaeule"))
    bins = points(sb("ah_abfallbehaelter_muellbox"))
    bollards = points(sb("av_poller"))
    racks = points(sb("bq_fahrradstaender"))
    hydrants = points(sb("aq_hydrant"))
    mailboxes = points(sb("ak_briefkasten"))
    phones = points(sb("ba_telefonzelle_telefonstele"))
    clocks = points(sb("ad_uhr"))
    def vkz(pr):
        raw = str(pr.get("vkz_zeiche") or "").split(",")[0].strip().split("-")[0]
        try:
            return [int(raw)]
        except ValueError:
            return [0]
    signs = points(sb("aa_verkehrszeichen"), vkz)

    print("Straßennetz …")
    road_geoms = []
    for f in load(sb("cm_fahrbahn")):
        road_geoms.extend(polys_of(shape(f["geometry"])))
    side_geoms = []
    for fn in ("cl_gehweg", "cj_fussgaengerzone", "ci_oeffentlicher_platz"):
        for f in load(sb(fn)):
            side_geoms.extend(polys_of(shape(f["geometry"])))
    sidewalk_union = unary_union([g.buffer(0.05) for g in side_geoms])
    segs, nodes = street_network(road_geoms, sidewalk_union)

    # Ampelkreuzungen: Knoten mit mind. 2 LSA-Masten im Umkreis von 28 m
    lsa_pts = [Point(ANCHOR_E + p[0] / 10, ANCHOR_N - p[1] / 10) for p in lsa]
    lsa_tree = STRtree(lsa_pts) if lsa_pts else None
    node_out = {}
    for nid, (e, n) in nodes.items():
        x, z = loc(e, n)
        signal = 0
        if lsa_tree is not None:
            signal = int(len(lsa_tree.query(Point(e, n).buffer(28))) >= 2)
        node_out[nid] = [dm(x), dm(z), signal]

    tree_pts = [(ANCHOR_E + t[0] / 10, ANCHOR_N - t[1] / 10) for t in trees]
    lamps = generated_lamps(segs, sidewalk_union, tree_pts)
    peds = pedestrian_paths(segs, sidewalk_union)
    for s in segs:
        del s["_ln"]

    def dump(name, obj):
        path = os.path.join(OUT, name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        print(f"  {name}: {os.path.getsize(path) / 1e6:.2f} MB")

    dump("ground.json", {
        "road": road, "parking": parking, "sidewalk": sidewalk, "bike": bike, "green": green,
        "treepit": treepit, "markarea": markarea, "subway": subway, "shelter": shelter, "fountain": fountain,
    })
    dump("buildings.json", bld)
    dump("lines.json", {"marks": [m["p"] for m in marks], "curbs": [c["p"] for c in curbs], "benches": [b["p"] for b in benches]})
    dump("points.json", {
        "trees": trees, "entrances": entrances, "lsa": lsa, "columns": columns, "bins": bins,
        "bollards": bollards, "racks": racks, "hydrants": hydrants, "mailboxes": mailboxes,
        "phones": phones, "clocks": clocks, "signs": signs, "lamps": lamps,
    })
    dump("streets.json", {"segments": segs, "nodes": node_out, "peds": peds})
    meta = {
        "anchor_utm33": [ANCHOR_E, ANCHOR_N],
        "crs": "EPSG:25833",
        "unit": "dm",
        "area": AREA,
        "sources": [
            "Geoportal Berlin / ALKIS Berlin Gebäude (dl-de/zero-2-0)",
            "Geoportal Berlin / Straßenbefahrung (dl-de/zero-2-0)",
            "Geoportal Berlin / Detailnetz Berlin (dl-de/zero-2-0)",
            "Geoportal Berlin / Baumbestand Berlin (dl-de/zero-2-0)",
        ],
        "generated": ["lamps", "peds"],
        "counts": {"buildings": len(bld), "trees": len(trees), "segments": len(segs), "lamps": len(lamps), "peds": len(peds)},
    }
    dump("meta.json", meta)
    print(meta["counts"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
