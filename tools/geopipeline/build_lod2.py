"""LoD2-Gebäudemodelle Berlin (CityGML, dl-de/zero-2.0) -> Spielmesh.

Eingabe:  data/raw/lod2/LoD2_33_*_BE.xml  (Kacheln 1x1 km von gdi.berlin.de/data/a_lod2/atom)
          game/public/world/buildings.json (ALKIS-Grundrisse aus build_world.py, für Stil/Adresse)
Ausgabe:  game/public/world/lod2.bin + lod2.json

Format lod2.bin (little endian), nach 400-m-Chunks sortiert, Indizes je Chunk ab 0:
  Vertices (14 Byte): Int16 x,y,z (dm, relativ zum Chunk-Ursprung o; y über Gebäudeboden) | Uint16 Gebäude
                      | Int8 nx,ny,nz (×127), Int8 Flags (1 Dach, 2 Nachbarwand, 4 Gesims) | Uint16 Nachbarhöhe dm
  danach Uint32-Indizes aller Chunks.
lod2.json: chunks [{c, o:[x,z], v, nv, i, ni}], b: [[alkisIndex, height_dm, roofType, ground_dm]]
"""
import glob
import json
import math
import os
import pickle
import struct
import sys

import mapbox_earcut as earcut
import numpy as np
from lxml import etree
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

sys.path.insert(0, os.path.dirname(__file__))
from build_world import AREA, ANCHOR_E, ANCHOR_N, OUT, ROOT  # noqa: E402

NS = {"bldg": "http://www.opengis.net/citygml/building/1.0", "gml": "http://www.opengis.net/gml"}
B = "{%s}" % NS["bldg"]
G = "{%s}" % NS["gml"]
CHUNK = 400.0


def rings_of(surface):
    """Alle Polygone einer Fläche: Liste von (Außenring, [Innenringe]) als Nx3-Arrays (lokal, y oben)."""
    out = []
    for poly in surface.iter(G + "Polygon"):
        ext = poly.find(f"{G}exterior//{G}posList")
        if ext is None:
            continue
        def arr(pl):
            v = np.array(pl.text.split(), dtype=np.float64).reshape(-1, 3)
            if len(v) > 1 and np.allclose(v[0], v[-1]):
                v = v[:-1]
            return v
        holes = [arr(i) for i in poly.findall(f"{G}interior//{G}posList")]
        out.append((arr(ext), holes))
    return out


def newell(v):
    n = np.zeros(3)
    for i in range(len(v)):
        a, b = v[i], v[(i + 1) % len(v)]
        n += [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]
    L = np.linalg.norm(n)
    return n / L if L > 1e-9 else None


def triangulate(ext, holes):
    """Ebenes 3D-Polygon (UTM: e, n, h) triangulieren. Gibt Dreiecke (k,3,3) und die Normale zurück."""
    n = newell(ext)
    if n is None:
        return None, None
    ax = int(np.argmax(np.abs(n)))
    keep = [i for i in range(3) if i != ax]
    pts = np.vstack([ext] + holes)
    p2 = pts[:, keep]
    ends = np.cumsum([len(ext)] + [len(h) for h in holes]).astype(np.uint32)
    try:
        idx = earcut.triangulate_float64(p2, ends)
    except Exception:
        return None, None
    if len(idx) < 3:
        return None, None
    tri = np.asarray(idx, dtype=np.int64).reshape(-1, 3)
    t = pts[tri]
    # Wicklung an der Normalen ausrichten
    c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    flip = (c @ n) < 0
    tri[flip] = tri[flip][:, ::-1]
    return (pts, tri), n


def add_cornice(chunks, a, b, hx, hy, ground, bid, stats):
    """Traufgesims als Profil (Unterseite, Front, Oberseite) entlang der Kante a-b (UTM), nach außen (hx, hy)."""
    D, H = 0.42, 0.55
    pts = []
    for (e, n_, h) in (a, b):
        x = e - ANCHOR_E; z = -(n_ - ANCHOR_N); y = h - ground
        pts.append((x, y, z))
    ox, oz = hx * D, -hy * D
    (x1, y1, z1), (x2, y2, z2) = pts
    yb = y1 - H
    # Vertices: Wand unten, außen unten, außen oben, Wand oben
    quads = [
        ((x1, yb, z1), (x2, yb, z2), (x2 + ox, yb + 0.1, z2 + oz), (x1 + ox, yb + 0.1, z1 + oz), (0, -127, 0)),
        ((x1 + ox, yb + 0.1, z1 + oz), (x2 + ox, yb + 0.1, z2 + oz), (x2 + ox, y2 + 0.08, z2 + oz), (x1 + ox, y1 + 0.08, z1 + oz), (int(hx * 127), 0, int(-hy * 127))),
        ((x1 + ox, y1 + 0.08, z1 + oz), (x2 + ox, y2 + 0.08, z2 + oz), (x2, y2 + 0.12, z2), (x1, y1 + 0.12, z1), (0, 127, 0)),
    ]
    for q in quads:
        P = np.array(q[:4], dtype=np.float64)
        n = np.array(q[4])
        # Wicklung an Normale anpassen
        c = np.cross(P[1] - P[0], P[2] - P[0])
        tri = np.array([[0, 1, 2], [0, 2, 3]]) if c @ n > 0 else np.array([[0, 2, 1], [0, 3, 2]])
        cx = int(math.floor((P[:, 0].mean() - AREA[0]) / CHUNK)); cz = int(math.floor((P[:, 2].mean() - AREA[1]) / CHUNK))
        nrm = np.tile([n[0], n[1], n[2], 4], (4, 1))
        chunks.setdefault((cx, cz), []).append((P, tri, nrm, np.full(4, bid), np.zeros(4)))
    stats["cornice"] += 1


def main():
    alkis = json.load(open(os.path.join(OUT, "buildings.json")))
    apolys = []
    for b in alkis:
        r = b["r"][0]
        pts = [(ANCHOR_E + r[i] / 10, ANCHOR_N - r[i + 1] / 10) for i in range(0, len(r), 2)]
        apolys.append(Polygon(pts).buffer(0) if len(pts) >= 3 else Polygon())
    atree = STRtree(apolys)

    e0, e1 = ANCHOR_E + AREA[0] - 30, ANCHOR_E + AREA[2] + 30
    n0, n1 = ANCHOR_N - AREA[3] - 30, ANCHOR_N - AREA[1] + 30

    buildings = []       # [alkisIdx, height_dm, roofType, ground_dm]
    chunks = {}          # (cx,cz) -> list of arrays (pos, tri, nrm, bid, nbh)
    stats = {"bld": 0, "tri": 0, "skip": 0, "party": 0, "cornice": 0}
    cache = os.path.join(ROOT, "data", "raw", "lod2", "parsed.pkl")
    if os.path.exists(cache):
        parsed = pickle.load(open(cache, "rb"))
    else:
        parsed = []
        files = sorted(glob.glob(os.path.join(ROOT, "data", "raw", "lod2", "LoD2_33_*_BE.xml")))
        for fn in files:
            for _, el in etree.iterparse(fn, tag=B + "Building", huge_tree=True):
                surf = {"wall": [], "roof": [], "ground": []}
                for tag, key in ((B + "WallSurface", "wall"), (B + "RoofSurface", "roof"), (B + "GroundSurface", "ground")):
                    for s_ in el.iter(tag):
                        surf[key] += rings_of(s_)
                rt = el.findtext(B + "roofType") or "0"
                el.clear()
                while el.getprevious() is not None:
                    del el.getparent()[0]
                allv = [r[0] for k in surf for r in surf[k]]
                if not allv:
                    continue
                V = np.vstack(allv)
                ce, cn = V[:, 0].mean(), V[:, 1].mean()
                if not (e0 <= ce <= e1 and n0 <= cn <= n1):
                    continue
                parsed.append((surf, rt))
            print(os.path.basename(fn), len(parsed), flush=True)
        pickle.dump(parsed, open(cache, "wb"))

    # Phase 1: Grundrisse und Höhen aller Gebäude (für Nachbarschaft/Brandwände)
    info = []
    for surf, rt in parsed:
        V = np.vstack([r[0] for k in surf for r in surf[k]])
        ground = min(r[0][:, 2].min() for r in surf["ground"]) if surf["ground"] else V[:, 2].min()
        top = V[:, 2].max()
        walltop = max((r[0][:, 2].max() for r in surf["wall"]), default=top)
        fp = None
        for r, _ in surf["ground"]:
            try:
                p = Polygon(r[:, :2]).buffer(0)
                fp = p if fp is None else fp.union(p)
            except Exception:
                pass
        if fp is None or fp.is_empty:
            fp = Polygon()
        info.append((ground, top, fp))
    fps = [i[2] for i in info]
    ftree = STRtree(fps)

    def neighbour_height(bid, mx, my, nx_, ny_, ground):
        """Höhe (über eigenem Boden) des Nachbargebäudes direkt vor der Wand, sonst -1."""
        best = -1.0
        for d in (0.4, 0.9):
            pt = Point(mx + nx_ * d, my + ny_ * d)
            for j in ftree.query(pt):
                if j != bid and fps[j].contains(pt):
                    best = max(best, info[j][1] - ground)
            if best >= 0:
                return best
        return best

    for bid, (surf, rt) in enumerate(parsed):
        ground, top, fp = info[bid]
        ai = -1
        if not fp.is_empty:
            best = 0.0
            for j in atree.query(fp):
                a = fp.intersection(apolys[j]).area
                if a > best:
                    best, ai = a, int(j)
        buildings.append([ai, int(round((top - ground) * 10)), int(rt), int(round(ground * 10))])
        stats["bld"] += 1
        tall = (top - ground) > 12.0
        for key in ("wall", "roof"):
            for ext, holes in surf[key]:
                res, n = triangulate(ext, holes)
                if res is None:
                    stats["skip"] += 1
                    continue
                P, tri = res
                x = P[:, 0] - ANCHOR_E
                z = -(P[:, 1] - ANCHOR_N)
                y = P[:, 2] - ground
                nx, ny, nz = n[0], n[2], -n[1]
                cx = int(math.floor((x.mean() - AREA[0]) / CHUNK))
                cz = int(math.floor((z.mean() - AREA[1]) / CHUNK))
                flags = 1 if (key == "roof" and abs(ny) >= 0.2) else 0
                nbh = 0
                if key == "wall" and abs(ny) < 0.3:
                    L = math.hypot(n[0], n[1]) or 1.0
                    hx, hy = n[0] / L, n[1] / L
                    base = ext[ext[:, 2] < ext[:, 2].min() + 0.5]
                    mx, my = base[:, 0].mean(), base[:, 1].mean()
                    h = neighbour_height(bid, mx, my, hx, hy, ground)
                    if h >= 0:
                        flags |= 2; nbh = int(round(min(h, 600) * 10)); stats["party"] += 1
                    # Traufgesims: obere waagerechte Kante der Wand (nur freie Wände hoher Häuser)
                    if tall and not (flags & 2):
                        ymax = ext[:, 2].max()
                        topv = ext[np.abs(ext[:, 2] - ymax) < 0.05]
                        if len(topv) >= 2:
                            tx_, ty_ = -hy, hx
                            proj = (topv[:, 0] * tx_ + topv[:, 1] * ty_)
                            a = topv[np.argmin(proj)]; b = topv[np.argmax(proj)]
                            if math.hypot(b[0] - a[0], b[1] - a[1]) > 6.0 and neighbour_height(bid, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, hx, hy, ground) < 0 and not any(fps[j].contains(Point((a[0] + b[0]) / 2 + hx * 8, (a[1] + b[1]) / 2 + hy * 8)) for j in ftree.query(Point((a[0] + b[0]) / 2 + hx * 8, (a[1] + b[1]) / 2 + hy * 8))):
                                add_cornice(chunks, a, b, hx, hy, ground, bid, stats)
                nrm = np.tile([int(round(nx * 127)), int(round(ny * 127)), int(round(nz * 127)), flags], (len(P), 1))
                chunks.setdefault((cx, cz), []).append((np.stack([x, y, z], 1), tri, nrm, np.full(len(P), bid), np.full(len(P), nbh)))
                stats["tri"] += len(tri)
    print(stats, flush=True)

    order = sorted(chunks)
    meta_chunks, vparts, iparts = [], [], []
    vs, is_ = 0, 0
    for k in order:
        ox, oz = AREA[0] + k[0] * CHUNK, AREA[1] + k[1] * CHUNK
        base, nv, ni = 0, 0, 0
        for pos, tri, nrm, b, nbh in chunks[k]:
            q = np.round(np.stack([(pos[:, 0] - ox) * 10, pos[:, 1] * 10, (pos[:, 2] - oz) * 10], 1)).astype("<i2")
            rec = np.zeros(len(pos), dtype=[("p", "<i2", 3), ("b", "<u2"), ("n", "i1", 4), ("h", "<u2")])
            rec["p"], rec["b"], rec["n"], rec["h"] = q, b, nrm, nbh
            vparts.append(rec.tobytes())
            iparts.append((tri + base).astype("<u4").tobytes())
            base += len(pos); nv += len(pos); ni += tri.size
        meta_chunks.append({"c": list(k), "o": [ox, oz], "v": vs, "nv": nv, "i": is_, "ni": ni})
        vs += nv; is_ += ni
    vbytes = b"".join(vparts)
    with open(os.path.join(OUT, "lod2.bin"), "wb") as f:
        f.write(vbytes); f.write(b"".join(iparts))
    N = vs
    json.dump({"n": N, "ni": is_, "vbytes": len(vbytes), "chunk": CHUNK, "chunks": meta_chunks, "b": buildings,
               "source": "Geoportal Berlin, 3D-Gebäudemodelle LoD2 (dl-de/zero-2.0)"},
              open(os.path.join(OUT, "lod2.json"), "w"), separators=(",", ":"))
    print("vertices", N, "MB", round(os.path.getsize(os.path.join(OUT, "lod2.bin")) / 1e6, 1), stats)


if __name__ == "__main__":
    main()
