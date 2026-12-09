import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ApartmentSimState } from '../sim/v2Types';
import {
  createMcbFaceTexture,
  createRcdFaceTexture,
  RknDisplayCanvas,
} from './proceduralTextures';
import { ROOM_ANCHORS } from './roomEnvironment';
import { MercuryMeterCanvas } from './roomTextures';

export interface PanelShield3D {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  getTargetWorldPos: (hitId: string) => THREE.Vector3 | null;
  update: (state: ApartmentSimState, dt: number, time: number) => void;
}

/**
 * Authentic recessed Russian apartment consumer unit (Щиток ЩРв-18):
 * - Hinged tinted acrylic door with latch
 * - Removable white safety plastron mask held by 4 corner screws
 * - Upper DIN rail: 2P C40 main breaker, Меркурий 201.5 kWh meter (blinking red pulse LED), РКН-40 (live 230/278V LED)
 * - Lower DIN rail: УЗО 40А/30мА Тип A (working ТЕСТ button + internal differential toroid in cutaway!),
 *   C10 Light, C16 Sockets (internal coil + glowing bending bimetal in cutaway!), C16 Washer
 * - Brass PIN-type comb busbar (гребёнка) bridging C10/C16/C16
 * - Flexible ПУГВ 6mm² internal harness with crimped НШВИ 6-12 ferrules
 * - Blue N busbar & Yellow-Green PE busbar on insulated DIN holders
 */
export function buildPanelShield3D(): PanelShield3D {
  const group = new THREE.Group();
  group.position.copy(ROOM_ANCHORS.panelPos);

  const hitMeshes: THREE.Object3D[] = [];
  const targetMap = new Map<string, THREE.Object3D>();

  const metalCaseMat = new THREE.MeshStandardMaterial({ color: '#D4DAE2', metalness: 0.35, roughness: 0.45 });
  const innerBackMat = new THREE.MeshStandardMaterial({ color: '#2B323D', roughness: 0.65, metalness: 0.25 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#BDC6D1', metalness: 0.88, roughness: 0.28 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D8A94B', metalness: 0.92, roughness: 0.24 });
  const copperMat = new THREE.MeshStandardMaterial({ color: '#D47639', metalness: 0.94, roughness: 0.2 });
  const whitePlasticMat = new THREE.MeshPhysicalMaterial({
    color: '#F1F3F6',
    roughness: 0.32,
    clearcoat: 0.16,
  });

  const W = 0.42;
  const H = 0.48;

  // 1) Recessed panel enclosure back & perimeter walls
  const backBox = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, H - 0.02, 0.055), innerBackMat);
  backBox.position.z = -0.028;
  group.add(backBox);

  // Outer flush trim frame against wall plaster
  const frameT = 0.024;
  const addBar = (bw: number, bh: number, x: number, y: number) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, 0.022, 2, 0.004), whitePlasticMat);
    m.position.set(x, y, 0.008);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  addBar(W, frameT, 0, H / 2 - frameT / 2);
  addBar(W, frameT, 0, -H / 2 + frameT / 2);
  addBar(frameT, H, -W / 2 + frameT / 2, 0);
  addBar(frameT, H, W / 2 - frameT / 2, 0);

  // Two TS-35 Galvanized DIN Rails (Upper row y = +0.105, Lower row y = -0.055)
  for (const ry of [0.105, -0.055]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.035, 0.008), steelMat);
    rail.position.set(0, ry, -0.002);
    group.add(rail);
  }

  // Helper to build a scaled modular DIN device (1 mod = 0.0195 m wide, 0.082 m tall, 0.058 m deep)
  const makeDinShell = (
    mods: number,
    faceTex: THREE.Texture,
    emissiveScreen = false
  ) => {
    const dw = mods * 0.02;
    const dh = 0.082;
    const g = new THREE.Group();

    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#EAECEF',
      roughness: 0.34,
      clearcoat: 0.14,
      transparent: true,
      opacity: 1,
    });
    const rear = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.0012, dh, 0.038, 2, 0.002), shellMat);
    rear.position.z = 0.018;
    rear.castShadow = true;
    g.add(rear);

    const nose = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.0014, 0.046, 0.018, 2, 0.002), shellMat);
    nose.position.z = 0.045;
    nose.castShadow = true;
    g.add(nose);

    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: emissiveScreen ? 0.18 : 0.32,
      emissive: emissiveScreen ? new THREE.Color('#ffffff') : new THREE.Color('#000000'),
      emissiveMap: emissiveScreen ? faceTex : null,
      emissiveIntensity: emissiveScreen ? 0.55 : 0,
      transparent: true,
      opacity: 1,
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.0028, 0.043), faceMat);
    face.position.z = 0.0545;
    g.add(face);

    // Top & bottom realistic brass screw wells
    for (let i = 0; i < mods; i++) {
      const tx = -((mods - 1) * 0.01) + i * 0.02;
      for (const ty of [0.033, -0.033]) {
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 12), brassMat);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(tx, ty, 0.036);
        g.add(screw);
      }
    }

    return { group: g, shellMat, faceMat, face };
  };

  const makeToggleLever = (mods: number, color: string) => {
    const piv = new THREE.Group();
    piv.position.set(0, -0.011, 0.054);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3 });
    const arm = new THREE.Mesh(
      new RoundedBoxGeometry(mods * 0.016, 0.0055, 0.014, 2, 0.001),
      mat
    );
    arm.position.z = 0.0065;
    piv.add(arm);
    return piv;
  };

  // =========================================================================
  // UPPER DIN ROW: 2P C40 + МЕРКУРИЙ 201.5 + РКН-40
  // =========================================================================
  const upperY = 0.105;

  // 1) Main 2P C40 Breaker
  const mainTex = createMcbFaceTexture(40, 'Ввод 2P', true);
  const mainMcb = makeDinShell(2, mainTex);
  mainMcb.group.position.set(-0.145, upperY, 0);
  const mainLever = makeToggleLever(2, '#1F2937');
  mainMcb.group.add(mainLever);
  const mainHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.088, 0.075),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mainHit.position.z = 0.035;
  mainHit.userData = { hitId: 'panel:mcbMain' };
  mainMcb.group.add(mainHit);
  hitMeshes.push(mainHit);
  targetMap.set('panel:mcbMain', mainLever);
  group.add(mainMcb.group);

  // 2) Electric Meter «Меркурий 201.5» (4 modules wide!)
  const mercuryCanvas = new MercuryMeterCanvas();
  const meterBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.092, 0.105, 0.056, 3, 0.004),
    new THREE.MeshStandardMaterial({ color: '#E8ECEF', roughness: 0.32 })
  );
  meterBody.position.set(-0.048, upperY, 0.026);
  meterBody.castShadow = true;
  group.add(meterBody);

  const meterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.086, 0.098),
    new THREE.MeshStandardMaterial({
      map: mercuryCanvas.texture,
      roughness: 0.24,
      emissive: '#ffffff',
      emissiveMap: mercuryCanvas.texture,
      emissiveIntensity: 0.15,
    })
  );
  meterFace.position.set(-0.048, upperY, 0.0548);
  group.add(meterFace);

  // 3) Voltage Relay РКН-40 (2 modules, mounted on upper right!)
  const rknCanvas = new RknDisplayCanvas();
  const rknMod = makeDinShell(2, rknCanvas.texture, true);
  rknMod.group.position.set(0.055, upperY, 0);
  group.add(rknMod.group);

  // =========================================================================
  // LOWER DIN ROW: УЗО 40А 30мА + C10 Свет + C16 Розетки + C16 Стиралка + PIN ГРЕБЁНКА!
  // =========================================================================
  const lowerY = -0.055;

  // 4) RCD УЗО 40А 30мА Тип A (with X-ray toroidal core!)
  const rcdTex = createRcdFaceTexture(40, 30);
  const rcdMod = makeDinShell(2, rcdTex);
  rcdMod.group.position.set(-0.115, lowerY, 0);
  const rcdLever = makeToggleLever(2, '#2563EB');
  rcdMod.group.add(rcdLever);

  // Real clickable blue "ТЕСТ" button on RCD!
  const rcdTestBtn = new THREE.Mesh(
    new RoundedBoxGeometry(0.011, 0.008, 0.008, 2, 0.001),
    new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.25 })
  );
  rcdTestBtn.position.set(0.011, -0.001, 0.056);
  rcdMod.group.add(rcdTestBtn);

  const rcdTestHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  rcdTestHit.position.copy(rcdTestBtn.position);
  rcdTestHit.userData = { hitId: 'panel:rcdTest' };
  rcdMod.group.add(rcdTestHit);
  hitMeshes.push(rcdTestHit);
  targetMap.set('panel:rcdTest', rcdTestBtn);

  const rcdToggleHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.036, 0.04),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  rcdToggleHit.position.set(0, -0.018, 0.055);
  rcdToggleHit.userData = { hitId: 'panel:rcdToggle' };
  rcdMod.group.add(rcdToggleHit);
  hitMeshes.push(rcdToggleHit);
  targetMap.set('panel:rcdToggle', rcdLever);

  // Internal RCD toroidal core (visible in cutaway/X-ray!)
  const rcdInternals = new THREE.Group();
  const rcdTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.011, 0.0032, 12, 24),
    new THREE.MeshStandardMaterial({ color: '#272D36', metalness: 0.5, roughness: 0.4 })
  );
  rcdTorus.position.set(0, 0.006, 0.03);
  rcdInternals.add(rcdTorus);
  const rcdFluxMat = new THREE.MeshBasicMaterial({
    color: '#22C55E',
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
  });
  const rcdFluxRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0015, 10, 24), rcdFluxMat);
  rcdFluxRing.position.set(0, 0.006, 0.034);
  rcdInternals.add(rcdFluxRing);
  rcdMod.group.add(rcdInternals);
  group.add(rcdMod.group);

  // 5) Group MCBs: C10 Свет, C16 Розетки (with X-ray coil + bimetal!), C16 Стиралка
  const mcbLight = makeDinShell(1, createMcbFaceTexture(10, 'Свет', false));
  mcbLight.group.position.set(-0.052, lowerY, 0);
  const lightLever = makeToggleLever(1, '#1F2937');
  mcbLight.group.add(lightLever);
  const lightHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.082, 0.07),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  lightHit.position.z = 0.035;
  lightHit.userData = { hitId: 'panel:c10Light' };
  mcbLight.group.add(lightHit);
  hitMeshes.push(lightHit);
  targetMap.set('panel:c10Light', lightLever);
  group.add(mcbLight.group);

  const mcbSocket = makeDinShell(1, createMcbFaceTexture(16, 'Розетки', false));
  mcbSocket.group.position.set(-0.028, lowerY, 0);
  const sockLever = makeToggleLever(1, '#1F2937');
  mcbSocket.group.add(sockLever);
  const sockMcbHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.082, 0.07),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  sockMcbHit.position.z = 0.035;
  sockMcbHit.userData = { hitId: 'panel:c16Socket' };
  mcbSocket.group.add(sockMcbHit);
  hitMeshes.push(sockMcbHit);
  targetMap.set('panel:c16Socket', sockLever);

  // Internal solenoid coil & bending bimetallic strip inside C16 Sockets!
  const c16Internals = new THREE.Group();
  const coilMat = copperMat.clone();
  for (let i = 0; i < 5; i++) {
    const turn = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0012, 8, 16), coilMat);
    turn.rotation.x = Math.PI / 2;
    turn.position.set(0, 0.015 + (i - 2) * 0.0026, 0.033);
    c16Internals.add(turn);
  }
  const bimetalPivot = new THREE.Group();
  bimetalPivot.position.set(-0.003, -0.024, 0.034);
  const bimetalMat = new THREE.MeshStandardMaterial({
    color: '#D4DFE8',
    metalness: 0.85,
    roughness: 0.25,
    emissive: '#FF4500',
    emissiveIntensity: 0,
  });
  const bimetalStrip = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.026, 0.006), bimetalMat);
  bimetalStrip.position.y = 0.013;
  bimetalPivot.add(bimetalStrip);
  c16Internals.add(bimetalPivot);
  mcbSocket.group.add(c16Internals);
  group.add(mcbSocket.group);

  const mcbWasher = makeDinShell(1, createMcbFaceTexture(16, 'Стиралка', false));
  mcbWasher.group.position.set(-0.004, lowerY, 0);
  const washLever = makeToggleLever(1, '#1F2937');
  mcbWasher.group.add(washLever);
  const washMcbHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.082, 0.07),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  washMcbHit.position.z = 0.035;
  washMcbHit.userData = { hitId: 'panel:c16Washer' };
  mcbWasher.group.add(washMcbHit);
  hitMeshes.push(washMcbHit);
  targetMap.set('panel:c16Washer', washLever);
  group.add(mcbWasher.group);

  // 6) Brass PIN Comb Busbar (Гребёнка 1P PIN) across top of C10/C16/C16!
  const pinCombGroup = new THREE.Group();
  pinCombGroup.position.set(-0.028, lowerY + 0.044, 0.026);
  const combIns = new THREE.Mesh(
    new RoundedBoxGeometry(0.076, 0.012, 0.01, 2, 0.002),
    new THREE.MeshStandardMaterial({ color: '#E2D8C4', roughness: 0.35 })
  );
  pinCombGroup.add(combIns);
  for (const px of [-0.024, 0, 0.024]) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.0022), copperMat);
    pin.position.set(px, -0.011, 0);
    pinCombGroup.add(pin);
  }
  group.add(pinCombGroup);

  // 7) Flexible ПУГВ 6mm² Harness with Crimped НШВИ 6-12 Ferrules!
  const pugvGroup = new THREE.Group();
  group.add(pugvGroup);

  const makeJumper = (pts: [number, number, number][], color: string) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, 0.0028, 8, false),
      new THREE.MeshStandardMaterial({ color, roughness: 0.32 })
    );
    pugvGroup.add(mesh);
  };
  // Main 2P C40 -> Meter -> РКН -> УЗО -> Group PIN comb
  makeJumper([[-0.155, upperY - 0.034, 0.024], [-0.12, upperY - 0.06, 0.015], [-0.075, upperY - 0.052, 0.024]], '#7A4220');
  makeJumper([[-0.135, upperY - 0.034, 0.024], [-0.10, upperY - 0.064, 0.013], [-0.025, upperY - 0.052, 0.024]], '#1B66C9');
  makeJumper([[0.045, upperY - 0.034, 0.024], [0.02, 0.025, 0.014], [-0.125, lowerY + 0.036, 0.024]], '#7A4220');
  makeJumper([[0.065, upperY - 0.034, 0.024], [0.03, 0.02, 0.012], [-0.105, lowerY + 0.036, 0.024]], '#1B66C9');
  makeJumper([[-0.125, lowerY - 0.034, 0.024], [-0.09, lowerY - 0.055, 0.018], [-0.052, lowerY + 0.036, 0.024]], '#7A4220');
  makeJumper([[-0.105, lowerY - 0.034, 0.024], [-0.095, -0.165, 0.022]], '#1B66C9');

  // Interactive visible ПУГВ 6mm² wire end + НШВИ 6-12 crimp ferrule demo stub (for Mission 4!)
  const pugvStubGroup = new THREE.Group();
  pugvStubGroup.position.set(0.11, -0.055, 0.038);
  group.add(pugvStubGroup);

  const stubJacket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0042, 0.0042, 0.05, 12),
    new THREE.MeshStandardMaterial({ color: '#7A4220', roughness: 0.34 })
  );
  stubJacket.position.y = -0.025;
  pugvStubGroup.add(stubJacket);

  // Stranded copper filaments visible when stripped
  const stubCopper = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0032, 0.016, 12), copperMat);
  stubCopper.position.y = 0.008;
  pugvStubGroup.add(stubCopper);

  // Yellow-collared tinned-copper НШВИ 6-12 ferrule!
  const ferruleGroup = new THREE.Group();
  const ferruleCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0052, 0.0056, 0.009, 12),
    new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.3 })
  );
  ferruleCollar.position.y = 0.003;
  ferruleGroup.add(ferruleCollar);
  const ferruleTube = new THREE.Mesh(new THREE.BoxGeometry(0.0052, 0.014, 0.0052), steelMat);
  ferruleTube.position.y = 0.014;
  ferruleGroup.add(ferruleTube);
  pugvStubGroup.add(ferruleGroup);

  // 8) N (blue) & PE (yellow-green) Insulated Brass Busbars at bottom of panel!
  const makeBusbar = (x: number, isN: boolean) => {
    const bg = new THREE.Group();
    bg.position.set(x, -0.17, 0.018);
    const holder = new THREE.Mesh(
      new RoundedBoxGeometry(0.11, 0.024, 0.022, 2, 0.003),
      new THREE.MeshStandardMaterial({ color: isN ? '#1D6FD8' : '#1E9B42', roughness: 0.35 })
    );
    bg.add(holder);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.011, 0.012), brassMat);
    bar.position.set(0, 0.003, 0.009);
    bg.add(bar);
    for (let i = 0; i < 5; i++) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.004, 10), brassMat);
      sc.rotation.x = Math.PI / 2;
      sc.position.set(-0.036 + i * 0.018, 0.003, 0.016);
      bg.add(sc);
    }
    group.add(bg);
    return bg;
  };
  makeBusbar(-0.085, true);
  makeBusbar(0.075, false);

  // 9) Removable White Protective Plastron Mask (Пластрон с 4 угловыми винтами!)
  const plastronGroup = new THREE.Group();
  plastronGroup.position.z = 0.044;
  group.add(plastronGroup);

  const plastronMat = new THREE.MeshStandardMaterial({
    color: '#EEF0F3',
    roughness: 0.36,
    transparent: true,
    opacity: 1,
  });
  // Top strip, middle divider strip, bottom strip, side panels leaving cutouts for the 2 DIN rows!
  const addMaskRect = (mw: number, mh: number, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(mw, mh, 0.005), plastronMat);
    m.position.set(x, y, 0);
    m.castShadow = true;
    plastronGroup.add(m);
  };
  addMaskRect(W - 0.052, 0.08, 0, 0.19); // top mask
  addMaskRect(W - 0.052, 0.085, 0, 0.022); // middle bridge between DIN rows
  addMaskRect(W - 0.052, 0.13, 0, -0.165); // bottom mask hiding busbars
  addMaskRect(0.06, 0.12, 0.155, -0.055); // right blanking plate on lower row

  const plastronScrews: THREE.Mesh[] = [];
  for (const sx of [-0.155, 0.155]) {
    for (const sy of [0.195, -0.195]) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.007, 12), steelMat);
      sc.rotation.x = Math.PI / 2;
      sc.position.set(sx, sy, 0.005);
      plastronGroup.add(sc);
      plastronScrews.push(sc);
    }
  }

  // 10) Hinged Tinted Acrylic Front Door (Тонированная дверца щитка!)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-W / 2 + 0.012, 0, 0.022);
  group.add(doorPivot);

  const doorGlass = new THREE.Mesh(
    new RoundedBoxGeometry(W - 0.024, H - 0.024, 0.008, 2, 0.003),
    new THREE.MeshPhysicalMaterial({
      color: '#1F2937',
      transparent: true,
      opacity: 0.56,
      roughness: 0.1,
      metalness: 0.12,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  doorGlass.position.set((W - 0.024) / 2, 0, 0.036);
  doorPivot.add(doorGlass);

  // Brushed latch handle on right side of door
  const doorHandle = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.075, 0.018, 2, 0.004), metalCaseMat);
  doorHandle.position.set(W - 0.048, 0, 0.046);
  doorPivot.add(doorHandle);

  // Interactive Hit Targets for Panel Missions!
  const addHit = (hitId: string, x: number, y: number, z: number, bw: number, bh: number, bd = 0.04) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m.position.set(x, y, z);
    m.userData = { hitId };
    group.add(m);
    hitMeshes.push(m);
    targetMap.set(hitId, m);
    return m;
  };

  const doorHit = new THREE.Mesh(
    new THREE.BoxGeometry(W, H, 0.03),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  doorHit.position.set((W - 0.024) / 2, 0, 0.045);
  doorHit.userData = { hitId: 'panel:door' };
  doorPivot.add(doorHit);
  hitMeshes.push(doorHit);
  targetMap.set('panel:door', doorHandle);

  addHit('panel:plastronScrews', 0.155, 0.195, 0.056, 0.08, 0.08, 0.05);
  addHit('panel:plastron', 0, -0.15, 0.056, 0.32, 0.12, 0.04);
  addHit('panel:dinRailSlot', -0.04, lowerY, 0.03, 0.22, 0.1, 0.06);
  addHit('panel:combSlot', -0.028, lowerY + 0.044, 0.04, 0.09, 0.036, 0.05);
  addHit('panel:pugvEnds', 0.11, -0.055, 0.045, 0.075, 0.09, 0.06);
  addHit('panel:terminalScrews', -0.028, lowerY + 0.034, 0.048, 0.14, 0.04, 0.05);
  addHit('panel:testPoint', -0.145, upperY - 0.036, 0.048, 0.06, 0.04, 0.05);

  let smoothDoorAngle = 0;
  let lastXray = false;

  return {
    group,
    hitMeshes,
    getTargetWorldPos(hitId) {
      const obj = targetMap.get(hitId);
      if (!obj) return null;
      const v = new THREE.Vector3();
      obj.getWorldPosition(v);
      return v;
    },
    update(state, dt, time) {
      const p = state.panel;

      // 1) Smooth door hinge swing (0° closed -> -148° wide open to the left, completely clear of macro camera!)
      const targetDoor = p.doorOpen ? -2.58 : 0;
      smoothDoorAngle += (targetDoor - smoothDoorAngle) * Math.min(1, dt * 8);
      doorPivot.rotation.y = smoothDoorAngle;
      doorHit.visible = !p.doorOpen; // Once open, don't block clicks inside panel!

      // 2) Plastron screws & mask visibility
      plastronGroup.visible = !p.plastronRemoved;
      for (const sc of plastronScrews) {
        sc.position.z = p.plastronScrewsOut ? 0.02 : 0.005;
        sc.rotation.z = p.plastronScrewsOut ? 3.5 : 0;
      }

      // 3) Mounted modular devices & PIN comb & ПУГВ/НШВИ stub visibility
      rknMod.group.visible = p.rknMounted;
      rcdMod.group.visible = p.rcdMounted;
      mcbLight.group.visible = p.groupMcbsMounted;
      mcbSocket.group.visible = p.groupMcbsMounted;
      mcbWasher.group.visible = p.groupMcbsMounted;
      pinCombGroup.visible = p.pinCombMounted;
      pugvGroup.visible = p.pugvConnected;

      // Show ПУГВ/НШВИ work stub right during Mission 4 steps before it is connected!
      pugvStubGroup.visible = p.plastronRemoved && !p.pugvConnected && p.pinCombMounted;
      stubCopper.visible = p.pugvStripped && !p.pugvCrimped;
      ferruleGroup.visible = p.pugvCrimped;

      // 4) Live toggle lever angles
      const setLev = (lev: THREE.Group, on: boolean) => {
        const tgt = on ? -0.46 : 0.46;
        lev.rotation.x += (tgt - lev.rotation.x) * Math.min(1, dt * 16);
      };
      setLev(mainLever, p.mainC40On);
      setLev(rcdLever, p.rcdOn && !p.rcdTripped);
      setLev(lightLever, p.c10LightOn && !p.c10Tripped);
      setLev(sockLever, p.c16SocketOn && !p.c16SocketTripped);
      setLev(washLever, p.c16WasherOn && !p.c16WasherTripped);

      // 5) Live Меркурий 201.5 & РКН-40 dynamic displays!
      const ledBlink = state.totalPowerW > 20 && Math.sin(p.meterPulsePhase) > 0.65;
      mercuryCanvas.update(p.meterKwh, state.totalPowerW, ledBlink);
      rknCanvas.update(
        p.mainC40On ? state.supplyVoltage : 0,
        p.mainC40On && p.rknClosed && !p.rknTripped,
        p.rknTripped
      );

      // 6) Cutaway / X-ray internal mechanisms (C16 bimetal + RCD toroid!)
      const isXray = state.wallLayer === 'xray';
      if (isXray !== lastXray) {
        lastXray = isXray;
        for (const mod of [mcbSocket, rcdMod]) {
          mod.shellMat.opacity = isXray ? 0.18 : 1.0;
          mod.shellMat.depthWrite = !isXray;
          mod.shellMat.needsUpdate = true;
          mod.face.visible = !isXray;
        }
      }
      c16Internals.visible = isXray;
      rcdInternals.visible = isXray;

      // Animate C16 bimetal bending & glowing hot during 4.4 kW overload!
      bimetalPivot.rotation.z = -p.c16ThermalLoad * 0.52;
      bimetalMat.emissiveIntensity = 0.2 + p.c16ThermalLoad * 3.8;
      coilMat.emissive.set('#FF9E2C');
      coilMat.emissiveIntensity = Math.min(1.5, state.currentSocketA / 15);

      // Animate RCD toroid magnetic balance ring!
      if (state.rcdDiffMa > 5 || p.rcdTripped) {
        rcdFluxMat.color.set('#EF4444');
        rcdFluxMat.opacity = 0.55 + 0.45 * Math.sin(time * 14);
      } else if (state.totalCurrentA > 0.05) {
        rcdFluxMat.color.set('#22C55E');
        rcdFluxMat.opacity = 0.55 + 0.2 * Math.sin(time * 5);
      } else {
        rcdFluxMat.opacity = 0.18;
      }
    },
  };
}
