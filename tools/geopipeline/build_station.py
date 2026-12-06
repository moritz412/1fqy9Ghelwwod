"""Bahnhöfe der Stadtbahn: Bahnsteige, Bahnsteigdächer und hochaufgelöstes Gleis-Luftbild.

Quellen (alle dl-de/zero-2.0, Geoportal Berlin):
- Bahnsteigdächer: bDOM (Oberflächenmodell, 1 m) über dem Gleisbett, nur innerhalb der Bahnflächen
  (Umweltatlas Flächennutzung 2024). Züge (< 4,6 m über Gleis) fallen durch die Höhenschwelle heraus.
- Bahnsteige: unter den Dächern, 0,96 m über Gleis (S-Bahn-/Fernbahn-Bahnsteighöhe).
- Gleise: TrueDOP 2024 (WMS) mit 0,2 m/Pixel nur entlang der Bahntrasse.

Ausgabe: game/public/world/station.json, game/public/world/ortho/r_{cx}_{cz}.jpg
"""
import io
import json
import os
import sys
import urllib.request

import numpy as np
from PIL import Image
from scipy import ndimage
from shapely import contains_xy
from shapely.geometry import MultiPoint, box

sys.path.insert(0, os.path.dirname(__file__))
from build_world import AREA, ANCHOR_E, ANCHOR_N, OUT, RAW  # noqa: E402
from build_rail import polys  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

E0, N0 = 384000, 5816000
TILE, HM = 400, 4  # Kachelgröße wie Luftbildkacheln, Rand 4 m
HPX = 2040        # 408 m / 0,2 m
WMS = "https://gdi.berlin.de/services/wms/truedop_2024"


def fetch_hi(rail):
    """Hochaufgelöste Luftbildkacheln entlang der Bahntrasse; außerhalb der Trasse grau (kleinere JPEGs)."""
    corridor = rail.buffer(8)
    tiles = []
    nx, nz = int((AREA[2] - AREA[0]) / TILE), int((AREA[3] - AREA[1]) / TILE)
    for cx in range(nx):
        for cz in range(nz):
            x0, z0 = AREA[0] + cx * TILE - HM, AREA[1] + cz * TILE - HM
            x1, z1 = x0 + TILE + 2 * HM, z0 + TILE + 2 * HM
            e0, e1, n0, n1 = ANCHOR_E + x0, ANCHOR_E + x1, ANCHOR_N - z1, ANCHOR_N - z0
            if not corridor.intersects(box(e0, n0, e1, n1)):
                continue
            fn = os.path.join(OUT, "ortho", f"r_{cx}_{cz}.jpg")
            tiles.append([cx, cz])
            if os.path.exists(fn):
                continue
            url = (f"{WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=truedop_2024&STYLES=&CRS=EPSG:25833"
                   f"&BBOX={e0},{n0},{e1},{n1}&WIDTH={HPX}&HEIGHT={HPX}&FORMAT=image/jpeg")
            im = np.array(Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=180).read())).convert("RGB"))
            # Maske: Pixelzentren in der Trasse
            px = (np.arange(HPX) + 0.5) / HPX * (x1 - x0)
            EE, NN = np.meshgrid(e0 + px, n1 - px)
            m = contains_xy(corridor, EE, NN)
            m = ndimage.binary_dilation(m, iterations=6)
            im[~m] = (118, 112, 104)
            Image.fromarray(im).save(fn, quality=80, optimize=True)
            print("Kachel", cx, cz, os.path.getsize(fn) // 1024, "KB")
    return tiles


def robust_deck(F):
    """Gleisbetthöhe: niedriges Perzentil über ~40 m (auf 2-m-Raster), damit breite Bahnsteigdächer
    und Züge nicht als Gleisbett gelten."""
    h, w = F.shape[0] // 2 * 2, F.shape[1] // 2 * 2
    f2 = F[:h, :w].reshape(h // 2, 2, w // 2, 2).min(axis=(1, 3))
    p = ndimage.percentile_filter(f2, 20, size=21)
    p = ndimage.gaussian_filter(p, 2)
    out = np.repeat(np.repeat(p, 2, 0), 2, 1)
    return np.pad(out, ((0, F.shape[0] - h), (0, F.shape[1] - w)), mode="edge")


def sbahn_tracks(rail, rm, ee, nn, hgt, canopies):
    """Zwei S-Bahn-Gleise als Polylinien: Mittellinie der Bahntrasse (Medialachse), seitlich so versetzt,
    dass die Gleise an den Bahnsteigkanten der erkannten Bahnsteige vorbeiführen."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    # Medialachse auf 2-m-Raster
    m = rm[::2, ::2]
    # Straßenbrücken unterbrechen die Bahnflächen: Lücken bis ~40 m schließen
    m = ndimage.binary_closing(np.pad(m, 12), iterations=10)[12:-12, 12:-12]
    E, N = ee[::2], nn[::2]
    D = ndimage.distance_transform_edt(m)
    Ds = ndimage.gaussian_filter(D, 1.5)
    ridge = m & (Ds >= ndimage.maximum_filter(Ds, size=5) - 0.6) & (D > 1.5)
    ys, xs = np.nonzero(ridge)
    idx = -np.ones(m.shape, int); idx[ys, xs] = np.arange(len(xs))
    rows, cols, w = [], [], []
    for dy in range(-12, 13):
        for dx in range(-12, 13):
            if dx == 0 and dy == 0:
                continue
            y2, x2 = ys + dy, xs + dx
            ok = (y2 >= 0) & (y2 < m.shape[0]) & (x2 >= 0) & (x2 < m.shape[1])
            j = np.full(len(xs), -1); j[ok] = idx[y2[ok], x2[ok]]
            sel = j >= 0
            rows += list(np.nonzero(sel)[0]); cols += list(j[sel]); w += [np.hypot(dx, dy) ** 1.5] * int(sel.sum())
    G = coo_matrix((w, (rows, cols)), shape=(len(xs), len(xs))).tocsr()
    # längster Weg: von westlichstem Punkt aus weitesten Punkt suchen, dann zurück
    from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(G, directed=False)
    big = np.argmax(np.bincount(lab))
    cand = np.nonzero(lab == big)[0]
    d0 = dijkstra(G, indices=int(cand[0]))
    d0[np.isinf(d0)] = -1
    a = int(np.argmax(d0))
    da, pred = dijkstra(G, indices=a, return_predecessors=True)
    da[np.isinf(da)] = -1
    b = int(np.argmax(da))
    print("Medialachse: Punkte", len(xs), "Komponente", len(cand), "Länge", round(float(da[b]) * 2))
    path = [b]
    while path[-1] != a and pred[path[-1]] >= 0:
        path.append(pred[path[-1]])
    P = np.c_[E[xs[path]] - ANCHOR_E, -(N[ys[path]] - ANCHOR_N)][::-1]
    # glätten und gleichmäßig abtasten (4 m)
    for _ in range(3):
        P = np.r_[P[:1], (P[:-2] + 2 * P[1:-1] + P[2:]) / 4, P[-1:]]
    P = ndimage.gaussian_filter1d(P, 6, axis=0, mode="nearest")
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1); s = np.r_[0, np.cumsum(seg)]
    S = np.arange(0, s[-1], 4.0)
    C = np.c_[np.interp(S, s, P[:, 0]), np.interp(S, s, P[:, 1])]
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    Nrm = np.c_[-T[:, 1], T[:, 0]]
    # Versatz der Bahnsteigmitte gegenüber der Mittellinie an jedem Bahnhof (je Bahnhof das längste Dach)
    stations = {}
    for c in canopies:
        k = round(c["c"][0] / 500)
        if k not in stations or c["L"] > stations[k]["L"]:
            stations[k] = c
    keys, offs = [], []
    for c in stations.values():
        i = int(np.argmin(np.linalg.norm(C - np.array(c["c"]), axis=1)))
        keys.append(S[i]); offs.append(float(np.dot(np.array(c["c"]) - C[i], Nrm[i])))
        c["pw"] = min(c["W"], 10)
    order = np.argsort(keys); keys = np.array(keys)[order]; offs = np.array(offs)[order]
    pw = np.array([c["pw"] for c in stations.values()])[order]
    off = np.interp(S, keys, offs) if len(keys) else np.zeros_like(S)
    half = np.interp(S, keys, pw / 2 + 1.75) if len(keys) else np.full_like(S, 6.0)
    # Höhe: Gleisbett (wie Viadukt-Oberseite), geglättet
    hg = ndimage.gaussian_filter(np.where(rm, hgt, 0), 3) / np.maximum(ndimage.gaussian_filter(rm.astype(float), 3), 1e-3)
    out = []
    for side in (-1, 1):
        Q = C + Nrm * (off + side * half)[:, None]
        ci = np.clip(((Q[:, 0] + ANCHOR_E) - ee[0]).astype(int), 0, len(ee) - 1)
        ri = np.clip(((ANCHOR_N - Q[:, 1]) - nn[0]).astype(int), 0, len(nn) - 1)
        y = ndimage.gaussian_filter1d(np.clip(hg[ri, ci], 0.2, 9.0), 3)
        out.append([round(float(v), 2) for v in np.c_[Q[:, 0], y, Q[:, 1]].ravel()])
    print("S-Bahn-Gleise: Länge", round(float(S[-1])), "m, Bahnhöfe", len(keys))
    return out


def main():
    rail = unary_union(polys("nutzung.geojson", lambda p: p.get("typ_klar") in ("Gleiskörper", "Bahnhof und Bahnanlagen ohne Gleiskörper")))
    area = box(ANCHOR_E + AREA[0], ANCHOR_N - AREA[3], ANCHOR_E + AREA[2], ANCHOR_N - AREA[1])
    rail = rail.intersection(area.buffer(40))
    tiles = fetch_hi(rail)

    dom = np.load(os.path.join(RAW, "bdom", "dom.npy"))
    dgm = np.load(os.path.join(RAW, "dgm", "dgm.npy"))
    # Fenster des Spielgebiets im 1-m-Raster (Zeile = Nord - N0)
    c0, c1 = int(ANCHOR_E + AREA[0] - E0) - 60, int(ANCHOR_E + AREA[2] - E0) + 60
    r0, r1 = int(ANCHOR_N - AREA[3] - N0) - 60, int(ANCHOR_N - AREA[1] - N0) + 60
    c0, r0 = max(c0, 0), max(r0, 0)
    D, G = dom[r0:r1, c0:c1], dgm[r0:r1, c0:c1]
    ee = E0 + c0 + 0.5 + np.arange(D.shape[1])
    nn = N0 + r0 + 0.5 + np.arange(D.shape[0])
    EE, NN = np.meshgrid(ee, nn)
    rm = contains_xy(rail, EE, NN)
    # Straßenniveau wie in build_rail (lokales Minimum, geglättet)
    g4 = ndimage.minimum_filter(G[: G.shape[0] // 4 * 4, : G.shape[1] // 4 * 4].reshape(G.shape[0] // 4, 4, G.shape[1] // 4, 4).min(axis=(1, 3)), size=21)
    g4 = ndimage.gaussian_filter(g4, 6)
    ground = np.repeat(np.repeat(g4, 4, 0), 4, 1) + 0.3
    ground = np.pad(ground, ((0, D.shape[0] - ground.shape[0]), (0, D.shape[1] - ground.shape[1])), mode="edge")
    ridx = ndimage.distance_transform_edt(~rm, return_distances=False, return_indices=True)
    deck = robust_deck(D[ridx[0], ridx[1]])
    above = D - deck
    can = rm & (above > 4.6) & (above < 11.0)
    can = ndimage.binary_opening(can, iterations=1)
    can = ndimage.binary_closing(can, iterations=2) & rm
    lab, nl = ndimage.label(can)
    out = []
    for i in range(1, nl + 1):
        ys, xs = np.nonzero(lab == i)
        if len(xs) < 250:
            continue
        pts = np.c_[ee[xs], nn[ys]]
        rect = MultiPoint(pts.tolist()).minimum_rotated_rectangle
        co = np.array(rect.exterior.coords)[:4]
        l1, l2 = np.linalg.norm(co[1] - co[0]), np.linalg.norm(co[2] - co[1])
        L, W = max(l1, l2) + 1, min(l1, l2) + 1
        if L / W < 3 or W > 16:
            continue
        ax = (co[1] - co[0]) if l1 >= l2 else (co[2] - co[1])
        ax = ax / np.linalg.norm(ax)
        c = co.mean(axis=0)
        # Spielkoordinaten: x = E - Anker, z = -(N - Anker)
        roof = float(np.median(D[ys, xs] - ground[ys, xs]))
        deck_y = float(np.median(deck[ys, xs] - ground[ys, xs]))
        if deck_y < 3.0 or not (4.5 < roof - deck_y < 7.5):
            continue  # Bäume, Gebäude auf Bahngelände, Hallen
        out.append({"c": [round(c[0] - ANCHOR_E, 2), round(-(c[1] - ANCHOR_N), 2)],
                    "d": [round(float(ax[0]), 4), round(float(-ax[1]), 4)],
                    "L": round(L, 1), "W": round(W, 1), "roof": round(roof, 2), "deck": round(deck_y, 2)})
        print("Dach", out[-1])
    tracks = sbahn_tracks(rail, rm, ee, nn, deck - ground, out)
    json.dump({"canopies": out, "tracks": tracks, "hi": tiles, "hiSize": TILE + 2 * HM, "hiMargin": HM,
               "source": "bDOM, TrueDOP 2024, Umweltatlas Flächennutzung 2024 (Geoportal Berlin, dl-de/zero-2.0)"},
              open(os.path.join(OUT, "station.json"), "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
