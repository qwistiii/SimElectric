import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

let plasterCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let concreteCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let woodFloorCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let countertopCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let corrugatedCache: THREE.CanvasTexture | null = null;

/** Warm off-white textured Venetian/gypsum wall plaster (PBR albedo + bump) */
export function getPlasterTextures() {
  if (plasterCache) return plasterCache;
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [b, bCtx] = makeCanvas(s, s);

  ctx.fillStyle = '#E6E2DA';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);

  // Broad trowel sweeps
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 24 + Math.random() * 68;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = Math.random() > 0.5;
    g.addColorStop(0, bright ? 'rgba(255,252,245,0.08)' : 'rgba(170,162,150,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const bg = bCtx.createRadialGradient(x, y, 2, x, y, r);
    bg.addColorStop(0, bright ? 'rgba(165,165,165,0.22)' : 'rgba(95,95,95,0.22)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral grain
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const v = Math.random() > 0.5 ? 255 : 120;
    ctx.fillStyle = `rgba(${v},${v},${v},0.05)`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 108 + Math.floor(Math.random() * 44);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2.2);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 2.2);

  plasterCache = { map, bump };
  return plasterCache;
}

/** Raw grey reinforced concrete / chased wall interior */
export function getConcreteTextures() {
  if (concreteCache) return concreteCache;
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [b, bCtx] = makeCanvas(s, s);

  ctx.fillStyle = '#7C8187';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);

  for (let i = 0; i < 240; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 10 + Math.random() * 42;
    const shade = 95 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = 60 + Math.floor(Math.random() * 135);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.25)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Pores and concrete aggregate pits
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const dark = Math.random() > 0.35;
    ctx.fillStyle = dark ? 'rgba(42,46,52,0.16)' : 'rgba(205,210,215,0.14)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = dark ? '#3A3A3A' : '#B8B8B8';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 3);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(4, 3);

  concreteCache = { map, bump };
  return concreteCache;
}

/** Natural warm oak laminate plank flooring */
export function getWoodFloorTextures() {
  if (woodFloorCache) return woodFloorCache;
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [b, bCtx] = makeCanvas(s, s);

  const plankCount = 6;
  const plankH = s / plankCount;

  for (let row = 0; row < plankCount; row++) {
    const y0 = row * plankH;
    const hueShift = (row % 3) * 8 - 8;
    const baseR = 166 + hueShift;
    const baseG = 128 + hueShift;
    const baseB = 92 + Math.floor(hueShift * 0.6);

    ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    ctx.fillRect(0, y0, s, plankH);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, y0, s, plankH);

    // Wood grain streaks
    for (let g = 0; g < 65; g++) {
      const gy = y0 + Math.random() * plankH;
      const dark = Math.random() > 0.4;
      ctx.fillStyle = dark ? 'rgba(85,55,28,0.12)' : 'rgba(225,195,155,0.09)';
      ctx.fillRect(0, gy, s, 1 + Math.random() * 2);
      bCtx.fillStyle = dark ? 'rgba(100,100,100,0.35)' : 'rgba(150,150,150,0.25)';
      bCtx.fillRect(0, gy, s, 1.5);
    }

    // Beveled plank horizontal seam
    ctx.fillStyle = 'rgba(48,32,18,0.65)';
    ctx.fillRect(0, y0, s, 2);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y0, s, 2.5);

    // Staggered vertical end joint
    const jointX = ((row * 197 + 90) % (s - 60)) + 30;
    ctx.fillStyle = 'rgba(48,32,18,0.55)';
    ctx.fillRect(jointX, y0, 2, plankH);
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(jointX, y0, 2.5, plankH);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 3.5);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3.5, 3.5);

  woodFloorCache = { map, bump };
  return woodFloorCache;
}

/** Speckled quartz/stone kitchen countertop */
export function getCountertopTextures() {
  if (countertopCache) return countertopCache;
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [b, bCtx] = makeCanvas(s, s);

  ctx.fillStyle = '#323842';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);

  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = Math.random() * 1.8 + 0.5;
    const light = Math.random() > 0.6;
    ctx.fillStyle = light ? 'rgba(215,222,232,0.16)' : 'rgba(18,22,28,0.22)';
    ctx.fillRect(x, y, r, r);
    bCtx.fillStyle = light ? '#969696' : '#6A6A6A';
    bCtx.fillRect(x, y, r, r);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1.5);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 1.5);

  countertopCache = { map, bump };
  return countertopCache;
}

/** Ribbed grey PVC corrugated conduit texture (Гофра ПВХ) */
export function getCorrugatedBumpTexture(): THREE.CanvasTexture {
  if (corrugatedCache) return corrugatedCache;
  const [c, ctx] = makeCanvas(256, 64);
  for (let x = 0; x < 256; x++) {
    const v = Math.floor(128 + 115 * Math.sin((x / 256) * Math.PI * 2 * 18));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  corrugatedCache = tex;
  return tex;
}

/** Live dynamic 3D texture for Russian Electric Meter «Меркурий 201» */
export class MercuryMeterCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    const [c, ctx] = makeCanvas(512, 512);
    this.canvas = c;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.update(412.6, 0, false);
  }

  update(kwh: number, powerW: number, ledOn: boolean) {
    const kwhText = kwh.toFixed(1).padStart(7, '0');
    const key = `${kwhText}-${Math.round(powerW / 50)}-${ledOn ? 1 : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#ECEFF2';
    ctx.fillRect(0, 0, 512, 512);

    // Top brand header
    ctx.fillStyle = '#0F3B66';
    ctx.fillRect(0, 0, 512, 72);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 34px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('МЕРКУРИЙ 201.5', 24, 48);

    // Spec line
    ctx.fillStyle = '#334155';
    ctx.font = '600 22px "IBM Plex Sans", sans-serif';
    ctx.fillText('230 В   5(60) А   50 Гц   ГОСТ 31819', 24, 110);

    // Mechanical/LCD counter drum window
    ctx.fillStyle = '#141920';
    ctx.fillRect(34, 134, 444, 108);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 5;
    ctx.strokeRect(34, 134, 444, 108);

    // Digit drums (last decimal digit in red frame — authentic Russian meter!)
    const digits = kwhText.replace('.', '').split('');
    const boxW = 54;
    const startX = 52;
    for (let i = 0; i < digits.length; i++) {
      const isFrac = i === digits.length - 1;
      const x = startX + i * (boxW + 10);
      ctx.fillStyle = isFrac ? '#7F1D1D' : '#1E2530';
      ctx.fillRect(x, 148, boxW, 80);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 54px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(digits[i], x + boxW / 2, 206);
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 24px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('кВт·ч', 474, 274);

    // Red pulse LED (3200 imp/kWh)
    ctx.beginPath();
    ctx.arc(90, 315, 16, 0, Math.PI * 2);
    ctx.fillStyle = ledOn ? '#FF2A2A' : '#451A1A';
    if (ledOn) {
      ctx.shadowColor = '#FF2A2A';
      ctx.shadowBlur = 24;
    }
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#1E293B';
    ctx.font = '600 22px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('3200 imp/(кВт·ч)', 122, 323);

    // Instant load badge
    ctx.fillStyle = '#DDE3EA';
    ctx.fillRect(34, 362, 444, 58);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Нагрузка: ${(powerW / 1000).toFixed(2)} кВт`, 256, 401);

    // Bottom terminal cover seal
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, 446, 512, 66);
    ctx.fillStyle = '#475569';
    ctx.font = '700 24px "IBM Plex Sans", sans-serif';
    ctx.fillText('1(Lвх)   2(Lвых)   3(Nвх)   4(Nвых)', 256, 488);

    this.texture.needsUpdate = true;
  }
}

/** Live Digital Multimeter LCD Screen texture */
export class MultimeterScreenCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    const [c, ctx] = makeCanvas(512, 256);
    this.canvas = c;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.update('0.0', 'V~ AC', false);
  }

  update(val: string, mode: string, isDanger: boolean) {
    const key = `${val}-${mode}-${isDanger}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    // Classic backlit olive-grey digital multimeter LCD
    ctx.fillStyle = isDanger ? '#FDE68A' : '#B7C9AE';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);

    ctx.fillStyle = '#1E293B';
    ctx.font = '700 32px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(mode, 28, 52);

    if (isDanger) {
      ctx.fillStyle = '#DC2626';
      ctx.textAlign = 'right';
      ctx.fillText('⚡ >50V', 484, 52);
    }

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 128px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, 476, 196);

    this.texture.needsUpdate = true;
  }
}
