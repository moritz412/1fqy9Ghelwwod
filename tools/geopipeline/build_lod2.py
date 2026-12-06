"""LoD2-Gebäudemodelle Berlin (CityGML, dl-de/zero-2.0) -> Spielmesh.

Eingabe:  data/raw/lod2/LoD2_33_*_BE.xml  (Kacheln 1x1 km von gdi.berlin.de/data/a_lod2/atom)
          game/public/world/buildings.json (ALKIS-Grundrisse aus build_world.py, für Stil/Adresse)
Ausgabe:  game/public/world/lod2.bin + lod2.json

Format lod2.bin (little endian), nach 400-m-Chunks sortiert, Indizes je Chunk ab 0:
  Vertices (12 Byte): Int16 x,y,z (dm, relativ zum Chunk-Ursprung o; y über Gebäudeboden) | Uint16 Gebäude
                      | Int8 nx,ny,nz (×127), Int8 Dach (1) / Wand (0)
  danach Uint32-Indizes aller Chunks.
lod2.json: chunks [{c, o:[x,z], v, nv, i, ni}], b: [[alkisIndex, height_dm, roofType, ground_dm]]
"""
import glob
import json
import math
import os
import struct
import sys

import mapbox_earcut as earcut
import numpy as np
from lxml import etree
from shapely.geometry import Polygon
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
    chunks = {}          # (cx,cz) -> list of arrays (pos, uv, nrm, bid)
    stats = {"bld": 0, "tri": 0, "skip": 0}
    files = sorted(glob.glob(os.path.join(ROOT, "data", "raw", "lod2", "LoD2_33_*_BE.xml")))
    for fn in files:
        for _, el in etree.iterparse(fn, tag=B + "Building", huge_tree=True):
            surf = {"wall": [], "roof": [], "ground": []}
            for tag, key in ((B + "WallSurface", "wall"), (B + "RoofSurface", "roof"), (B + "GroundSurface", "ground")):
                for s in el.iter(tag):
                    surf[key] += rings_of(s)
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
            ground = min(r[0][:, 2].min() for r in surf["ground"]) if surf["ground"] else V[:, 2].min()
            top = V[:, 2].max()
            # passender ALKIS-Grundriss (größte Überlappung)
            fp = None
            for r, _ in surf["ground"]:
                try:
                    p = Polygon(r[:, :2]).buffer(0)
                    fp = p if fp is None else fp.union(p)
                except Exception:
                    pass
            ai = -1
            if fp is not None and not fp.is_empty:
                best = 0.0
                for j in atree.query(fp):
                    a = fp.intersection(apolys[j]).area
                    if a > best:
                        best, ai = a, int(j)
            bid = len(buildings)
            buildings.append([ai, int(round((top - ground) * 10)), int(rt), int(round(ground * 10))])
            stats["bld"] += 1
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
                    roof = 1 if (key == "roof" and abs(ny) >= 0.2) else 0
                    nrm = np.tile([int(round(nx * 127)), int(round(ny * 127)), int(round(nz * 127)), roof], (len(P), 1))
                    chunks.setdefault((cx, cz), []).append((np.stack([x, y, z], 1), tri, nrm, np.full(len(P), bid)))
                    stats["tri"] += len(tri)
        print(os.path.basename(fn), stats, flush=True)

    order = sorted(chunks)
    meta_chunks, vparts, iparts = [], [], []
    vs, is_ = 0, 0
    for k in order:
        ox, oz = AREA[0] + k[0] * CHUNK, AREA[1] + k[1] * CHUNK
        base, nv, ni = 0, 0, 0
        for pos, tri, nrm, b in chunks[k]:
            q = np.round(np.stack([(pos[:, 0] - ox) * 10, pos[:, 1] * 10, (pos[:, 2] - oz) * 10], 1)).astype("<i2")
            rec = np.zeros(len(pos), dtype=[("p", "<i2", 3), ("b", "<u2"), ("n", "i1", 4)])
            rec["p"], rec["b"], rec["n"] = q, b, nrm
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
