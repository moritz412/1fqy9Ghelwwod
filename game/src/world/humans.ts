// Menschen als instanzierte Körperteile mit prozeduraler Animation (wenige Draw Calls für viele Figuren).
import * as THREE from 'three';

export interface Look { skin: number; hair: number; top: number; bottom: number; shoes?: number; height: number; build: number; hairStyle: 'short' | 'bun' | 'bald' | 'long' }
export interface Pose { x: number; y: number; z: number; heading: number; phase: number; speed: number; mode?: 'walk' | 'idle' | 'talk' | 'sit' | 'jump' }

type Part = 'torso' | 'pelvis' | 'head' | 'hair' | 'bun' | 'legL' | 'legR' | 'armL' | 'armR' | 'shoeL' | 'shoeR';

const GEOS: Record<Part, THREE.BufferGeometry> = {
  torso: new THREE.BoxGeometry(0.4, 0.56, 0.23).translate(0, 0.28, 0),
  pelvis: new THREE.BoxGeometry(0.36, 0.2, 0.22).translate(0, -0.1, 0),
  head: new THREE.SphereGeometry(0.115, 12, 10).scale(1, 1.12, 1.02).translate(0, 0.13, 0),
  hair: new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.15, -0.01),
  bun: new THREE.SphereGeometry(0.065, 8, 6).translate(0, 0.25, -0.1),
  legL: new THREE.BoxGeometry(0.15, 0.86, 0.16).translate(0, -0.43, 0),
  legR: new THREE.BoxGeometry(0.15, 0.86, 0.16).translate(0, -0.43, 0),
  armL: new THREE.BoxGeometry(0.1, 0.6, 0.11).translate(0, -0.3, 0),
  armR: new THREE.BoxGeometry(0.1, 0.6, 0.11).translate(0, -0.3, 0),
  shoeL: new THREE.BoxGeometry(0.13, 0.08, 0.27).translate(0, -0.04, 0.05),
  shoeR: new THREE.BoxGeometry(0.13, 0.08, 0.27).translate(0, -0.04, 0.05),
};
const PARTS = Object.keys(GEOS) as Part[];

export class HumanRenderer {
  meshes = {} as Record<Part, THREE.InstancedMesh>;
  private used = 0;
  private m = new THREE.Matrix4();
  private base = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(public max: number, group: THREE.Object3D, shadows: boolean) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    for (const p of PARTS) {
      const mesh = new THREE.InstancedMesh(GEOS[p], mat, max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = shadows;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, this.col.set(0xffffff));
      this.meshes[p] = mesh;
      group.add(mesh);
    }
  }

  begin() { this.used = 0; }
  end() { for (const p of PARTS) { this.meshes[p].count = this.used; this.meshes[p].instanceMatrix.needsUpdate = true; if (this.meshes[p].instanceColor) this.meshes[p].instanceColor!.needsUpdate = true; } }

  private put(p: Part, local: THREE.Matrix4, color: number, hide = false) {
    const mesh = this.meshes[p];
    if (hide) this.m.makeScale(0, 0, 0); else this.m.multiplyMatrices(this.base, local);
    mesh.setMatrixAt(this.used, this.m);
    mesh.setColorAt(this.used, this.col.set(color));
  }

  private local(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this.q.setFromEuler(this.e.set(rx, ry, rz));
    return this.tmp.compose(this.v.set(x, y, z), this.q, this.s.set(1, 1, 1));
  }

  draw(pose: Pose, look: Look) {
    if (this.used >= this.max) return;
    const h = look.height, b = look.build;
    this.q.setFromEuler(this.e.set(0, pose.heading, 0));
    this.base.compose(this.v.set(pose.x, pose.y, pose.z), this.q, this.s.set(h * b, h, h * b));
    const mode = pose.mode ?? 'walk';
    const amp = mode === 'walk' ? Math.min(1, pose.speed / 1.4) * (pose.speed > 3 ? 0.85 : 0.55) : 0;
    const sw = Math.sin(pose.phase) * amp;
    const bob = mode === 'walk' ? Math.abs(Math.cos(pose.phase)) * 0.04 * amp : Math.sin(pose.phase * 0.3) * 0.006;
    const lean = mode === 'walk' && pose.speed > 3 ? 0.12 : 0;
    const sit = mode === 'sit';
    const hip = sit ? 0.48 : 0.93 + bob;
    const shoes = look.shoes ?? 0x1e1e20;
    // Becken und Beine
    this.put('pelvis', this.local(0, hip, 0), look.bottom);
    const legRot = sit ? -Math.PI / 2 : 0;
    const jump = mode === 'jump' ? 0.5 : 0;
    this.put('legL', this.local(-0.09, hip - 0.02, 0, legRot + sw + jump), look.bottom);
    this.put('legR', this.local(0.09, hip - 0.02, 0, legRot - sw + jump * 0.3), look.bottom);
    const footY = (a: number) => hip - 0.02 - Math.cos(a) * 0.86;
    const footZ = (a: number) => Math.sin(a) * 0.86;
    if (sit) {
      this.put('shoeL', this.local(-0.09, hip - 0.02, 0.86), shoes);
      this.put('shoeR', this.local(0.09, hip - 0.02, 0.86), shoes);
    } else {
      this.put('shoeL', this.local(-0.09, footY(sw + jump), footZ(sw + jump)), shoes);
      this.put('shoeR', this.local(0.09, footY(-sw + jump * 0.3), footZ(-sw + jump * 0.3)), shoes);
    }
    // Oberkörper
    const ty = hip + 0.02;
    this.put('torso', this.local(0, ty, 0, lean), look.top);
    const sy = ty + 0.52, armSw = mode === 'talk' ? 0 : sw * 0.9;
    const talkL = mode === 'talk' ? -0.5 + Math.sin(pose.phase * 1.7) * 0.25 : 0;
    const talkR = mode === 'talk' ? -0.2 + Math.sin(pose.phase * 1.3 + 1) * 0.15 : 0;
    const jumpArm = mode === 'jump' ? -2.4 : 0;
    this.put('armL', this.local(-0.255, sy, 0, -armSw + talkL + jumpArm, 0, 0.06), look.top);
    this.put('armR', this.local(0.255, sy, 0, armSw + talkR + jumpArm, 0, -0.06), look.top);
    const hy = sy + 0.06;
    const nod = mode === 'talk' ? Math.sin(pose.phase * 2.1) * 0.06 : 0;
    this.put('head', this.local(0, hy, lean * 0.3, nod), look.skin);
    this.put('hair', this.local(0, hy, lean * 0.3, nod, 0, 0).scale(this.s.set(1, look.hairStyle === 'long' ? 1.25 : 1, 1)), look.hair, look.hairStyle === 'bald');
    this.put('bun', this.local(0, hy, lean * 0.3, nod), look.hair, look.hairStyle !== 'bun');
    this.used++;
  }
}

const SKINS = [0xf1d0b5, 0xe8bc9a, 0xd6a07c, 0xb47a55, 0x8d5a3b, 0x6b4430, 0xf5d9c4];
const HAIRS = [0x1c1612, 0x3b2a1e, 0x6b4a2f, 0xa07a4a, 0xd9c08a, 0x8a8580, 0xd8d4cc, 0x2a2a2a, 0x7a2e1e];
const TOPS = [0x2b3a55, 0x7a1f2b, 0x3d5a40, 0x222222, 0xd9d4c8, 0x6a6f78, 0xb5651d, 0x4a3b6b, 0x1f5f7a, 0xc9b28a, 0x8c2f39, 0x345b8c, 0xeeeeee, 0x585040];
const BOTTOMS = [0x1f2633, 0x2a2a2a, 0x3b4a5e, 0x4b4038, 0x5a5a5a, 0x22303f, 0x6b5a45, 0x1a1a1a];

export function randomLook(r: () => number): Look {
  const p = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const styles: Look['hairStyle'][] = ['short', 'short', 'long', 'long', 'bun', 'bald'];
  return { skin: p(SKINS), hair: p(HAIRS), top: p(TOPS), bottom: p(BOTTOMS), shoes: r() < 0.3 ? 0xe8e8e8 : 0x1e1e20, height: 0.9 + r() * 0.18, build: 0.92 + r() * 0.2, hairStyle: p(styles) };
}
