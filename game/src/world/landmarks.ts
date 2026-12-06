// Handgemalte Fassaden für die Häuser rund um Kantstraße 103 (nach Fotos des Spielers nachgezeichnet,
// keine Fotos als Textur). Ladennamen sind fiktiv. Die Grundrisse und Höhen kommen aus ALKIS/LoD2.
import * as THREE from 'three';
import type { AlkisB } from './lod2';
import { facadeUniforms } from './lod2';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Collision } from './collision';

const PX = 48; // Pixel pro Meter

type Ctx = CanvasRenderingContext2D;
interface Painter { W: number; H: number; c: Ctx; e: Ctx; r: Ctx; seed: number }

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function hsh(a: number, b: number) { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }

/** Rechteck in Metern, y von unten. Malt Farbe, Leuchten (nachts) und Rauheit. */
function rect(p: Painter, x: number, y: number, w: number, h: number, col: string, rough = 0.9, emit = '#000') {
  const X = x * PX, Y = (p.H - y - h) * PX, Wd = w * PX, Hd = h * PX;
  p.c.fillStyle = col; p.c.fillRect(X, Y, Wd, Hd);
  p.e.fillStyle = emit; p.e.fillRect(X, Y, Wd, Hd);
  const g = Math.round(rough * 255); p.r.fillStyle = `rgb(${g},${g},${g})`; p.r.fillRect(X, Y, Wd, Hd);
}
function grad(p: Painter, x: number, y: number, w: number, h: number, top: string, bot: string) {
  const g = p.c.createLinearGradient(0, (p.H - y - h) * PX, 0, (p.H - y) * PX); g.addColorStop(0, top); g.addColorStop(1, bot);
  p.c.fillStyle = g; p.c.fillRect(x * PX, (p.H - y - h) * PX, w * PX, h * PX);
}
function arch(p: Painter, x: number, y: number, w: number, h: number, col: string, rough = 0.9) {
  // Rechteck mit Halbkreis oben (Loggia, Bogenfenster)
  const path = (ctx: Ctx) => { ctx.beginPath(); const r = w / 2; ctx.moveTo(x * PX, (p.H - y) * PX); ctx.lineTo(x * PX, (p.H - y - h + r) * PX); ctx.arc((x + r) * PX, (p.H - y - h + r) * PX, r * PX, Math.PI, 0); ctx.lineTo((x + w) * PX, (p.H - y) * PX); ctx.closePath(); };
  path(p.c); p.c.fillStyle = col; p.c.fill();
  path(p.r); const g = Math.round(rough * 255); p.r.fillStyle = `rgb(${g},${g},${g})`; p.r.fill();
  path(p.e); p.e.fillStyle = '#000'; p.e.fill();
}
function noise(p: Painter, x: number, y: number, w: number, h: number, a: number, n = 900) {
  for (let i = 0; i < n; i++) {
    const u = hsh(i, p.seed), v = hsh(p.seed, i * 1.3);
    p.c.fillStyle = hsh(i * 2.1, v) > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    p.c.fillRect((x + u * w) * PX, (p.H - y - v * h) * PX, (0.3 + hsh(u, i) * 1.5) * PX, (0.2 + hsh(i, u) * 0.6) * PX);
  }
}
/** Fenster mit Rahmen, Kreuz, Spiegelung; nachts zufällig beleuchtet. */
function win(p: Painter, x: number, y: number, w: number, h: number, o: { frame?: string; cross?: boolean; sill?: string; archTop?: boolean; key: number } = { key: 0 }) {
  const f = 0.08, frame = o.frame ?? '#eeeeea';
  const lit = hsh(o.key, p.seed) > 0.55;
  const warm = hsh(p.seed, o.key) > 0.5 ? '#ffc47a' : '#ffd9a0';
  if (o.archTop) arch(p, x, y, w, h, frame, 0.5); else rect(p, x, y, w, h, frame, 0.5);
  const gx = x + f, gy = y + f, gw = w - 2 * f, gh = h - 2 * f;
  if (o.archTop) arch(p, gx, gy, gw, gh, '#4a5560', 0.12); else rect(p, gx, gy, gw, gh, '#4a5560', 0.12);
  // Spiegelung von Himmel/Gegenhaus: oben heller, unten dunkler, Vorhang
  p.c.save(); p.c.globalAlpha = 0.85; grad(p, gx, gy, gw, o.archTop ? gh - gw / 2 : gh, '#9fb0bf', '#3d464f'); p.c.restore();
  if (hsh(o.key * 3.1, p.seed) > 0.4) { p.c.fillStyle = 'rgba(235,230,215,0.55)'; p.c.fillRect(gx * PX, (p.H - gy - gh) * PX, gw * 0.28 * PX, gh * 0.9 * PX); }
  if (lit) { p.e.fillStyle = warm; p.e.fillRect(gx * PX, (p.H - gy - gh) * PX, gw * PX, gh * PX); }
  if (o.cross !== false) {
    rect(p, x + w / 2 - 0.04, gy, 0.08, gh, frame, 0.5);
    rect(p, gx, y + h * 0.68, gw, 0.07, frame, 0.5);
  }
  if (o.sill) rect(p, x - 0.08, y - 0.1, w + 0.16, 0.1, o.sill);
  // Laibungsschatten
  p.c.fillStyle = 'rgba(0,0,0,0.22)'; p.c.fillRect(x * PX, (p.H - y - h) * PX, w * PX, 0.12 * PX); p.c.fillRect(x * PX, (p.H - y - h) * PX, 0.1 * PX, h * PX);
}
function sign(p: Painter, x: number, y: number, w: number, h: number, bg: string, fg: string, text: string, font = 'bold', glow = true) {
  rect(p, x, y, w, h, bg, 0.6);
  for (const [ctx, col] of [[p.c, fg], [p.e, glow ? fg : '#000']] as [Ctx, string][]) {
    ctx.save(); ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${font} ${Math.round(h * 0.62 * PX)}px Helvetica, Arial, sans-serif`;
    const mw = ctx.measureText(text).width, s = Math.min(1, (w * 0.92 * PX) / mw);
    ctx.translate((x + w / 2) * PX, (p.H - y - h / 2) * PX); ctx.scale(s, 1); ctx.fillText(text, 0, 0); ctx.restore();
  }
}
/** Schaufenster: Innenraum mit Regalen und Ware, Spiegelung; nachts gedämpft beleuchtet. */
function shopfront(p: Painter, x: number, y: number, w: number, h: number, frame: string, goods: string[], key: number) {
  rect(p, x, y, w, h, frame, 0.4);
  const panes = Math.max(2, Math.round(w / 1.8)), pw = (w - 0.1) / panes;
  for (let i = 0; i < panes; i++) {
    const px = x + 0.1 + i * pw, py = y + 0.4, ph = h - 0.55, gw = pw - 0.1;
    rect(p, px, py, gw, ph, '#3a3633', 0.12, '#6e5a40');
    // Deckenlicht
    p.c.fillStyle = 'rgba(255,240,210,0.25)'; p.c.fillRect(px * PX, (p.H - py - ph) * PX, gw * PX, 0.25 * PX);
    // Regalböden mit Ware
    for (let sh = 0; sh < 4; sh++) {
      const sy = py + 0.15 + sh * 0.55;
      if (sy + 0.4 > py + ph) break;
      rect(p, px + 0.05, sy, gw - 0.1, 0.04, '#7a746c', 0.5, '#3a3020');
      let gx = px + 0.08;
      for (let k = 0; gx < px + gw - 0.25; k++) {
        const iw = 0.08 + hsh(k + key, sh + i * 4) * 0.16, ih = 0.12 + hsh(sh, k * 1.7 + key) * 0.26;
        const c = goods[Math.floor(hsh(k, sh + i + key) * goods.length)];
        rect(p, gx, sy + 0.04, iw, ih, c, 0.6);
        p.e.fillStyle = 'rgba(90,70,45,1)'; p.e.fillRect(gx * PX, (p.H - sy - 0.04 - ih) * PX, iw * PX, ih * PX);
        gx += iw + 0.03;
      }
    }
    // Spiegelung (Gegenseite, Himmel)
    grad(p, px, py, gw, ph, 'rgba(175,190,205,0.45)', 'rgba(60,66,72,0.15)');
    p.c.fillStyle = 'rgba(255,255,255,0.08)';
    p.c.beginPath(); p.c.moveTo((px + gw * 0.2) * PX, (p.H - py - ph) * PX); p.c.lineTo((px + gw * 0.45) * PX, (p.H - py - ph) * PX); p.c.lineTo((px + gw * 0.15) * PX, (p.H - py) * PX); p.c.lineTo((px - gw * 0.1) * PX, (p.H - py) * PX); p.c.fill();
  }
}

function painter(W: number, H: number, seed: number): Painter & { cv: HTMLCanvasElement[] } {
  const cv = [canvas(Math.round(W * PX), Math.round(H * PX)), canvas(Math.round(W * PX), Math.round(H * PX)), canvas(Math.round(W * PX), Math.round(H * PX))];
  return { W, H, seed, c: cv[0].getContext('2d')!, e: cv[1].getContext('2d')!, r: cv[2].getContext('2d')!, cv };
}

// ---------------------------------------------------------------- Fassaden

interface Extra { box: [number, number, number, number, number, number]; col: number; rough?: number; rail?: boolean }
interface Bay { u0: number; u1: number; y0: number; y1: number; d: number }
interface Facade { W: number; H: number; paint: (p: Painter) => void; extras: Extra[]; bays?: Bay[]; plaster?: number }

/** Kantstraße 103: hellgrauer Putz, Balkonachsen über den beiden Läden, über dem Hauseingang ab dem
 *  1. OG ein leicht vorspringender Erker (berlintypisch), dazwischen Einzelfenster. */
function haus103(W: number, H: number): Facade {
  const GF = 4.3, FL = 3.3, N = 5;
  const balc = [4.1, 13.75];
  const bay = { u0: 7.7, u1: 10.9, y0: GF, y1: H - 1.2, d: 0.75 };
  const singles: [number, number][] = [[1.3, 1.1], [6.45, 1.0], [11.65, 0.9], [16.05, 0.9]];
  const extras: Extra[] = [];
  return {
    W, H, extras, bays: [bay], plaster: 0xb5b7b8,
    paint: p => {
      rect(p, 0, 0, W, H, '#b3b5b6');
      noise(p, 0, GF, W, H - GF, 0.035);
      for (let f = 0; f <= N; f++) rect(p, 0, GF + f * FL - 0.12, W, 0.12, f === 0 ? '#9ea0a2' : '#a9abac');
      rect(p, 0, H - 1.2, W, 0.35, '#c6c7c7'); rect(p, 0, H - 0.85, W, 0.85, '#a5a7a8');
      // Erkerfront etwas heller (vorne, mehr Licht)
      rect(p, bay.u0, GF, bay.u1 - bay.u0, bay.y1 - GF, '#bcbebf');
      for (let f = 0; f <= N; f++) rect(p, bay.u0, GF + f * FL - 0.12, bay.u1 - bay.u0, 0.12, '#a9abac');
      for (let f = 0; f < N; f++) {
        const y = GF + f * FL;
        for (const lx of balc) {
          // Balkonnische mit Bogen, Balkontür und Fenster, davor Platte mit massiver Brüstung
          arch(p, lx - 1.35, y + 0.1, 2.7, FL - 0.35, '#7d8184');
          p.c.fillStyle = 'rgba(0,0,0,0.25)'; p.c.fillRect((lx - 1.35) * PX, (p.H - y - FL + 0.3) * PX, 2.7 * PX, 0.5 * PX);
          win(p, lx - 1.05, y + 0.25, 0.9, 2.3, { key: f * 10 + lx, cross: false });
          win(p, lx + 0.15, y + 1.0, 0.9, 1.5, { key: f * 10 + lx + 1 });
          extras.push({ box: [lx - 1.45, y + 0.02, 2.9, 0.16, 0.95, 0], col: 0x9c9ea0 });
          extras.push({ box: [lx - 1.45, y + 0.18, 2.9, 0.9, 0.12, 0.89], col: 0xa4a6a7 });
          if (hsh(f, lx) > 0.35) extras.push({ box: [lx - 1.1, y + 1.08, 2.2, 0.28, 0.22, 0.8], col: hsh(lx, f) > 0.5 ? 0x4c7a36 : 0x6b8a3e });
        }
        // Erker: Fensterpaar
        win(p, 8.0, y + 0.95, 1.2, 1.75, { key: f * 7 + 3, sill: '#9c9ea0' });
        win(p, 9.4, y + 0.95, 1.2, 1.75, { key: f * 7 + 4, sill: '#9c9ea0' });
        for (const [x, w] of singles) win(p, x - w / 2, y + 0.95, w, 1.75, { key: f * 5 + x, sill: '#9c9ea0' });
      }
      // Dachgeschoss: kleine Gauben-Fenster im Attikabereich
      for (const x of [2.0, 5.2, 12.0, 15.0]) win(p, x, H - 0.75, 0.9, 0.6, { key: x * 13, cross: false });
      // Erdgeschoss: dunkle Granitverkleidung, links Plattenladen, Mitte Hauseingang, rechts Kantkiosk
      rect(p, 0, 0, W, GF, '#2d2f31', 0.5);
      noise(p, 0, 0, W, GF, 0.05, 300);
      shopfront(p, 0.5, 0.1, 7.2, 3.0, '#c9cbcc', ['#e0457a', '#45b8e0', '#f2d14b', '#ffffff', '#9a5ee0'], 1);
      sign(p, 0.4, 3.25, 7.4, 0.7, '#b3121e', '#ffffff', 'HANBIT RECORDS · K-POP');
      // Hauseingang (Tür selbst ist ein 3D-Objekt)
      rect(p, 8.55, 0, 1.5, 3.1, '#1d1e20', 0.5);
      rect(p, 8.55, 2.65, 1.5, 0.45, '#5a6068', 0.15);
      shopfront(p, 10.8, 0.1, 5.8, 3.0, '#c9cbcc', ['#d9442b', '#f1c232', '#3b8b3b', '#ffffff', '#2d6fd6', '#a0522d'], 2);
      sign(p, 10.7, 3.25, 6.0, 0.7, '#1f4d3f', '#f2e6c8', 'KANTKIOSK');
      rect(p, 0, GF - 0.3, W, 0.3, '#8e9092');
    },
  };
}

/** Kantstraße 104: Jugendstil, blassgrün, Bogenloggien mit Ziergeländern, senkrechtes Hotelschild. */
function haus104(W: number, H: number): Facade {
  const GF = 4.4, FL = 3.45, N = 5;
  const extras: Extra[] = [];
  const lx = 13.6;
  return {
    W, H, extras,
    paint: p => {
      rect(p, 0, 0, W, H, '#cfd0a8');
      noise(p, 0, GF, W, H - GF, 0.04);
      for (let f = 0; f <= N; f++) rect(p, 0, GF + f * FL - 0.15, W, 0.15, '#b7b98d');
      // Fugenputz im 1. OG
      for (let k = 0; k < 6; k++) rect(p, 0, GF + k * 0.55, W, 0.04, '#bcbe95');
      // Erker-/Loggiaachse mit Bögen
      rect(p, lx - 1.9, GF, 3.8, H - GF - 1.4, '#c5c79c');
      for (let f = 0; f < N; f++) {
        const y = GF + f * FL;
        arch(p, lx - 1.4, y + 0.15, 2.8, FL - 0.35, '#6f7151');
        win(p, lx - 0.95, y + 0.3, 0.95, 2.4, { key: f * 11, cross: false, frame: '#e8e6d8' });
        win(p, lx + 0.15, y + 0.95, 0.95, 1.75, { key: f * 11 + 1, frame: '#e8e6d8' });
        if (f < 4) {
          extras.push({ box: [lx - 1.5, y + 0.02, 3.0, 0.2, 0.75, 0], col: 0xb7b98d });
          extras.push({ box: [lx - 1.5, y + 0.22, 3.0, 0.85, 0.12, 0.66], col: 0x8a8c58 });
        }
        for (const x of [1.4, 3.6, 6.0, 9.4, 16.0]) {
          if (x === 6.0 && f < 3) continue; // Platz für das Hotelschild
          win(p, x - 0.55, y + 0.95, 1.1, 1.85, { key: f * 5 + x, archTop: f === N - 1, frame: '#e8e6d8', sill: '#a9ab80' });
          // Stuckverdachung
          rect(p, x - 0.75, y + 2.88, 1.5, 0.14, '#b2b487');
          p.c.fillStyle = '#a8aa7d'; p.c.beginPath(); p.c.arc(x * PX, (p.H - y - 3.05) * PX, 0.18 * PX, 0, Math.PI * 2); p.c.fill();
        }
      }
      // senkrechtes Schild „HOTEL“
      rect(p, 5.6, GF + 0.4, 0.8, 7.5, '#ece6d6', 0.6);
      const letters = 'HOTEL';
      for (let i = 0; i < 5; i++) sign(p, 5.65, GF + 6.5 - i * 1.45, 0.7, 1.3, '#ece6d6', '#d0306a', letters[i]);
      // Hauptgesims, Attika mit Zierfeldern
      rect(p, 0, H - 1.5, W, 0.25, '#e0e1c0'); rect(p, 0, H - 1.25, W, 1.25, '#c0c294');
      for (let x = 0.6; x < W - 1; x += 2.4) rect(p, x, H - 1.0, 1.6, 0.7, '#b0b285');
      // Erdgeschoss: Hoteleingang links, dunkler Laden rechts
      rect(p, 0, 0, W, GF, '#6c6e58', 0.6);
      rect(p, 1.2, 0, 2.2, 3.2, '#3b2d22', 0.5);
      rect(p, 1.4, 0, 1.8, 2.9, '#5a4330', 0.4, '#3a2a10');
      sign(p, 0.6, 3.4, 4.2, 0.6, '#2d4a3a', '#efe3b5', 'HOTEL AM KANT');
      shopfront(p, 9.6, 0.1, 6.9, 3.0, '#141414', ['#e8e8e8', '#c0c0c0', '#d4af37', '#ffffff'], 3);
      sign(p, 9.5, 3.2, 7.1, 1.0, '#111111', '#f4f4f4', 'Velmor', '600');
      rect(p, 5.2, 0.4, 3.6, 2.7, '#8a8c6c');
      win(p, 5.5, 0.9, 1.3, 1.9, { key: 77, frame: '#e8e6d8' }); win(p, 7.2, 0.9, 1.3, 1.9, { key: 78, frame: '#e8e6d8' });
    },
  };
}

/** Kantstraße 102: Neubau mit dunklen Faserzementplatten, quadratische Fenster, Bar im Erdgeschoss. */
function haus102(W: number, H: number): Facade {
  const GF = 4.0, FL = 3.1, N = 5;
  return {
    W, H, extras: [],
    paint: p => {
      rect(p, 0, 0, W, H, '#4a5057', 0.55);
      // Plattenraster mit Fugen und Nieten
      for (let y = GF; y < H; y += 1.03) rect(p, 0, y, W, 0.03, '#33383d');
      for (let x = 0; x < W; x += 1.24) rect(p, x, GF, 0.03, H - GF, '#33383d');
      for (let y = GF + 0.15; y < H; y += 1.03) for (let x = 0.15; x < W; x += 1.24) { rect(p, x, y, 0.04, 0.04, '#8c949b', 0.3); rect(p, x + 0.94, y, 0.04, 0.04, '#8c949b', 0.3); }
      for (let i = 0; i < 160; i++) { const x = hsh(i, 5) * W, y = GF + hsh(5, i) * (H - GF); rect(p, Math.floor(x / 1.24) * 1.24 + 0.03, Math.floor((y - GF) / 1.03) * 1.03 + GF + 0.03, 1.21, 1.0, `rgba(${hsh(i, 1) > 0.5 ? '255,255,255' : '0,0,0'},0.04)`, 0.55); }
      for (let f = 0; f < N; f++) {
        const y = GF + f * FL;
        for (const [x, w] of [[0.7, 0.55], [2.4, 1.6], [5.4, 1.6], [8.6, 0.55], [10.6, 1.6], [13.8, 1.6]] as [number, number][]) {
          rect(p, x - 0.12, y + 0.85, w + 0.24, 1.75, '#2a2e32', 0.5);
          win(p, x, y + 0.95, w, 1.55, { key: f * 9 + x, frame: '#22262a', cross: w > 1 });
        }
      }
      // Dachterrasse mit Glasbrüstung
      rect(p, 0, H - 0.5, W, 0.5, '#3c4147', 0.5);
      // Erdgeschoss: blaue Kleinmosaikfliesen, Bar
      rect(p, 0, 0, W, GF, '#1d3346', 0.35);
      for (let y = 0; y < GF; y += 0.1) rect(p, 0, y, W, 0.012, '#15283a', 0.35);
      for (let x = 0; x < W; x += 0.1) rect(p, x, 0, 0.012, GF, '#15283a', 0.35);
      rect(p, 0.5, 0, 1.3, 2.6, '#2a2c2e', 0.4); // Hauseingang 102
      sign(p, 0.45, 2.75, 0.5, 0.32, '#1450a0', '#ffffff', '102', 'bold', false);
      shopfront(p, 2.6, 0.1, 9.6, 2.7, '#101418', ['#3a7bd5', '#e04040', '#f0f0f0'], 4);
      sign(p, 2.6, 3.0, 9.6, 0.6, '#0e1a24', '#6fd3e6', 'NACHTSCHICHT · BAR');
      shopfront(p, 13.0, 0.1, 3.6, 2.7, '#101418', ['#6aa84f', '#ffffff'], 5);
    },
  };
}

// ---------------------------------------------------------------- Aufbau

/** Nachkriegs-Eckblock Kaiser-Friedrich-Straße / Stuttgarter Platz: weißer Putz, durchlaufende
 *  Balkonbänder mit hellen Brüstungsplatten, Treppenhäuser mit Glasbausteinbändern, Ladenzeile im EG,
 *  an der Ecke ein Obst- und Gemüsemarkt (Name fiktiv) mit Markise und Kistenauslage. */
function nachkrieg(cornerRight: boolean, shops: [string, string, string][]) {
  return (W: number, H: number): Facade => {
    const GF = 4.0, FL = 2.75;
    const N = Math.max(1, Math.floor((H - GF - 0.5) / FL));
    const top = GF + N * FL;
    const extras: Extra[] = [];
    const B = 6.4, nb = Math.max(1, Math.round(W / B)), bw = W / nb;
    const stairEvery = 4;
    // Markt an der Ecke: die 2 Achsen am Eckende
    const mk = Math.min(2, nb);
    const mU0 = cornerRight ? W - mk * bw : 0, mU1 = cornerRight ? W : mk * bw;
    return {
      W, H, extras, plaster: 0xdedbd2,
      paint: p => {
        rect(p, 0, 0, W, H, '#e0ddd5');
        noise(p, 0, GF, W, H - GF, 0.03, 2400);
        // Attika / Dachkante
        rect(p, 0, top, W, H - top, '#d4d1c9'); rect(p, 0, top, W, 0.18, '#bdbab2');
        for (let b = 0; b < nb; b++) {
          const u = b * bw;
          const stair = b % stairEvery === 2 && b !== nb - 1;
          if (stair) {
            // Treppenhaus: senkrechtes Glasbausteinband über alle Geschosse, Haustür im EG
            rect(p, u + bw / 2 - 0.6, GF + 0.6, 1.2, top - GF - 1.0, '#b9c3c4', 0.2, '#3a3a30');
            p.c.strokeStyle = 'rgba(90,100,100,0.45)'; p.c.lineWidth = 1;
            for (let yy = GF + 0.6; yy < top - 0.4; yy += 0.2) { p.c.beginPath(); p.c.moveTo((u + bw / 2 - 0.6) * PX, (p.H - yy) * PX); p.c.lineTo((u + bw / 2 + 0.6) * PX, (p.H - yy) * PX); p.c.stroke(); }
            for (let xx = -0.6; xx <= 0.6; xx += 0.2) { p.c.beginPath(); p.c.moveTo((u + bw / 2 + xx) * PX, (p.H - GF - 0.6) * PX); p.c.lineTo((u + bw / 2 + xx) * PX, (p.H - top + 0.4) * PX); p.c.stroke(); }
            for (let f = 0; f < N; f++) win(p, u + 0.8, GF + f * FL + 0.85, 1.2, 1.35, { key: b * 31 + f, sill: '#c4c1b8' });
            for (let f = 0; f < N; f++) win(p, u + bw - 2.0, GF + f * FL + 0.85, 1.2, 1.35, { key: b * 37 + f, sill: '#c4c1b8' });
            continue;
          }
          // Balkonzone (links in der Achse) und Fensterzone (rechts)
          const bu0 = u + 0.5, bwid = bw * 0.62;
          for (let f = 0; f < N; f++) {
            const y = GF + f * FL;
            rect(p, bu0, y + 0.05, bwid, FL - 0.1, '#c9c6be');
            noise(p, bu0, y + 0.05, bwid, FL - 0.1, 0.05, 80);
            win(p, bu0 + 0.35, y + 0.2, 0.95, 2.15, { key: b * 13 + f, cross: false });
            win(p, bu0 + 1.55, y + 0.95, bwid - 1.95, 1.4, { key: b * 17 + f });
            win(p, u + bw * 0.62 + 0.9, y + 0.9, bw * 0.38 - 1.3, 1.4, { key: b * 19 + f, sill: '#c4c1b8' });
            // Regenspuren unter der Balkonplatte
            p.c.fillStyle = 'rgba(70,65,55,0.10)'; p.c.fillRect((bu0) * PX, (p.H - y) * PX, bwid * PX, 0.35 * PX);
            // Balkon: Platte, Brüstungsplatte (abwechselnd hell / blassblau), Handlauf
            const panel = (b + f) % 3 === 0 ? 0xb8c8cf : 0xeeece6;
            extras.push({ box: [bu0 - 0.15, y - 0.02, bwid + 0.3, 0.16, 1.25, 0], col: 0xd3d0c8 });
            extras.push({ box: [bu0 - 0.15, y + 0.14, bwid + 0.3, 0.85, 0.06, 1.2], col: panel, rough: 0.6 });
            extras.push({ box: [bu0 - 0.15, y + 0.99, bwid + 0.3, 0.05, 0.08, 1.2], col: 0x6f7476, rough: 0.4 });
            if (hsh(b, f) > 0.55) extras.push({ box: [bu0 + 0.3, y + 1.0, 0.6, 0.35, 0.4, 0], col: hsh(f, b) > 0.5 ? 0x4c7a36 : 0xc04a3a });
          }
        }
        // Erdgeschoss: Ladenzeile, dunkler Sockel, Kragplatte
        rect(p, 0, 0, W, GF, '#3a3c3e', 0.5);
        noise(p, 0, 0, W, GF, 0.05, 600);
        rect(p, 0, GF - 0.35, W, 0.35, '#c8c5bc');
        let si = 0;
        for (let b = 0; b < nb; b++) {
          const u = b * bw;
          if (u + 0.1 >= mU0 && u + bw - 0.1 <= mU1) continue;
          if (b % stairEvery === 2 && b !== nb - 1) {
            rect(p, u + bw / 2 - 0.75, 0, 1.5, 2.6, '#22211f', 0.5); rect(p, u + bw / 2 - 0.65, 0.1, 1.3, 2.4, '#5a6470', 0.15, '#2a2418');
            continue;
          }
          const [name, bg, fg] = shops[si++ % shops.length];
          shopfront(p, u + 0.3, 0.1, bw - 0.6, 2.85, '#9aa0a3', ['#f1c232', '#ffffff', '#c9a26b', '#d9442b', '#7fb3d5'], b * 7 + 1);
          sign(p, u + 0.3, 3.0, bw - 0.6, 0.6, bg, fg, name);
        }
        // Obst- und Gemüsemarkt an der Ecke
        shopfront(p, mU0 + 0.3, 0.1, mU1 - mU0 - 0.6, 2.85, '#d0d3d4', ['#d9442b', '#f1c232', '#3b8b3b', '#f08a24', '#7a2f8a', '#9acd32'], 77);
        sign(p, mU0 + 0.3, 3.0, mU1 - mU0 - 0.6, 0.7, '#1f6b35', '#fff6d0', 'NALAN FRISCHMARKT · OBST · GEMÜSE');
        // Markise und Kistenauslage als 3D
        extras.push({ box: [mU0 + 0.3, 2.85, mU1 - mU0 - 0.6, 0.08, 2.2, 0], col: 0x2f8a46, rough: 0.8 });
        extras.push({ box: [mU0 + 0.3, 2.65, mU1 - mU0 - 0.6, 0.22, 0.05, 2.18], col: 0xf4f1e6, rough: 0.8, rail: false } as Extra);
        const crates = [0xd9442b, 0xf1c232, 0x3b8b3b, 0xf08a24, 0x9acd32, 0x7a2f8a, 0xe86a5a];
        for (let u = mU0 + 0.8, k = 0; u < mU1 - 1.4; u += 1.25, k++) {
          if (Math.abs(u - (mU0 + mU1) / 2) < 0.9) continue; // Eingang frei
          extras.push({ box: [u, 0, 1.1, 0.7, 1.3, 0], col: 0x7a5a3a });
          extras.push({ box: [u + 0.05, 0.7, 0.5, 0.18, 1.2, 0], col: crates[k % crates.length], rough: 0.7 });
          extras.push({ box: [u + 0.55, 0.7, 0.5, 0.18, 1.2, 0], col: crates[(k + 3) % crates.length], rough: 0.7 });
        }
      },
    };
  };
}

/** Gründerzeit-Eckhaus Kaiser-Friedrich-Straße 54A / Stuttgarter Platz 13: cremefarbener Putz mit
 *  Stuckgesimsen und Fensterverdachungen, zwei Erker ab dem 1. OG, schmiedeeiserne Balkone daneben,
 *  im EG an der Ecke ein Restaurant (Name fiktiv) mit Markise und Außentischen. */
function altbauEck(cornerRight: boolean, shops: [string, string, string][]) {
  return (W: number, H: number): Facade => {
    const GF = 4.6, FL = 3.55;
    const N = Math.max(1, Math.min(5, Math.floor((H - GF - 1.2) / FL)));
    const top = GF + N * FL;
    const extras: Extra[] = [];
    const ax = Math.max(4, Math.round(W / 2.9)), aw = W / ax;
    // Erker über je 3 Achsen, nicht direkt an der Ecke
    const bayAx = ax >= 9 ? [1, ax - 4] : [Math.floor((ax - 3) / 2)];
    const bays: Bay[] = bayAx.map(a => ({ u0: a * aw + 0.15, u1: (a + 3) * aw - 0.15, y0: GF + 0.3, y1: top - 0.2, d: 0.85 }));
    const inBay = (a: number) => bayAx.some(b => a >= b && a < b + 3);
    const rU0 = cornerRight ? W - 2 * aw : 0, rU1 = cornerRight ? W : 2 * aw;
    return {
      W, H, extras, bays, plaster: 0xd9ccb0,
      paint: p => {
        rect(p, 0, 0, W, H, '#dccfb2');
        noise(p, 0, GF, W, H - GF, 0.04, 2600);
        // Hauptgesims und Attika
        rect(p, 0, top, W, H - top, '#d2c4a6');
        rect(p, 0, top, W, 0.45, '#e6dcc4'); rect(p, 0, top - 0.12, W, 0.12, '#a8997a');
        for (let u = 0.3; u < W; u += 0.6) rect(p, u, top + 0.05, 0.25, 0.3, '#c8b996');
        for (let f = 0; f < N; f++) {
          const y = GF + f * FL;
          // Stockwerksgesims (Brüstungsband)
          rect(p, 0, y - 0.05, W, 0.22, f === 0 ? '#e3d8c0' : '#d6c9ab'); rect(p, 0, y - 0.08, W, 0.04, '#b0a283');
          for (let a = 0; a < ax; a++) {
            const cx = (a + 0.5) * aw, ww = 1.25, wh = f === 0 ? 2.35 : f === N - 1 ? 1.9 : 2.2;
            // Verdachung: Dreiecksgiebel im 1. OG (Beletage), gerade sonst
            if (f === 0) {
              p.c.fillStyle = '#efe7d4'; p.c.beginPath();
              p.c.moveTo((cx - ww / 2 - 0.2) * PX, (p.H - y - 0.7 - wh - 0.1) * PX);
              p.c.lineTo((cx + ww / 2 + 0.2) * PX, (p.H - y - 0.7 - wh - 0.1) * PX);
              p.c.lineTo(cx * PX, (p.H - y - 0.7 - wh - 0.55) * PX); p.c.closePath(); p.c.fill();
              p.c.strokeStyle = '#a8997a'; p.c.lineWidth = 2; p.c.stroke();
            } else rect(p, cx - ww / 2 - 0.15, y + 0.6 + wh + 0.08, ww + 0.3, 0.16, '#ebe2cc');
            // Faschen um die Fenster
            rect(p, cx - ww / 2 - 0.12, y + 0.48, ww + 0.24, wh + 0.2, '#e8dec8');
            win(p, cx - ww / 2, y + 0.6, ww, wh, { key: a * 11 + f, sill: '#c9bb9a', frame: '#f2efe6' });
            // Balkone (Ziergeländer) an der jeweils mittleren Achse zwischen den Erkern, ab 1. OG
            if (!inBay(a) && a % 3 === 1 && f < N - 1) {
              extras.push({ box: [cx - 1.0, y + 0.05, 2.0, 0.14, 0.75, 0], col: 0xcfc2a4 });
              extras.push({ box: [cx - 1.0, y + 0.19, 2.0, 0.95, 0.03, 0.72], col: 0x2b2d2c, rail: true });
            }
          }
          // Stuckfeld unter den Fenstern
          for (let a = 0; a < ax; a++) rect(p, (a + 0.5) * aw - 0.5, y + 0.2, 1.0, 0.22, '#e3d8bf');
        }
        // Erdgeschoss: Rustika-Putz mit Fugen
        rect(p, 0, 0, W, GF, '#cbbd9c');
        for (let yy = 0.6; yy < GF - 0.3; yy += 0.45) rect(p, 0, yy, W, 0.04, '#a99a79');
        rect(p, 0, GF - 0.35, W, 0.35, '#e0d4ba');
        let si = 0;
        for (let a = 0; a < ax; a++) {
          const u = a * aw;
          if (u + 0.1 >= rU0 && u + aw - 0.1 <= rU1) continue;
          if (a === Math.floor(ax / 2)) {
            // Hauseingang mit Rundbogen
            arch(p, u + aw / 2 - 0.85, 0, 1.7, 3.5, '#4a3a2a', 0.6);
            arch(p, u + aw / 2 - 0.7, 0, 1.4, 3.3, '#6b5236', 0.5);
            rect(p, u + aw / 2 - 0.03, 0, 0.06, 2.6, '#3a2a1a');
            continue;
          }
          const [name, bg, fg] = shops[si++ % shops.length];
          shopfront(p, u + 0.25, 0.1, aw - 0.5, 3.0, '#5a4a3a', ['#e8d8b8', '#ffffff', '#b08850', '#7a4a3a'], a * 5 + 3);
          sign(p, u + 0.25, 3.3, aw - 0.5, 0.55, bg, fg, name);
        }
        // Restaurant an der Ecke: dunkelgrüne Holzfront, goldene Schrift, warmes Licht
        const rw = rU1 - rU0;
        rect(p, rU0 + 0.2, 0.05, rw - 0.4, 3.9, '#1f3a2c', 0.5);
        for (let k = 0; k < 3; k++) {
          const px = rU0 + 0.5 + k * ((rw - 1.0) / 3), pw = (rw - 1.0) / 3 - 0.25;
          rect(p, px, 0.75, pw, 2.4, '#2a2018', 0.12, '#c88a40');
          // Tische / Lampen im Innenraum
          for (let t = 0; t < 2; t++) { rect(p, px + 0.2 + t * pw * 0.5, 0.75, pw * 0.3, 0.7, '#5a3a22', 0.6, '#402810'); }
          p.c.fillStyle = 'rgba(255,200,120,0.35)'; p.c.fillRect(px * PX, (p.H - 3.15) * PX, pw * PX, 0.5 * PX);
          p.e.fillStyle = '#ffb060'; p.e.beginPath(); p.e.arc((px + pw / 2) * PX, (p.H - 2.85) * PX, 0.12 * PX, 0, 7); p.e.fill();
          grad(p, px, 0.75, pw, 2.4, 'rgba(175,190,205,0.35)', 'rgba(60,66,72,0.1)');
        }
        sign(p, rU0 + 0.4, 3.35, rw - 0.8, 0.5, '#1f3a2c', '#e0b85a', 'Restaurant Ottilie', 'italic bold');
        // Markise (rot-creme) und Außenbestuhlung
        extras.push({ box: [rU0 + 0.3, 3.15, rw - 0.6, 0.06, 2.4, 0], col: 0x8e1f22, rough: 0.8 });
        extras.push({ box: [rU0 + 0.3, 2.9, rw - 0.6, 0.25, 0.05, 2.38], col: 0xf0e6d0, rough: 0.8 });
        for (let u = rU0 + 1.0; u < rU1 - 1.0; u += 1.8) {
          extras.push({ box: [u, 0.72, 0.7, 0.04, 0.7, 1.2], col: 0xe8e4dc, rough: 0.5 });
          extras.push({ box: [u + 0.32, 0, 0.06, 0.72, 0.06, 1.52], col: 0x2a2a2a, rough: 0.4 });
          extras.push({ box: [u - 0.4, 0, 0.4, 0.45, 0.4, 1.35], col: 0x5a3a22, rough: 0.7 });
          extras.push({ box: [u + 0.7, 0, 0.4, 0.45, 0.4, 1.35], col: 0x5a3a22, rough: 0.7 });
        }
      },
    };
  };
}

const ALT_SHOPS: [string, string, string][] = [
  ['WEINHANDLUNG REBSTOCK', '#4a1a22', '#e8d6a8'], ['BUCHLADEN SEITENWEISE', '#22384a', '#f2ecdc'],
  ['ANTIQUITÄTEN', '#2e2a24', '#d8c49a'], ['BLUMEN AM PLATZ', '#3f6b3a', '#ffffff'], ['OPTIK KLARSICHT', '#f2f2f0', '#1c2c4a'],
];

const NK_SHOPS: [string, string, string][] = [
  ['BÄCKEREI KORNHAUS', '#7a4a22', '#f6e7c8'], ['WÄSCHEREI PLATZ', '#2b5c8a', '#ffffff'], ['SPÄTI 24', '#151515', '#ffd23f'],
  ['APOTHEKE AM PLATZ', '#c0182a', '#ffffff'], ['IMBISS ÇINAR', '#e3a21a', '#2a1a0a'], ['SCHUH & SCHLÜSSEL', '#3c3c3c', '#e8e8e8'],
  ['FRISEUR LINEA', '#efe6da', '#3a2a1a'], ['HANDY-SERVICE', '#1c6fb5', '#ffffff'],
];

const DEFS: { addr: string; dir?: [number, number]; build: (W: number, H: number) => Facade }[] = [
  { addr: 'Kantstraße 102', build: haus102 },
  { addr: 'Kantstraße 103', build: haus103 },
  { addr: 'Kantstraße 104', build: haus104 },
  { addr: 'Kaiser-Friedrich-Straße 56, 57; Kantstraße 101; Stuttgarter Platz 10, 11', dir: [-1, 0], build: nachkrieg(true, NK_SHOPS) },
  { addr: 'Kaiser-Friedrich-Straße 56, 57; Kantstraße 101; Stuttgarter Platz 10, 11', dir: [0, 1], build: nachkrieg(false, NK_SHOPS.slice(3)) },
  { addr: 'Kaiser-Friedrich-Straße 54A; Stuttgarter Platz 13', dir: [0, 1], build: altbauEck(true, ALT_SHOPS) },
  { addr: 'Kaiser-Friedrich-Straße 54A; Stuttgarter Platz 13', dir: [1, 0], build: altbauEck(false, ALT_SHOPS.slice(2)) },
];

/** Straßenseitige Kante eines Grundrisses (Dezimeter-Ring): die längste nach außen zur Straße (-z) zeigende Kante. */
function frontEdge(r: number[], dir: [number, number]) {
  const n = r.length / 2;
  let best: { a: [number, number]; b: [number, number]; n: [number, number]; s: number } | null = null;
  const inside = (x: number, z: number) => {
    let ins = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2] * 0.1, zi = r[i * 2 + 1] * 0.1, xj = r[j * 2] * 0.1, zj = r[j * 2 + 1] * 0.1;
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
    }
    return ins;
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a: [number, number] = [r[i * 2] * 0.1, r[i * 2 + 1] * 0.1], b: [number, number] = [r[j * 2] * 0.1, r[j * 2 + 1] * 0.1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 6) continue;
    let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (inside(mx + nx * 0.4, mz + nz * 0.4)) { nx = -nx; nz = -nz; }
    const s = (nx * dir[0] + nz * dir[1]) * L;
    if (!best || s > best.s) best = { a, b, n: [nx, nz], s };
  }
  return best!;
}

export function buildLandmarks(group: THREE.Group, buildings: AlkisB[], heights: Map<number, number>, aniso: number) {
  for (const def of DEFS) {
    const idx = buildings.findIndex(b => b.a === def.addr);
    if (idx < 0) continue;
    const e = frontEdge((buildings[idx] as any).r[0], def.dir ?? [0, -1]);
    const [nx, nz] = e.n;
    // Betrachter blickt auf die Fassade: links ist die Kante mit kleinerer Rechts-Koordinate
    const rx = nz, rz = -nx;
    const [L, R] = e.a[0] * rx + e.a[1] * rz < e.b[0] * rx + e.b[1] * rz ? [e.a, e.b] : [e.b, e.a];
    const W = Math.hypot(R[0] - L[0], R[1] - L[1]);
    const H = heights.get(idx) ?? 20;
    const fac = def.build(W, H);
    const p = painter(W, H, idx);
    fac.paint(p);
    const tex = p.cv.map((c, i) => { const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; if (i === 0 || i === 1) t.colorSpace = THREE.SRGBColorSpace; return t; });
    const mat = new THREE.MeshStandardMaterial({ map: tex[0], emissiveMap: tex[1], emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: tex[2], roughness: 1, metalness: 0 });
    const off = 0.05;
    const tx = (R[0] - L[0]) / W, tz = (R[1] - L[1]) / W;
    const P = (u: number, y: number, o: number) => [L[0] + tx * u + nx * (off + o), y, L[1] + tz * u + nz * (off + o)];
    // Fassadenfläche; Erker: Front nach vorne versetzt (gleiche Textur), Seiten/Unterseite in Putzfarbe
    const posA: number[] = [], uvA: number[] = [], nA: number[] = [], ix: number[] = [];
    const quad = (pts: number[][], uv: number[][], nn: [number, number, number]) => {
      const b0 = posA.length / 3;
      for (let i = 0; i < 4; i++) { posA.push(...pts[i]); uvA.push(...uv[i]); nA.push(...nn); }
      ix.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    };
    const UV = (u: number, y: number) => [u / W, y / H];
    quad([P(0, 0, 0), P(W, 0, 0), P(W, H, 0), P(0, H, 0)], [UV(0, 0), UV(W, 0), UV(W, H), UV(0, H)], [nx, 0, nz]);
    const g = new THREE.BufferGeometry();
    const sidePos: number[] = [], sideN: number[] = [], sideIx: number[] = [];
    const squad = (pts: number[][], nn: number[]) => { const b0 = sidePos.length / 3; for (const q of pts) { sidePos.push(...q); sideN.push(...nn); } sideIx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); };
    for (const b of fac.bays ?? []) {
      quad([P(b.u0, b.y0, b.d), P(b.u1, b.y0, b.d), P(b.u1, b.y1, b.d), P(b.u0, b.y1, b.d)], [UV(b.u0, b.y0), UV(b.u1, b.y0), UV(b.u1, b.y1), UV(b.u0, b.y1)], [nx, 0, nz]);
      squad([P(b.u0, b.y0, 0), P(b.u0, b.y0, b.d), P(b.u0, b.y1, b.d), P(b.u0, b.y1, 0)], [-tx, 0, -tz]);
      squad([P(b.u1, b.y0, b.d), P(b.u1, b.y0, 0), P(b.u1, b.y1, 0), P(b.u1, b.y1, b.d)], [tx, 0, tz]);
      squad([P(b.u0, b.y0, 0), P(b.u1, b.y0, 0), P(b.u1, b.y0, b.d), P(b.u0, b.y0, b.d)], [0, -1, 0]);
      squad([P(b.u0, b.y1, b.d), P(b.u1, b.y1, b.d), P(b.u1, b.y1, 0), P(b.u0, b.y1, 0)], [0, 1, 0]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nA, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
    g.setIndex(ix);
    if (sidePos.length) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
      sg.setAttribute('normal', new THREE.Float32BufferAttribute(sideN, 3));
      sg.setIndex(sideIx);
      const sm = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: fac.plaster ?? 0xb0b0b0, roughness: 0.9, side: THREE.DoubleSide }));
      sm.castShadow = true; sm.receiveShadow = true;
      group.add(sm);
    }
    const mesh = new THREE.Mesh(g, mat);
    mat.side = THREE.DoubleSide;
    mesh.receiveShadow = true;
    mesh.onBeforeRender = () => { mat.emissiveIntensity = facadeUniforms.uNight.value * 1.1; };
    group.add(mesh);
    // Balkone, Geländer
    const railTex = (() => {
      const c = canvas(128, 64), x = c.getContext('2d')!;
      x.clearRect(0, 0, 128, 64); x.fillStyle = '#fff';
      x.fillRect(0, 0, 128, 6); x.fillRect(0, 58, 128, 6);
      for (let i = 0; i < 128; i += 10) x.fillRect(i, 0, 3, 64);
      const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
    })();
    // Extras nach Material gebündelt (wenige Drawcalls auch bei langen Blöcken)
    const buckets = new Map<string, { geos: THREE.BufferGeometry[]; ex: Extra }>();
    const rot = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz));
    for (const ex of fac.extras) {
      const [u, y, w, h, d, o] = ex.box;
      const geo = new THREE.BoxGeometry(w, h, ex.rail ? 0.03 : d);
      if (ex.rail) { const uv = geo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w * 1.2); }
      const c = P(u + w / 2, y + h / 2, (ex.rail ? o : d / 2 + (o ?? 0)));
      geo.applyMatrix4(new THREE.Matrix4().makeTranslation(c[0], c[1], c[2]).multiply(rot));
      const key = `${ex.rail ? 1 : 0}|${ex.col}|${ex.rough ?? 0.85}`;
      if (!buckets.has(key)) buckets.set(key, { geos: [], ex });
      buckets.get(key)!.geos.push(geo);
    }
    for (const { geos, ex } of buckets.values()) {
      const m = ex.rail
        ? new THREE.MeshStandardMaterial({ color: ex.col, map: railTex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 })
        : new THREE.MeshStandardMaterial({ color: ex.col, roughness: ex.rough ?? 0.85 });
      const b = new THREE.Mesh(mergeGeometries(geos, false)!, m);
      geos.forEach(g => g.dispose());
      b.castShadow = true; b.receiveShadow = true;
      group.add(b);
    }
  }
}

// ---------------------------------------------------------------- Bahnhof Charlottenburg, Empfangsgebäude

function brick(p: Painter, x: number, y: number, w: number, h: number, base = [122, 58, 44]) {
  rect(p, x, y, w, h, `rgb(${base[0]},${base[1]},${base[2]})`, 0.85);
  const bw = 0.24, bh = 0.075;
  for (let r = 0; r * bh < h; r++) {
    const off = (r % 2) * bw / 2;
    for (let c = -1; c * bw < w; c++) {
      const v = hsh(r * 7.1 + x, c * 3.3 + y) * 0.22 - 0.11;
      const col = base.map(q => Math.max(0, Math.min(255, Math.round(q * (1 + v)))));
      const bx = x + c * bw + off, by = y + r * bh;
      const x0 = Math.max(bx, x), x1 = Math.min(bx + bw - 0.012, x + w);
      if (x1 <= x0) continue;
      p.c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      p.c.fillRect(x0 * PX, (p.H - by - bh + 0.012) * PX, (x1 - x0) * PX, (bh - 0.012) * PX);
    }
  }
}
/** Blau gerahmte Glastüren/Schaufenster wie am Empfangsgebäude. */
function blueFront(p: Painter, x: number, y: number, w: number, h: number, key: number) {
  rect(p, x, y, w, h, '#1d3f7a', 0.4);
  const n = Math.max(1, Math.round(w / 1.3)), pw = w / n;
  for (let i = 0; i < n; i++) {
    const px = x + i * pw + 0.09, ph = h - 0.18;
    rect(p, px, y + 0.09, pw - 0.18, ph, '#2f3438', 0.12, '#806a4a');
    grad(p, px, y + 0.09, pw - 0.18, ph, 'rgba(180,195,210,0.5)', 'rgba(50,55,60,0.2)');
    if (hsh(i, key) > 0.5) rect(p, px, y + 0.09 + ph * 0.55, pw - 0.18, 0.08, '#1d3f7a', 0.4); // Quersprosse
  }
  rect(p, x, y + h - 0.55, w, 0.55, '#1d3f7a', 0.4);
  for (let i = 0; i < w / 0.9; i++) rect(p, x + i * 0.9 + 0.1, y + h - 0.48, 0.7, 0.4, '#3d4a58', 0.3); // Lüftungsgitter
}

export interface HallInfo { x: number; z: number; front: { a: [number, number]; b: [number, number]; nx: number; nz: number } }
export function buildStationHall(group: THREE.Group, buildings: AlkisB[], aniso: number): HallInfo | null {
  const idx = buildings.findIndex(b => b.a === 'Stuttgarter Platz 36');
  if (idx < 0) return null;
  let stairs: HallInfo | null = null;
  const r: number[] = (buildings[idx] as any).r[0];
  const n = r.length / 2;
  const H = 5.2;
  const pts = Array.from({ length: n }, (_, i) => [r[i * 2] * 0.1, r[i * 2 + 1] * 0.1] as [number, number]);
  const inside = (x: number, z: number) => {
    let ins = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
    }
    return ins;
  };
  // längste nach Norden (-z) zeigende Kante = Front zum Platz
  const edges = pts.map((a, i) => {
    const b = pts[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    if (inside((a[0] + b[0]) / 2 + nx * 0.3, (a[1] + b[1]) / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
    return { a, b, L, nx, nz };
  });
  const front = edges.reduce((m, e) => (-e.nz * e.L > -m.nz * m.L ? e : m));
  const east = edges.reduce((m, e) => (e.nx * e.L > m.nx * m.L ? e : m));
  const night = (m: THREE.MeshStandardMaterial, k: number) => { m.onBeforeRender = () => { m.emissiveIntensity = 0.15 + facadeUniforms.uNight.value * k; }; };
  const wall = (e: typeof front, h: number, paint: (p: Painter, W: number) => void, off = 0.04, y0 = 0) => {
    // Betrachter links/rechts wie bei den Wohnhäusern
    const rx = e.nz, rz = -e.nx;
    const [L, R] = e.a[0] * rx + e.a[1] * rz < e.b[0] * rx + e.b[1] * rz ? [e.a, e.b] : [e.b, e.a];
    const W = e.L, p = painter(W, h, Math.round(L[0] * 13));
    paint(p, W);
    const tex = p.cv.map((c, i) => { const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; if (i < 2) t.colorSpace = THREE.SRGBColorSpace; return t; });
    const mat = new THREE.MeshStandardMaterial({ map: tex[0], emissiveMap: tex[1], emissive: 0xffffff, roughnessMap: tex[2], roughness: 1 });
    mat.onBeforeRender = () => { mat.emissiveIntensity = facadeUniforms.uNight.value * 1.1; };
    const tx = (R[0] - L[0]) / W, tz = (R[1] - L[1]) / W;
    const P = (u: number, y: number) => [L[0] + tx * u + e.nx * off, y0 + y, L[1] + tz * u + e.nz * off];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...P(0, 0), ...P(W, 0), ...P(W, h), ...P(0, h)], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([e.nx, 0, e.nz, e.nx, 0, e.nz, e.nx, 0, e.nz, e.nx, 0, e.nz], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
    return { L, R, tx, tz, W };
  };
  for (const e of edges) {
    if (e.L < 0.8) continue;
    if (e === front) {
      const f = wall(e, H, (p, W) => {
        brick(p, 0, 0, W, H);
        rect(p, 0, H - 0.18, W, 0.18, '#d7d7d2', 0.4); // Attika-Abdeckung
        // unter dem Vordach: Schaufenster und Türen, Treppenaufgang
        rect(p, 0, 0, W, 3.0, '#1d3f7a', 0.4);
        blueFront(p, 0.3, 0, W * 0.3, 2.9, 1);
        rect(p, W * 0.3 + 0.5, 0, 2.6, 2.9, '#3a3c3e', 0.6); // Treppe zum Bahnsteig
        for (let s = 0; s < 10; s++) rect(p, W * 0.3 + 0.6, 0.1 + s * 0.25, 2.4, 0.04, '#77797b', 0.6, '#302a20');
        blueFront(p, W * 0.3 + 3.4, 0, W * 0.32, 2.9, 2);
        brick(p, W * 0.62 + 3.6, 0, 1.6, 3.0);
        blueFront(p, W * 0.62 + 5.4, 0, W - (W * 0.62 + 5.6), 2.9, 3);
        sign(p, 1.0, 2.32, 3.4, 0.4, '#101418', '#4cd964', 'ZEITSCHRIFTEN');
        sign(p, W * 0.3 + 3.8, 2.32, 3.0, 0.4, '#101418', '#ff5040', 'BACKSTUBE');
        sign(p, W - 6.0, 2.32, 3.0, 0.4, '#101418', '#ffd040', 'IMBISS');
        // Uhr in der Mitte über dem Vordach
        const cx = W * 0.5, cy = 4.15;
        for (const ctx of [p.c, p.e]) {
          ctx.fillStyle = '#f4f4f0'; ctx.beginPath(); ctx.arc(cx * PX, (p.H - cy) * PX, 0.42 * PX, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#1d3f7a'; ctx.lineWidth = 0.08 * PX; ctx.stroke();
        }
        p.c.strokeStyle = '#111'; p.c.lineWidth = 0.05 * PX; p.c.beginPath();
        p.c.moveTo(cx * PX, (p.H - cy) * PX); p.c.lineTo((cx + 0.2) * PX, (p.H - cy - 0.15) * PX);
        p.c.moveTo(cx * PX, (p.H - cy) * PX); p.c.lineTo((cx - 0.05) * PX, (p.H - cy + 0.32) * PX); p.c.stroke();
        // grüner S-Bahn-Kreis rechts
        p.c.fillStyle = '#1f8a3a'; p.c.beginPath(); p.c.arc((W * 0.82) * PX, (p.H - 4.15) * PX, 0.45 * PX, 0, Math.PI * 2); p.c.fill();
        p.c.fillStyle = '#fff'; p.c.font = `bold ${Math.round(0.65 * PX)}px Helvetica, Arial`; p.c.textAlign = 'center'; p.c.textBaseline = 'middle'; p.c.fillText('S', W * 0.82 * PX, (p.H - 4.13) * PX);
      });
      const su = f.W * 0.3 + 1.8;
      stairs = { x: f.L[0] + f.tx * su + e.nx * 1.0, z: f.L[1] + f.tz * su + e.nz * 1.0, front: { a: e.a, b: e.b, nx: e.nx, nz: e.nz } };
      // Vordach (3 m tief) mit Lichtbändern und blauer Stirnkante
      const ang = Math.atan2(e.nx, e.nz);
      const mid = [(e.a[0] + e.b[0]) / 2 + e.nx * 1.55, (e.a[1] + e.b[1]) / 2 + e.nz * 1.55];
      const under = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.8 });
      const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 0.3 }); night(lamp, 1.6);
      const can = new THREE.Mesh(new THREE.BoxGeometry(e.L, 0.35, 3.1), [under, under, under, under, new THREE.MeshStandardMaterial({ color: 0x1d3f7a, roughness: 0.5 }), under]);
      can.position.set(mid[0], 3.2, mid[1]); can.rotation.y = ang; can.castShadow = true; can.receiveShadow = true; group.add(can);
      for (let u = 1.5; u < e.L - 1; u += 3.2) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.14), lamp);
        l.position.set(f.L[0] + f.tx * u + e.nx * 1.6, 3.0, f.L[1] + f.tz * u + e.nz * 1.6); l.rotation.y = ang; group.add(l);
      }
    } else if (e === east) {
      wall(e, H, (p, W) => {
        brick(p, 0, 0, W, H);
        rect(p, 0, H - 0.18, W, 0.18, '#d7d7d2', 0.4);
        shopfront(p, 0.5, 0.1, W - 1.0, 2.8, '#2a2a2a', ['#e8a33a', '#d64032', '#6aa84f', '#f1c232', '#ffffff'], 9);
        sign(p, 0.5, 3.4, W - 1.0, 0.9, '#7a1f22', '#f6f0e0', 'MARKT AM PLATZ · Obst · Gemüse · Feinkost');
      });
      // rote Markise
      const mid = [(e.a[0] + e.b[0]) / 2 + e.nx * 1.0, (e.a[1] + e.b[1]) / 2 + e.nz * 1.0];
      const aw = new THREE.Mesh(new THREE.BoxGeometry(e.L - 1, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: 0x8a2a2c, roughness: 0.8 }));
      aw.position.set(mid[0], 3.05, mid[1]); aw.rotation.set(0.25, Math.atan2(e.nx, e.nz), 0, 'YXZ'); aw.castShadow = true; group.add(aw);
    } else {
      wall(e, H, (p, W) => {
        brick(p, 0, 0, W, H);
        rect(p, 0, H - 0.18, W, 0.18, '#d7d7d2', 0.4);
        if (e.L > 5 && e.nz < 0.5) blueFront(p, 0.6, 0, Math.min(W - 1.2, 6), 2.8, e.L);
        else if (e.L > 3) for (let u = 1; u < W - 1.5; u += 3) win(p, u, 2.2, 1.1, 1.0, { key: u + e.L, frame: '#1d3f7a', cross: false });
      });
    }
  }
  // Flachdach (LoD2-Körper ist ausgeblendet)
  const shp = new THREE.Shape(pts.map(q => new THREE.Vector2(q[0], q[1])));
  const rg = new THREE.ShapeGeometry(shp).rotateX(Math.PI / 2);
  rg.translate(0, H, 0);
  const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x5f605c, roughness: 0.9, side: THREE.DoubleSide }));
  rm.castShadow = true; rm.receiveShadow = true; group.add(rm);
  // Turm mit Schriftzug „Berlin-Charlottenburg“ am Westende
  const west = edges.filter(e => e.L > 8 && e.L < 12 && e.nz < -0.5)[0];
  if (west) {
    const dirIn = [-west.nx, -west.nz];
    const D = 10.5, TH = 13;
    const a = west.a, b = west.b;
    const c = [b[0] + dirIn[0] * D, b[1] + dirIn[1] * D] as [number, number], d = [a[0] + dirIn[0] * D, a[1] + dirIn[1] * D] as [number, number];
    const faces = [
      { a, b, L: west.L, nx: west.nx, nz: west.nz, front: true },
      { a: b, b: c, L: D, nx: (c[1] - b[1]) / D, nz: -(c[0] - b[0]) / D, front: false },
      { a: c, b: d, L: west.L, nx: -west.nx, nz: -west.nz, front: false },
      { a: d, b: a, L: D, nx: (a[1] - d[1]) / D, nz: -(a[0] - d[0]) / D, front: false },
    ];
    // Normalen der Seiten nach außen
    const cxm = (a[0] + c[0]) / 2, czm = (a[1] + c[1]) / 2;
    for (const f of faces) { const mx = (f.a[0] + f.b[0]) / 2 - cxm, mz = (f.a[1] + f.b[1]) / 2 - czm; if (mx * f.nx + mz * f.nz < 0) { f.nx = -f.nx; f.nz = -f.nz; } }
    for (const f of faces) {
      wall(f, TH, (p, W) => {
        brick(p, 0, 0, W, TH, [128, 64, 48]);
        rect(p, 0, TH - 0.22, W, 0.22, '#d7d7d2', 0.4);
        if (f.front) {
          // blaues Fensterband, Schriftzug, S-Kreis
          rect(p, 0.2, 5.6, W * 0.55, 1.3, '#1d3f7a', 0.4);
          for (let i = 0; i < 4; i++) win(p, 0.35 + i * (W * 0.55 - 0.3) / 4, 5.72, (W * 0.55 - 0.3) / 4 - 0.15, 1.06, { key: i + 40, frame: '#1d3f7a', cross: false });
          for (const [ctx, col] of [[p.c, '#2f9a4a'], [p.e, '#103018']] as [Ctx, string][]) {
            ctx.fillStyle = col; ctx.font = `bold ${Math.round(0.85 * PX)}px Helvetica, Arial, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            ctx.fillText('BERLIN –', 1.1 * PX, (p.H - 10.9) * PX);
            ctx.fillText('CHARLOTTENBURG', 1.1 * PX, (p.H - 9.75) * PX);
          }
          p.c.fillStyle = '#2f9a4a'; p.c.beginPath(); p.c.arc(2.2 * PX, (p.H - 8.1) * PX, 0.85 * PX, 0, Math.PI * 2); p.c.fill();
          p.c.fillStyle = '#fff'; p.c.font = `bold ${Math.round(1.25 * PX)}px Helvetica, Arial`; p.c.textAlign = 'center'; p.c.textBaseline = 'middle'; p.c.fillText('S', 2.2 * PX, (p.H - 8.05) * PX);
        } else win(p, W * 0.4, 9.5, 1.2, 1.4, { key: W, frame: '#1d3f7a', cross: false });
      }, 0.0);
    }
    const roof = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0], TH, a[1]), new THREE.Vector3(b[0], TH, b[1]), new THREE.Vector3(c[0], TH, c[1]), new THREE.Vector3(a[0], TH, a[1]), new THREE.Vector3(c[0], TH, c[1]), new THREE.Vector3(d[0], TH, d[1])]), new THREE.MeshStandardMaterial({ color: 0x6a6a66, side: THREE.DoubleSide }));
    roof.geometry.computeVertexNormals();
    group.add(roof);
  }
  return stairs;
}

// ---------------------------------------------------------------- Gelber Kiosk auf dem Stuttgarter Platz

/** Kleiner gelber Kiosk-Pavillon (Name fiktiv): Flachdach mit Überstand, Verkaufsfenster mit
 *  Zeitungsauslage, Werbeleiste. Steht auf dem Gehweg vor dem Empfangsgebäude. */
export function buildKiosk(group: THREE.Group, collision: Collision, x: number, z: number, ang: number, y0: number, aniso: number) {
  const KW = 4.6, KD = 3.0, KH = 2.75;
  const root = new THREE.Group(); root.position.set(x, y0, z); root.rotation.y = ang; group.add(root);
  const side = (W: number, front: boolean) => {
    const p = painter(W, KH, Math.round(W * 7));
    rect(p, 0, 0, W, KH, '#f2c418', 0.7);
    noise(p, 0, 0, W, KH, 0.05, 200);
    rect(p, 0, 0, W, 0.25, '#4a4a48', 0.8);
    rect(p, 0, KH - 0.55, W, 0.55, '#1d4f9a', 0.5);
    if (front) {
      sign(p, 0.1, KH - 0.52, W - 0.2, 0.48, '#1d4f9a', '#ffffff', 'KIOSK SONNENECK');
      // Verkaufsfenster mit Ablage, dahinter Regale mit Zeitschriften/Getränken
      rect(p, 0.5, 0.95, W - 1.0, 1.15, '#20262b', 0.15, '#3a3020');
      for (let i = 0; i < 18; i++) { const cx = 0.6 + (i % 9) * ((W - 1.2) / 9), cy = 1.05 + Math.floor(i / 9) * 0.5; rect(p, cx, cy, (W - 1.2) / 9 - 0.05, 0.38, ['#e84a3a', '#ffffff', '#3a8ad8', '#f6d04d', '#5aa05a', '#d86ab0'][i % 6], 0.4, '#221a10'); }
      rect(p, 0.4, 0.85, W - 0.8, 0.1, '#9a9a96', 0.4);
      // Zeitungsständer unten
      for (let i = 0; i < 5; i++) rect(p, 0.6 + i * 0.7, 0.3, 0.6, 0.5, ['#ffffff', '#f0e8d0', '#e8eef6'][i % 3], 0.8);
    } else {
      // Werbeplakate
      rect(p, 0.4, 0.5, W - 0.8, 1.4, '#e8e4da', 0.6);
      sign(p, 0.5, 1.0, W - 1.0, 0.5, '#c0182a', '#ffffff', 'EIS · GETRÄNKE', 'bold', false);
    }
    const tex = p.cv.map((c, i) => { const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; if (i < 2) t.colorSpace = THREE.SRGBColorSpace; return t; });
    const m = new THREE.MeshStandardMaterial({ map: tex[0], emissiveMap: tex[1], emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: tex[2], roughness: 1 });
    m.onBeforeRender = () => { m.emissiveIntensity = 0.1 + facadeUniforms.uNight.value * 1.2; };
    return m;
  };
  const fm = side(KW, true), sm = side(KD, false);
  const body = new THREE.Mesh(new THREE.BoxGeometry(KW, KH, KD), [sm, sm, new THREE.MeshStandardMaterial({ color: 0xe0b010 }), sm, fm, sm]);
  body.position.y = KH / 2; body.castShadow = true; body.receiveShadow = true; root.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(KW + 0.8, 0.22, KD + 0.8), new THREE.MeshStandardMaterial({ color: 0xf2c418, roughness: 0.6 }));
  roof.position.y = KH + 0.11; roof.castShadow = true; root.add(roof);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(KW + 0.82, 0.06, KD + 0.82), new THREE.MeshStandardMaterial({ color: 0x1d4f9a }));
  trim.position.y = KH + 0.03; root.add(trim);
  // Klappe über dem Verkaufsfenster, Ablage davor
  const flap = new THREE.Mesh(new THREE.BoxGeometry(KW - 0.9, 0.05, 0.8), new THREE.MeshStandardMaterial({ color: 0xe0b010, roughness: 0.6 }));
  flap.position.set(0, 2.15, KD / 2 + 0.38); flap.rotation.x = -0.25; flap.castShadow = true; root.add(flap);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(KW - 0.8, 0.06, 0.35), new THREE.MeshStandardMaterial({ color: 0x9a9a96, metalness: 0.4, roughness: 0.4 }));
  shelf.position.set(0, 0.95, KD / 2 + 0.17); root.add(shelf);
  // Stehtisch und Getränkekühler
  const cool = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.6), new THREE.MeshStandardMaterial({ color: 0xc0182a, roughness: 0.4, emissive: 0x401010, emissiveIntensity: 0.3 }));
  cool.position.set(KW / 2 + 0.45, 0.8, KD / 2 - 0.4); cool.castShadow = true; root.add(cool);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.6 }));
  const tab = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  leg.position.set(-KW / 2 - 1.1, 0.55, KD / 2 + 0.6); tab.position.set(-KW / 2 - 1.1, 1.1, KD / 2 + 0.6); root.add(leg, tab);
  root.updateMatrixWorld(true);
  const ring: number[] = [];
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = new THREE.Vector3(a * (KW / 2 + 0.6), 0, b * KD / 2).applyMatrix4(root.matrixWorld); ring.push(v.x, v.z); }
  collision.addRing(ring, 1);
}
