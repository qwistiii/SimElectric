import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

let cachedPlasticBump: THREE.CanvasTexture | null = null;
let cachedMetalRough: THREE.CanvasTexture | null = null;
let cachedPeStripe: THREE.CanvasTexture | null = null;
let cachedGlowTex: THREE.CanvasTexture | null = null;
let cachedBoardTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/** Subtle injection-molded polycarbonate micro-grain bump texture */
export function getPlasticBumpTexture(): THREE.CanvasTexture {
  if (cachedPlasticBump) return cachedPlasticBump;
  const [canvas, ctx] = makeCanvas(256, 256);
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 118 + Math.floor(Math.random() * 24);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  cachedPlasticBump = tex;
  return tex;
}

/** Directional brushed galvanized steel map for DIN-rails & metal hardware */
export function getBrushedMetalTexture(): THREE.CanvasTexture {
  if (cachedMetalRough) return cachedMetalRough;
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#9aa3ad';
  ctx.fillRect(0, 0, 512, 128);
  for (let y = 0; y < 128; y++) {
    const shade = 135 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.35)`;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 128;
    const w = 25 + Math.random() * 90;
    const bright = Math.random() > 0.5 ? 220 : 95;
    ctx.fillStyle = `rgba(${bright},${bright},${bright},0.16)`;
    ctx.fillRect(x, y, w, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  cachedMetalRough = tex;
  return tex;
}

/** Authentic GOST 33542-2015 yellow-green spiral striped PE insulation texture */
export function getPeStripeTexture(): THREE.CanvasTexture {
  if (cachedPeStripe) return cachedPeStripe;
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#E5C317';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#1B8F3A';
  // Diagonal 50/50 stripes that tile seamlessly
  for (let i = -256; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 0);
    ctx.lineTo(i + 32 + 256, 256);
    ctx.lineTo(i + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 1);
  tex.anisotropy = 8;
  cachedPeStripe = tex;
  return tex;
}

/** Technical laboratory mounting board with subtle matte texture + cm grid */
export function getWorkbenchBoardTextures(): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  if (cachedBoardTex) return cachedBoardTex;

  const size = 1024;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);

  // Anodized slate-graphite matte studio panel base
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.45, 40, size * 0.5, size * 0.5, size * 0.72);
  grad.addColorStop(0, '#363D47');
  grad.addColorStop(1, '#262B33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine matte anodized speckle
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.03 + Math.random() * 0.04;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = Math.random() > 0.5 ? 142 : 114;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle etched technical grid
  const step = 32;
  for (let p = 0; p <= size; p += step) {
    const isMajor = p % (step * 4) === 0;
    ctx.strokeStyle = isMajor ? 'rgba(200, 215, 232, 0.11)' : 'rgba(200, 215, 232, 0.045)';
    ctx.lineWidth = isMajor ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    if (isMajor) {
      bCtx.strokeStyle = '#686868';
      bCtx.lineWidth = 1.5;
      bCtx.beginPath();
      bCtx.moveTo(p, 0);
      bCtx.lineTo(p, size);
      bCtx.moveTo(0, p);
      bCtx.lineTo(size, p);
      bCtx.stroke();
    }
  }

  // Crosshair ticks at major intersections
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
  ctx.lineWidth = 1.5;
  for (let x = step * 4; x < size; x += step * 4) {
    for (let y = step * 4; y < size; y += step * 4) {
      ctx.beginPath();
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x + 5, y);
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x, y + 5);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.anisotropy = 4;

  cachedBoardTex = { map, bump };
  return cachedBoardTex;
}

/** Soft radial bloom sprite for incandescent filaments & sparks */
export function getGlowSpriteTexture(): THREE.CanvasTexture {
  if (cachedGlowTex) return cachedGlowTex;
  const [canvas, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, 'rgba(255, 250, 225, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 220, 130, 0.85)');
  g.addColorStop(0.45, 'rgba(255, 165, 50, 0.32)');
  g.addColorStop(0.78, 'rgba(255, 120, 20, 0.06)');
  g.addColorStop(1.0, 'rgba(255, 100, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlowTex = tex;
  return tex;
}

/** Russian DIN circuit breaker front faceplate (ВА47-29 style) */
export function createMcbFaceTexture(
  ratingAmps: number,
  sublabel: string | undefined,
  is2P: boolean
): THREE.CanvasTexture {
  const w = is2P ? 512 : 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  // Clean IEC polycarbonate off-white
  ctx.fillStyle = '#EAECEF';
  ctx.fillRect(0, 0, w, h);

  // Top subtle dark stripe (brand accent like IEK/ABB/Dekraft)
  ctx.fillStyle = '#1E3A5F';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 58, w, 6);

  // Model name in header
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 28px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(is2P ? 'ВА47-29 2P' : 'ВА47-29', 18, 40);

  // Main rating (C16, C10, C40)
  ctx.fillStyle = '#111827';
  ctx.font = '700 64px "IBM Plex Sans", sans-serif';
  ctx.fillText(`C${ratingAmps}`, 18, 132);

  // Voltage & breaking capacity box
  ctx.fillStyle = '#374151';
  ctx.font = '600 22px "IBM Plex Sans", sans-serif';
  ctx.fillText(is2P ? '230/400В~ 50Гц' : '230В~ 50Гц', 18, 166);

  ctx.strokeStyle = '#374151';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 180, 96, 36);
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('4500', 28, 206);

  // Energy limiting class box [3]
  ctx.strokeRect(122, 180, 34, 36);
  ctx.fillText('3', 132, 206);

  // Pole schematic symbol on right side (if 2P or small on 1P)
  const sx = is2P ? 330 : 184;
  ctx.strokeStyle = '#4B5563';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx, 86);
  ctx.lineTo(sx, 128);
  ctx.moveTo(sx - 10, 126);
  ctx.lineTo(sx + 10, 136);
  ctx.moveTo(sx, 148);
  ctx.lineTo(sx, 198);
  ctx.stroke();

  if (is2P) {
    // Blue N label for right pole
    ctx.fillStyle = '#1D6FD8';
    ctx.fillRect(w - 92, 424, 72, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 32px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', w - 56, 457);

    ctx.fillStyle = '#78350F';
    ctx.fillRect(20, 424, 72, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('L', 56, 457);
  }

  // Bottom group caption badge
  if (sublabel) {
    ctx.fillStyle = '#D9E0E8';
    ctx.fillRect(14, 466, w - 28, 36);
    ctx.fillStyle = '#1F2937';
    ctx.font = '700 22px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sublabel.toUpperCase(), w / 2, 492);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Russian RCD (УЗО ВД1-63 Тип A) front faceplate */
export function createRcdFaceTexture(ratingAmps: number, leakageMa: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#EAECEF';
  ctx.fillRect(0, 0, 512, 512);

  // Header accent
  ctx.fillStyle = '#1B4D3E';
  ctx.fillRect(0, 0, 512, 58);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(0, 58, 512, 6);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "IBM Plex Sans", sans-serif';
  ctx.fillText('УЗО ВД1-63 (Тип A)', 20, 40);

  // Big rating
  ctx.fillStyle = '#111827';
  ctx.font = '700 54px "IBM Plex Sans", sans-serif';
  ctx.fillText(`${ratingAmps} А`, 20, 128);

  ctx.fillStyle = '#0369A1';
  ctx.font = '700 40px "IBM Plex Sans", sans-serif';
  ctx.fillText(`IΔn ${leakageMa} мА`, 20, 178);

  ctx.fillStyle = '#4B5563';
  ctx.font = '600 22px "IBM Plex Sans", sans-serif';
  ctx.fillText('230В~ 50Гц • ГОСТ IEC 61008', 20, 214);

  // Type A symbol box (sine + pulsating DC)
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 3;
  ctx.strokeRect(360, 86, 126, 92);
  ctx.beginPath();
  ctx.moveTo(380, 118);
  ctx.bezierCurveTo(395, 92, 415, 92, 425, 118);
  ctx.bezierCurveTo(435, 144, 455, 144, 468, 118);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(380, 160);
  ctx.bezierCurveTo(395, 132, 410, 132, 422, 160);
  ctx.lineTo(436, 160);
  ctx.bezierCurveTo(448, 132, 462, 132, 472, 160);
  ctx.stroke();

  // "ТЕСТ раз в месяц" instruction near test button area
  ctx.fillStyle = '#334155';
  ctx.font = '600 20px "IBM Plex Sans", sans-serif';
  ctx.fillText('Нажимать «ТЕСТ»', 20, 412);
  ctx.fillText('1 раз в месяц', 20, 438);

  // Pole badges
  ctx.fillStyle = '#78350F';
  ctx.fillRect(20, 456, 72, 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 30px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('L', 56, 487);

  ctx.fillStyle = '#1D6FD8';
  ctx.fillRect(420, 456, 72, 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('N', 456, 487);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Dynamic Voltage Relay (РКН-40) 3D faceplate with live glowing LED digits */
export class RknDisplayCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    const [canvas, ctx] = makeCanvas(512, 512);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.update(230, true, null);
  }

  update(
    voltage: number,
    relayClosed: boolean,
    tripped: null | 'overvoltage' | 'undervoltage' | string
  ) {
    const vRounded = Math.round(voltage);
    const key = `${vRounded}-${relayClosed}-${tripped}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#EAECEF';
    ctx.fillRect(0, 0, 512, 512);

    // Top dark header
    ctx.fillStyle = '#1F2937';
    ctx.fillRect(0, 0, 512, 60);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 60, 512, 6);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 28px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('РКН-40  РЕЛЕ НАПРЯЖЕНИЯ', 20, 42);

    // Recessed smoked black digital display window
    ctx.fillStyle = '#0A0D12';
    ctx.fillRect(36, 102, 440, 210);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(36, 102, 440, 210);

    // Faint ghost 888 background
    ctx.fillStyle = 'rgba(255, 120, 30, 0.08)';
    ctx.font = '700 132px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('888', 235, 250);

    // Active glowing digits
    const isDanger = tripped === 'overvoltage' || tripped === 'undervoltage';
    const text = vRounded === 0 ? '---' : `${vRounded}`;
    ctx.shadowColor = isDanger ? '#FF2A2A' : '#FF8C1A';
    ctx.shadowBlur = 22;
    ctx.fillStyle = isDanger ? '#FF4444' : vRounded === 0 ? '#475569' : '#FFAA33';
    ctx.fillText(text, 235, 250);
    ctx.shadowBlur = 0;

    // Unit "В"
    ctx.fillStyle = isDanger ? '#FF6B6B' : '#F59E0B';
    ctx.font = '700 44px "IBM Plex Sans", sans-serif';
    ctx.fillText('В', 426, 250);

    // Status LEDs inside display footer
    // Relay ON green LED
    ctx.beginPath();
    ctx.arc(92, 286, 10, 0, Math.PI * 2);
    ctx.fillStyle = relayClosed ? '#22C55E' : '#1E293B';
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 20px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('НАГРУЗКА', 112, 293);

    // Fault red LED
    ctx.beginPath();
    ctx.arc(310, 286, 10, 0, Math.PI * 2);
    ctx.fillStyle = isDanger ? '#EF4444' : '#1E293B';
    ctx.fill();
    ctx.fillStyle = isDanger ? '#FCA5A5' : '#94A3B8';
    ctx.fillText(isDanger ? 'ОТСЕЧКА!' : 'АВАРИЯ', 330, 293);

    // Threshold specs below display
    ctx.fillStyle = '#334155';
    ctx.font = '700 24px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Пороги ГОСТ: 195 В — 253 В', 256, 362);

    ctx.fillStyle = '#64748B';
    ctx.font = '600 21px "IBM Plex Sans", sans-serif';
    ctx.fillText('Макс. ток 40 А • Время откл. 0.02 с', 256, 398);

    // Pole badges
    ctx.fillStyle = '#78350F';
    ctx.fillRect(24, 444, 72, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 30px "IBM Plex Sans", sans-serif';
    ctx.fillText('L', 60, 476);

    ctx.fillStyle = '#1D6FD8';
    ctx.fillRect(416, 444, 72, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('N', 452, 476);

    this.texture.needsUpdate = true;
  }
}

/** Source Feed block front label */
export function createSourceFaceTexture(hasPE: boolean, label: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 320);

  ctx.fillStyle = '#202630';
  ctx.fillRect(0, 0, 512, 320);

  // Subtle brushed bezel border
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 304);

  // Yellow safety warning stripe at top
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(16, 16, 480, 14);

  // Title
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 36px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label.toUpperCase(), 256, 86);

  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText('~ 230 В   50 Гц', 256, 134);

  // Terminal color-coded legends at bottom
  const cols = hasPE
    ? [
        { x: 100, text: 'L', sub: 'ФАЗА', bg: '#7C4321', fg: '#FFF' },
        { x: 256, text: 'N', sub: 'НОЛЬ', bg: '#1D6FD8', fg: '#FFF' },
        { x: 412, text: 'PE', sub: 'ЗЕМЛЯ', bg: '#22A046', fg: '#FEF08A' },
      ]
    : [
        { x: 162, text: 'L', sub: 'ФАЗА', bg: '#7C4321', fg: '#FFF' },
        { x: 350, text: 'N', sub: 'НОЛЬ', bg: '#1D6FD8', fg: '#FFF' },
      ];

  for (const col of cols) {
    ctx.fillStyle = col.bg;
    ctx.fillRect(col.x - 52, 185, 104, 62);
    ctx.fillStyle = col.fg;
    ctx.font = '700 40px "IBM Plex Sans", sans-serif';
    ctx.fillText(col.text, col.x, 230);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 20px "IBM Plex Sans", sans-serif';
    ctx.fillText(col.sub, col.x, 280);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Crisp engraved aluminum nameplate for beneath/above hardware */
export function createNameplateTexture(
  title: string,
  subtitle?: string,
  accentColor = '#F59E0B'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#181E27';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = accentColor;
  ctx.fillRect(4, 4, 12, 120);

  ctx.fillStyle = '#F1F5F9';
  ctx.textAlign = 'center';
  // Dynamically fit Cyrillic title so long names (e.g. "Чайник + Обогреватель") never clip
  let titleSize = 40;
  ctx.font = `700 ${titleSize}px "IBM Plex Sans", sans-serif`;
  while (titleSize > 22 && ctx.measureText(title).width > 466) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px "IBM Plex Sans", sans-serif`;
  }
  ctx.fillText(title, 260, subtitle ? 58 : 78);

  if (subtitle) {
    ctx.fillStyle = '#94A3B8';
    let subSize = 26;
    ctx.font = `500 ${subSize}px "IBM Plex Sans", sans-serif`;
    while (subSize > 16 && ctx.measureText(subtitle).width > 466) {
      subSize -= 2;
      ctx.font = `500 ${subSize}px "IBM Plex Sans", sans-serif`;
    }
    ctx.fillText(subtitle, 260, 102);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Small crisp terminal letter tag (L, N, PE, 1, 2, COM) */
export function createBadgeTexture(text: string, bgHex: string, fgHex = '#FFFFFF'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = fgHex;
  ctx.font = '700 58px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
