// Eingabe: Touch (iPad) mit virtuellem Stick und Kamera-Wischen, dazu Tastatur und Maus.

export class Input {
  moveX = 0; moveY = 0; // -1..1 (Y: vorwärts positiv)
  lookDX = 0; lookDY = 0; // Pixel seit letztem Frame
  sprint = false;
  jumpPressed = false;
  actionPressed = false;
  phonePressed = false;
  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private mouseDown = false;
  enabled = true;
  stickEl: HTMLElement;
  knobEl: HTMLElement;

  constructor(surface: HTMLElement) {
    this.stickEl = document.getElementById('stick')!;
    this.knobEl = document.getElementById('knob')!;
    surface.addEventListener('touchstart', e => this.touchStart(e), { passive: false });
    surface.addEventListener('touchmove', e => this.touchMove(e), { passive: false });
    surface.addEventListener('touchend', e => this.touchEnd(e));
    surface.addEventListener('touchcancel', e => this.touchEnd(e));
    surface.addEventListener('mousedown', e => { this.mouseDown = true; this.lookLast = { x: e.clientX, y: e.clientY }; });
    window.addEventListener('mouseup', () => { this.mouseDown = false; });
    window.addEventListener('mousemove', e => {
      if (!this.mouseDown || !this.enabled) return;
      this.lookDX += e.clientX - this.lookLast.x; this.lookDY += e.clientY - this.lookLast.y;
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.jumpPressed = true;
      if (e.code === 'KeyE' || e.code === 'Enter') this.actionPressed = true;
      if (e.code === 'KeyM' || e.code === 'Tab') { this.phonePressed = true; e.preventDefault(); }
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    const btn = (id: string, fn: () => void) => {
      const el = document.getElementById(id)!;
      el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); fn(); }, { passive: false });
      el.addEventListener('click', e => { e.stopPropagation(); fn(); });
    };
    btn('btn-jump', () => { this.jumpPressed = true; });
    btn('btn-action', () => { this.actionPressed = true; });
    btn('btn-sprint', () => { this.sprint = !this.sprint; document.getElementById('btn-sprint')!.classList.toggle('on', this.sprint); });
  }

  private touchStart(e: TouchEvent) {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth * 0.45 && this.stickId === null) {
        this.stickId = t.identifier;
        this.stickOrigin = { x: t.clientX, y: t.clientY };
        this.stickEl.style.display = 'block';
        this.stickEl.style.left = `${t.clientX - 60}px`;
        this.stickEl.style.top = `${t.clientY - 60}px`;
        this.knobEl.style.transform = 'translate(0px,0px)';
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }
  }
  private touchMove(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        let dx = t.clientX - this.stickOrigin.x, dy = t.clientY - this.stickOrigin.y;
        const d = Math.hypot(dx, dy), R = 55;
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.moveX = dx / R; this.moveY = -dy / R;
        this.knobEl.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (t.identifier === this.lookId) {
        this.lookDX += (t.clientX - this.lookLast.x) * 1.4; this.lookDY += (t.clientY - this.lookLast.y) * 1.4;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }
  }
  private touchEnd(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) { this.stickId = null; this.moveX = 0; this.moveY = 0; this.stickEl.style.display = 'none'; }
      if (t.identifier === this.lookId) this.lookId = null;
    }
  }

  /** Bewegungsvektor inkl. Tastatur. */
  move(): [number, number, boolean] {
    let x = this.moveX, y = this.moveY;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    const L = Math.hypot(x, y);
    if (L > 1) { x /= L; y /= L; }
    const keySprint = k.has('ShiftLeft') || k.has('ShiftRight');
    return [x, y, this.sprint || keySprint];
  }

  consume() {
    const r = { look: [this.lookDX, this.lookDY], jump: this.jumpPressed, action: this.actionPressed, phone: this.phonePressed };
    this.lookDX = this.lookDY = 0; this.jumpPressed = this.actionPressed = this.phonePressed = false;
    return r;
  }

  reset() { this.moveX = this.moveY = 0; this.stickId = this.lookId = null; this.stickEl.style.display = 'none'; this.keys.clear(); }
}
