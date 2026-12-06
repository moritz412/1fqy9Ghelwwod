// Sonnenstand für Berlin (52,5° N, 13,3° O) nach Datum und Uhrzeit, Licht, Himmel, Nebel.
import * as THREE from 'three';

const LAT = (52.5065 * Math.PI) / 180;
const LON = 13.3033;

/** Sonnenhöhe und Azimut (Grad) für Tag im Jahr (1–365) und Ortszeit in Minuten. */
export function sunPosition(dayOfYear: number, minutes: number): { alt: number; az: number } {
  const decl = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const summer = dayOfYear > 87 && dayOfYear < 300; // grob: Sommerzeit Ende März bis Ende Oktober
  const utcMinutes = minutes - (summer ? 120 : 60);
  const B = (2 * Math.PI * (dayOfYear - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const solar = utcMinutes + LON * 4 + eot;
  const H = ((solar / 4 - 180) * Math.PI) / 180;
  const sinAlt = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H);
  const alt = Math.asin(sinAlt);
  let cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(LAT)) / (Math.cos(alt) * Math.cos(LAT));
  cosAz = Math.max(-1, Math.min(1, cosAz));
  let az = Math.acos(cosAz);
  if (Math.sin(H) > 0) az = 2 * Math.PI - az;
  return { alt: (alt * 180) / Math.PI, az: (az * 180) / Math.PI };
}

export function dayOfYear(d: Date) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Sky {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  dome: THREE.Mesh;
  night = 0;
  envScene = new THREE.Scene();
  envBuildings!: THREE.Mesh;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envKey = -999;
  private pmrem: THREE.PMREMGenerator | null = null;
  private uni: { top: { value: THREE.Color }; horizon: { value: THREE.Color }; sunDir: { value: THREE.Vector3 }; sunCol: { value: THREE.Color }; stars: { value: number } };

  constructor(private scene: THREE.Scene, private shadows: boolean, shadowSize: number) {
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const c = this.sun.shadow.camera;
    c.left = -55; c.right = 55; c.top = 55; c.bottom = -55; c.near = 1; c.far = 400;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a5048, 0.8);
    scene.add(this.hemi);
    this.uni = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, stars: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float stars; varying vec3 vD;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){ float y = max(vD.y, 0.0); vec3 c = mix(horizon, top, pow(y, 0.55));
          float s = max(dot(vD, sunDir), 0.0); c += sunCol * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.35);
          vec3 q = floor(vD * 300.0); float st = step(0.9975, h(q)) * stars * smoothstep(0.05, 0.3, vD.y); c += vec3(st);
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), mat);
    this.dome.renderOrder = -1;
    scene.add(this.dome);
    // Kopie des Himmels für die Umgebungsbeleuchtung (Spiegelungen in Fenstern, Himmelslicht)
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), mat);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3936 }));
    ground.position.y = -2;
    // Häuserkranz: Fenster spiegeln bei flachem Blick die gegenüberliegenden Fassaden statt hellen Himmel
    this.envBuildings = new THREE.Mesh(new THREE.CylinderGeometry(300, 300, 160, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x7a736a, side: THREE.BackSide }));
    this.envBuildings.position.y = 70;
    this.envScene.add(envDome, ground, this.envBuildings);
    scene.fog = new THREE.Fog(0xcfd8e0, 120, 700);
  }

  update(doy: number, minutes: number, focus: THREE.Vector3, indoor: boolean) {
    const { alt, az } = sunPosition(doy, minutes % 1440);
    const a = (alt * Math.PI) / 180, z = (az * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)).normalize();
    this.night = smooth(3, -7, alt);
    const dusk = 1 - smooth(-6, 12, Math.abs(alt - 2) + 0) ; // Dämmerungsfarben nahe Horizont
    const day = 1 - this.night;
    // Licht
    const lightDir = alt > -2 ? dir : new THREE.Vector3(0.3, 0.8, 0.4).normalize(); // nachts: Mond
    this.sun.position.copy(focus).addScaledVector(lightDir, 200);
    this.sun.target.position.copy(focus);
    const warm = new THREE.Color(0xffb070), white = new THREE.Color(0xfff4e6), moon = new THREE.Color(0x8fa6d6);
    this.sun.color.copy(alt > -2 ? white.clone().lerp(warm, smooth(25, 2, alt)) : moon);
    this.sun.castShadow = this.shadows && alt > -1; // Mondschatten: kaum sichtbar, aber Artefakte an Schaufenstern
    this.sun.intensity = alt > -2 ? 3.0 * smooth(-3, 14, alt) + 0.15 : 0.25;
    this.hemi.intensity = 0.6 + 0.65 * day;
    this.scene.environmentIntensity = 0.15 + 0.25 * day;
    this.hemi.color.set(0xbfd4ff).lerp(new THREE.Color(0x56658a), this.night);
    this.hemi.groundColor.set(0x6a5a48).lerp(new THREE.Color(0x3a3430), this.night);
    // Himmel
    const topDay = new THREE.Color(0x4f86c6), topNight = new THREE.Color(0x070b18);
    const horDay = new THREE.Color(0xcfdbe6), horNight = new THREE.Color(0x26304a), horDusk = new THREE.Color(0xf0a070);
    this.uni.top.value.copy(topDay).lerp(topNight, this.night);
    this.uni.horizon.value.copy(horDay).lerp(horNight, this.night).lerp(horDusk, dusk * 0.6 * (1 - this.night * 0.5));
    this.uni.sunDir.value.copy(dir);
    this.uni.sunCol.value.set(0xfff0d0).multiplyScalar(day);
    this.uni.stars.value = this.night;
    this.dome.position.copy(focus);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.uni.horizon.value);
    fog.near = indoor ? 1e4 : 100;
    fog.far = indoor ? 2e4 : this.night > 0.5 ? 520 : 700;
    this.dome.visible = !indoor;
    this.lastAlt = alt;
    return { alt, night: this.night };
  }
  lastAlt = 0;

  /** Umgebungs-Map aus dem aktuellen Himmel; nur neu berechnen, wenn sich der Sonnenstand merklich ändert. */
  updateEnv(renderer: THREE.WebGLRenderer, indoor: boolean) {
    const key = indoor ? 1e4 : Math.round(this.lastAlt * 0.5);
    if (key === this.envKey) return;
    this.envKey = key;
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer);
    (this.envBuildings.material as THREE.MeshBasicMaterial).color.set(0x7a736a).multiplyScalar(0.12 + 0.88 * (1 - this.night));
    const rt = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 1000);
    this.scene.environment = indoor ? null : rt.texture;
    this.envRT?.dispose();
    this.envRT = rt;
  }
}
