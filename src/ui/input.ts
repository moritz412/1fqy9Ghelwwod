import type { Renderer } from '../render/renderer';

export interface InputHandlers {
  tap(x: number, y: number, pointerType: string): void;
  longPress(x: number, y: number): void;
  buildDown(x: number, y: number, pointerType: string): boolean; // true = Baumodus übernimmt
  buildMove(x: number, y: number): void;
  buildUp(x: number, y: number, pointerType: string): void;
  hover(x: number, y: number): void;
  boxStart(x: number, y: number): boolean;
  boxMove(x: number, y: number): void;
  boxEnd(x: number, y: number): void;
  key(e: KeyboardEvent): void;
  anyInput(): void;
}

interface Ptr { id: number; x: number; y: number; sx: number; sy: number; t: number; type: string }

export class Input {
  ptrs = new Map<number, Ptr>();
  mode: 'none' | 'pan' | 'pinch' | 'build' | 'box' = 'none';
  longTimer: any = 0;
  moved = false;
  pinch = { d: 0, a: 0, acc: 0, mx: 0, my: 0 };
  keys = new Set<string>();
  rotDrag: { x: number } | null = null;

  constructor(public el: HTMLElement, public r: Renderer, public h: InputHandlers) {
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', e => this.up(e, true));
    el.addEventListener('wheel', e => { e.preventDefault(); this.r.cam.distT = clamp(this.r.cam.distT * (e.deltaY > 0 ? 1.12 : 0.89), 12, 140); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; this.keys.add(e.key.toLowerCase()); this.h.key(e); });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    // Safari-Gesten unterdrücken
    document.addEventListener('gesturestart', e => e.preventDefault());
  }

  down(e: PointerEvent) {
    this.h.anyInput();
    this.el.setPointerCapture(e.pointerId);
    const p: Ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), type: e.pointerType };
    this.ptrs.set(e.pointerId, p);
    if (e.pointerType === 'mouse' && (e.button === 2 || e.button === 1)) { this.rotDrag = { x: e.clientX }; return; }
    if (this.ptrs.size === 1) {
      this.moved = false;
      if (this.h.buildDown(e.clientX, e.clientY, e.pointerType)) { this.mode = 'build'; return; }
      if (this.h.boxStart(e.clientX, e.clientY)) { this.mode = 'box'; return; }
      this.mode = 'pan';
      clearTimeout(this.longTimer);
      this.longTimer = setTimeout(() => { if (!this.moved && this.ptrs.size === 1) { this.mode = 'none'; this.h.longPress(p.x, p.y); } }, 480);
    } else if (this.ptrs.size === 2) {
      clearTimeout(this.longTimer);
      if (this.mode === 'build') this.h.buildUp(-1, -1, 'cancel');
      this.mode = 'pinch';
      const [a, b] = [...this.ptrs.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), acc: 0, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
  }

  move(e: PointerEvent) {
    const p = this.ptrs.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') this.h.hover(e.clientX, e.clientY); return; }
    if (this.rotDrag) {
      const dx = e.clientX - this.rotDrag.x;
      if (Math.abs(dx) > 60) { this.r.cam.yawT += Math.sign(dx) * -Math.PI / 4; this.rotDrag.x = e.clientX; }
      return;
    }
    const px = p.x, py = p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 9) { this.moved = true; clearTimeout(this.longTimer); }
    if (this.mode === 'build') { this.h.buildMove(p.x, p.y); return; }
    if (this.mode === 'box') { this.h.boxMove(p.x, p.y); return; }
    if (this.mode === 'pan' && this.moved) {
      const a = this.r.pick(px, py), b = this.r.pick(p.x, p.y);
      if (a && b) { this.r.cam.x += a.x - b.x; this.r.cam.z += a.y - b.y; }
    } else if (this.mode === 'pinch' && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (this.pinch.d > 0) { const f = this.pinch.d / d; this.r.cam.distT = clamp(this.r.cam.distT * f, 12, 140); this.r.cam.dist = this.r.cam.distT; }
      let da = ang - this.pinch.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      this.pinch.acc += da;
      if (Math.abs(this.pinch.acc) > 0.45) { this.r.cam.yawT += Math.sign(this.pinch.acc) * Math.PI / 4; this.pinch.acc = 0; }
      const w0 = this.r.pick(this.pinch.mx, this.pinch.my), w1 = this.r.pick(mx, my);
      if (w0 && w1) { this.r.cam.x += w0.x - w1.x; this.r.cam.z += w0.y - w1.y; }
      this.pinch.d = d; this.pinch.a = ang; this.pinch.mx = mx; this.pinch.my = my;
    }
  }

  up(e: PointerEvent, cancel = false) {
    const p = this.ptrs.get(e.pointerId);
    this.ptrs.delete(e.pointerId);
    if (this.rotDrag) { this.rotDrag = null; return; }
    clearTimeout(this.longTimer);
    if (!p) return;
    if (this.mode === 'build') { this.h.buildUp(p.x, p.y, cancel ? 'cancel' : p.type); this.mode = this.ptrs.size ? 'pinch' : 'none'; return; }
    if (this.mode === 'box') { this.h.boxEnd(p.x, p.y); this.mode = 'none'; return; }
    if (this.mode === 'pan' && !this.moved && !cancel && performance.now() - p.t < 450) this.h.tap(p.x, p.y, p.type);
    if (this.ptrs.size === 0) this.mode = 'none';
    else if (this.ptrs.size === 1) { this.mode = 'pan'; this.moved = true; }
  }

  /** Tastatursteuerung pro Frame */
  frame(dt: number) {
    const c = this.r.cam, k = this.keys;
    const sp = c.dist * 0.9 * dt;
    let dx = 0, dz = 0;
    if (k.has('w') || k.has('arrowup')) dz -= 1;
    if (k.has('s') || k.has('arrowdown')) dz += 1;
    if (k.has('a') || k.has('arrowleft')) dx -= 1;
    if (k.has('d') || k.has('arrowright')) dx += 1;
    if (dx || dz) {
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      c.x += (dx * cs + dz * sn) * sp; c.z += (-dx * sn + dz * cs) * sp;
    }
  }
}

function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
