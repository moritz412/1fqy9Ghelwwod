"""Stadtbahn: Viadukt, Brücken und Gleisbett aus amtlichen Daten (alle dl-de/zero-2.0, Geoportal Berlin).

- Lage:  Umweltatlas Flächennutzung 2024 (c_reale_nutzung_2024: "Gleiskörper", "Bahnhof und Bahnanlagen")
- Höhe:  bDOM (bildbasiertes Oberflächenmodell, 1 m) minus Straßenniveau aus DGM1 (Geländemodell, 1 m)
- Brücken: wo die Bahnfläche über Fahrbahn/Gehweg (Straßenbefahrung) liegt, wird nur ein Überbau gebaut.

Ausgabe game/public/world/rail.bin + rail.json:
  Vertices (16 Byte): Float32 x,y,z | Int8 nx,ny,nz, Art (0 Gleisbett oben, 1 Viaduktwand, 2 Brückenträger, 3 Brückenunterseite)
  Uint32-Indizes. rail.json: {nv, ni, seg: [[x1,z1,x2,z2], ...] Kollisionskanten}
"""
import json
import os
import sys

import numpy as np
from scipy import ndimage
from shapely import contains_xy
from shapely.geometry import box, shape
from shapely.ops import unary_union

sys.path.insert(0, os.path.dirname(__file__))
from build_world import AREA, ANCHOR_E, ANCHOR_N, OUT, RAW  # noqa: E402

CELL = 2.0
E0, N0 = 384000, 5816000  # Ursprung der 1-m-Raster (DOM/DGM)


def polys(fn, pred=lambda p: True):
    fs = json.load(open(os.path.join(RAW, fn)))["features"]
    return [shape(f["geometry"]).buffer(0) for f in fs if pred(f["properties"])]


def robust_deck(F):
    from build_station import robust_deck as rd
    return rd(F)


def main():
    dom = np.load(os.path.join(RAW, "bdom", "dom.npy"))
    dgm = np.load(os.path.join(RAW, "dgm", "dgm.npy"))
    area = box(ANCHOR_E + AREA[0], ANCHOR_N - AREA[3], ANCHOR_E + AREA[2], ANCHOR_N - AREA[1])
    rail = unary_union(polys("nutzung.geojson", lambda p: p.get("typ_klar") in ("Gleiskörper", "Bahnhof und Bahnanlagen ohne Gleiskörper"))).intersection(area.buffer(40))
    street = unary_union(polys("sb/cm_fahrbahn.geojson") + polys("sb/cl_gehweg.geojson") + polys("sb/ch_radweg.geojson") + polys("sb/ck_parkflaeche.geojson"))
    print("Bahnfläche m²", round(rail.area))

    # 1-m-Raster: Zellmittelpunkte
    ee = E0 + 0.5 + np.arange(4000)
    nn = N0 + 0.5 + np.arange(4000)
    EE, NN = np.meshgrid(ee, nn)
    # Straßenniveau: das Spiel ist flach (y = 0 auf der Straße). Im DGM sind Bahndämme enthalten,
    # Straßen sind lokal die tiefsten Flächen: Minimum über ~80 m (auf 4-m-Raster), dann geglättet.
    sm = contains_xy(street, EE, NN)
    g4 = dgm.reshape(1000, 4, 1000, 4).min(axis=(1, 3))
    g4 = ndimage.minimum_filter(g4, size=21)
    g4 = ndimage.gaussian_filter(g4, 6)
    ground = np.repeat(np.repeat(g4, 4, 0), 4, 1) + 0.3
    # Fahrbahnoberkante im Bahnbereich: robuste Höhe (Züge, Oberleitung, Masten unterdrücken)
    rm = contains_xy(rail, EE, NN)
    ridx = ndimage.distance_transform_edt(~rm, return_distances=False, return_indices=True)
    # niedriges Perzentil über ~40 m: Züge, Bahnsteigdächer und Oberleitung fallen heraus
    deck = robust_deck(dom[ridx[0], ridx[1]])
    H = deck - ground

    # 2-m-Zellen im Spielkoordinatensystem
    nx = int((AREA[2] - AREA[0]) / CELL)
    nz = int((AREA[3] - AREA[1]) / CELL)
    xs = AREA[0] + (np.arange(nx) + 0.5) * CELL
    zs = AREA[1] + (np.arange(nz) + 0.5) * CELL
    X, Z = np.meshgrid(xs, zs)  # [iz, ix]
    E = ANCHOR_E + X
    Nn = ANCHOR_N - Z
    inside = contains_xy(rail, E, Nn)
    ci = np.clip((E - E0).astype(int), 0, 3999)
    ri = np.clip((Nn - N0).astype(int), 0, 3999)
    h = np.where(inside, H[ri, ci], 0.0)
    # Bahnhofshallen (Zoo) liefern Dachhöhen: Stadtbahn liegt hier höchstens ~9 m hoch
    h = np.clip(h, 0.15, 9.0)
    m = inside.astype(float)
    h = np.where(inside, ndimage.gaussian_filter(h * m, 3) / np.maximum(ndimage.gaussian_filter(m, 3), 1e-3), 0.0)
    # Bahnhöfe: Gleisbett unter den Bahnsteigen eben (Dachkonstruktionen/Hallen verfälschen das bDOM)
    stf = os.path.join(OUT, "station.json")
    if os.path.exists(stf):
        for c in json.load(open(stf))["canopies"]:
            dx, dz = c["d"]
            u = (X - c["c"][0]) * dx + (Z - c["c"][1]) * dz
            w = -(X - c["c"][0]) * dz + (Z - c["c"][1]) * dx
            sel = inside & (np.abs(u) < c["L"] / 2 + 30) & (np.abs(w) < c["W"] / 2 + 10)
            if sel.sum() > 10:
                lvl = float(np.percentile(h[sel], 30))
                h = np.where(sel, np.minimum(h, lvl + 0.3), h)
                print("Bahnhof eben:", c["c"], round(lvl, 2))
    onstreet = contains_xy(street, E, Nn)
    bridge = inside & onstreet & (h > 2.5)
    # kleine Löcher in Brücken schließen, Einzelzellen entfernen
    bridge = ndimage.binary_closing(bridge, iterations=1) & inside
    print("Zellen", int(inside.sum()), "Brücke", int(bridge.sum()), "max h", round(float(h[inside].max()), 1))

    # Eckhöhen (Mittel benachbarter Bahnzellen) für ein glattes Gleisbett
    pad_h = np.pad(np.where(inside, h, 0), 1)
    pad_i = np.pad(inside.astype(float), 1)
    s = pad_h[:-1, :-1] + pad_h[1:, :-1] + pad_h[:-1, 1:] + pad_h[1:, 1:]
    c = pad_i[:-1, :-1] + pad_i[1:, :-1] + pad_i[:-1, 1:] + pad_i[1:, 1:]
    corner = np.where(c > 0, s / np.maximum(c, 1), 0)  # [nz+1, nx+1]

    verts, index, vmap = [], [], {}

    def v(x, y, z, n, kind):
        key = (round(x, 2), round(y, 2), round(z, 2), n, kind)
        i = vmap.get(key)
        if i is None:
            i = len(verts); vmap[key] = i; verts.append(key)
        return i

    def quad(a, b, c_, d, n, kind):
        ia, ib, ic, id_ = (v(*p, n, kind) for p in (a, b, c_, d))
        index.extend([ia, ib, ic, ia, ic, id_])

    DECK = 1.4
    segs = []
    for iz in range(nz):
        for ix in range(nx):
            if not inside[iz, ix]:
                continue
            x0, x1 = AREA[0] + ix * CELL, AREA[0] + (ix + 1) * CELL
            z0, z1 = AREA[1] + iz * CELL, AREA[1] + (iz + 1) * CELL
            y00, y10, y01, y11 = corner[iz, ix], corner[iz, ix + 1], corner[iz + 1, ix], corner[iz + 1, ix + 1]
            # Oberseite (Normale nach oben; Wicklung gegen den Uhrzeigersinn von oben, z nach Süden)
            quad((x0, y00, z0), (x0, y01, z1), (x1, y11, z1), (x1, y10, z0), (0, 127, 0), 0)
            br = bridge[iz, ix]
            if br:
                quad((x0, y00 - DECK, z0), (x1, y10 - DECK, z0), (x1, y11 - DECK, z1), (x0, y01 - DECK, z1), (0, -127, 0), 3)
            # Kanten: Wand, wo der Nachbar keine Bahnfläche ist (bzw. Widerlager zur Brücke)
            for dx, dz, a, b, n in ((-1, 0, (x0, z1), (x0, z0), (-127, 0, 0)), (1, 0, (x1, z0), (x1, z1), (127, 0, 0)),
                                    (0, -1, (x0, z0), (x1, z0), (0, 0, -127)), (0, 1, (x1, z1), (x0, z1), (0, 0, 127))):
                jx, jz = ix + dx, iz + dz
                nin = 0 <= jx < nx and 0 <= jz < nz and inside[jz, jx]
                nbr = nin and bridge[jz, jx]
                ya = corner[iz + (1 if a[1] == z1 else 0), ix + (1 if a[0] == x1 else 0)]
                yb = corner[iz + (1 if b[1] == z1 else 0), ix + (1 if b[0] == x1 else 0)]
                if not nin:
                    bot_a, bot_b = (ya - DECK, yb - DECK) if br else (0.0, 0.0)
                    if max(ya, yb) < 0.2:
                        continue
                    quad((b[0], bot_b, b[1]), (a[0], bot_a, a[1]), (a[0], ya, a[1]), (b[0], yb, b[1]), n, 2 if br else 1)
                    if not br and max(ya, yb) > 1.0:
                        segs.append((a[0], a[1], b[0], b[1]))
                elif nbr and not br:
                    # Widerlager: massive Zelle grenzt an Brückenzelle
                    quad((b[0], 0.0, b[1]), (a[0], 0.0, a[1]), (a[0], ya - DECK, a[1]), (b[0], yb - DECK, b[1]), n, 1)
                    if max(ya, yb) > 1.0:
                        segs.append((a[0], a[1], b[0], b[1]))

    # Kollisionskanten zu Geraden zusammenfassen
    merged = []
    segs.sort(key=lambda s_: (s_[0] == s_[2], round(s_[1], 1) if s_[1] == s_[3] else round(s_[0], 1), min(s_[0], s_[2]), min(s_[1], s_[3])))
    for s_ in segs:
        a = (min(s_[0], s_[2]), min(s_[1], s_[3]), max(s_[0], s_[2]), max(s_[1], s_[3]))
        if merged:
            m = merged[-1]
            if (a[1] == a[3] == m[1] == m[3] and abs(a[0] - m[2]) < 1e-6) or (a[0] == a[2] == m[0] == m[2] and abs(a[1] - m[3]) < 1e-6):
                merged[-1] = (m[0], m[1], a[2], a[3])
                continue
        merged.append(a)

    rec = np.zeros(len(verts), dtype=[("p", "<f4", 3), ("n", "i1", 4)])
    arr = np.array([k[:3] for k in verts], dtype=np.float32)
    rec["p"] = arr
    rec["n"] = np.array([list(k[3]) + [k[4]] for k in verts], dtype=np.int8)
    with open(os.path.join(OUT, "rail.bin"), "wb") as f:
        f.write(rec.tobytes()); f.write(np.array(index, dtype="<u4").tobytes())
    json.dump({"nv": len(verts), "ni": len(index), "seg": [[round(c_, 2) for c_ in m] for m in merged],
               "source": "Umweltatlas Flächennutzung 2024, bDOM, DGM1, Straßenbefahrung (Geoportal Berlin, dl-de/zero-2.0)"},
              open(os.path.join(OUT, "rail.json"), "w"), separators=(",", ":"))
    print("rail: Vertices", len(verts), "Dreiecke", len(index) // 3, "Kollisionskanten", len(merged),
          "MB", round(os.path.getsize(os.path.join(OUT, "rail.bin")) / 1e6, 2))


if __name__ == "__main__":
    main()
