import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { APPLIANCE_PRESETS, getComponentTerminals } from '../sim/componentDefs';
import type { ComponentConfig, ComponentRuntimeState } from '../sim/types';
import {
  createBadgeTexture,
  createMcbFaceTexture,
  createNameplateTexture,
  createRcdFaceTexture,
  createSourceFaceTexture,
  getBrushedMetalTexture,
  getGlowSpriteTexture,
  getPlasticBumpTexture,
  RknDisplayCanvas,
} from './proceduralTextures';
import { createTerminalRingShaderMaterial } from './shaders';

export interface TerminalVisual {
  compId: string;
  termId: string;
  key: string;
  hitMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  screwGroup: THREE.Group;
  worldPos: THREE.Vector3;
}

export interface BuiltComponent3D {
  id: string;
  config: ComponentConfig;
  group: THREE.Group;
  terminals: TerminalVisual[];
  interactiveMeshes: THREE.Object3D[];
  update: (
    state: ComponentRuntimeState,
    dt: number,
    time: number,
    xrayMode: boolean,
    connectedTermIds: Set<string>
  ) => void;
  dispose: () => void;
}

// Shared reusable geometries/materials helper factory
function makeShellMat(color: string, roughness = 0.36): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.04,
    clearcoat: 0.16,
    clearcoatRoughness: 0.35,
    bumpMap: getPlasticBumpTexture(),
    bumpScale: 0.015,
  });
}

function makeBrassMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: '#D8A94B',
    metalness: 0.9,
    roughness: 0.25,
  });
}

function makeCopperMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: '#D27538',
    metalness: 0.92,
    roughness: 0.22,
  });
}

function makeSteelMat(): THREE.MeshStandardMaterial {
  const tex = getBrushedMetalTexture();
  return new THREE.MeshStandardMaterial({
    color: '#C2CCD6',
    metalness: 0.85,
    roughness: 0.3,
    roughnessMap: tex,
    bumpMap: tex,
    bumpScale: 0.02,
  });
}

/** Build a tactile recessed brass screw terminal + generous touch hit-target + glow ring */
function createTerminalVisual(
  comp: ComponentConfig,
  termId: string,
  localPos: [number, number, number],
  exitDir: [number, number, number],
  shortLabel: string,
  expectedRole?: string
): TerminalVisual {
  const screwGroup = new THREE.Group();
  screwGroup.position.set(localPos[0], localPos[1], localPos[2]);

  // Brass tunnel cage collar
  const cageMat = makeBrassMat();
  const collarGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.5, 18);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, cageMat);
  collar.castShadow = true;
  screwGroup.add(collar);

  // Dark inner cavity ring
  const holeMat = new THREE.MeshStandardMaterial({ color: '#11161D', roughness: 0.9 });
  const holeGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.54, 14);
  holeGeo.rotateX(Math.PI / 2);
  screwGroup.add(new THREE.Mesh(holeGeo, holeMat));

  // Slotted brass screw head facing front (+Z)
  const headGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.16, 18);
  headGeo.rotateX(Math.PI / 2);
  const head = new THREE.Mesh(headGeo, cageMat);
  head.position.z = 0.28;
  screwGroup.add(head);

  // Cross-slot (Pozidriv style)
  const slotMat = new THREE.MeshStandardMaterial({ color: '#4A3918', roughness: 0.8 });
  const slot1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.06), slotMat);
  slot1.position.z = 0.35;
  slot1.rotation.z = 0.35;
  screwGroup.add(slot1);
  const slot2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.06), slotMat);
  slot2.position.z = 0.35;
  slot2.rotation.z = 0.35;
  screwGroup.add(slot2);

  // Small color-coded indicator dot behind collar
  const dotColor =
    expectedRole === 'L'
      ? '#9A5428'
      : expectedRole === 'N'
        ? '#2563EB'
        : expectedRole === 'PE'
          ? '#84CC16'
          : expectedRole === 'L_SW'
            ? '#E2DDD5'
            : '#94A3B8';
  const dot = new THREE.Mesh(
    new THREE.RingGeometry(0.43, 0.54, 18),
    new THREE.MeshBasicMaterial({ color: dotColor, side: THREE.DoubleSide })
  );
  dot.position.z = 0.24;
  screwGroup.add(dot);

  // Animated shader ring for hover/hint/active selection
  const ringMat = createTerminalRingShaderMaterial();
  const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), ringMat);
  ringMesh.position.z = 0.46;
  screwGroup.add(ringMesh);

  // Generous invisible touch-friendly hit sphere (0.98cm radius -> very easy on Android!)
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData = {
    interactiveType: 'terminal',
    compId: comp.id,
    termId,
    shortLabel,
  };
  screwGroup.add(hitMesh);

  // Wire entry funnel slight cue along exitDir
  const funnelGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.32, 12);
  const funnel = new THREE.Mesh(funnelGeo, holeMat);
  funnel.position.set(exitDir[0] * 0.32, exitDir[1] * 0.32, 0);
  screwGroup.add(funnel);

  const worldPos = new THREE.Vector3(
    comp.position[0] + localPos[0],
    comp.position[1] + localPos[1],
    comp.position[2] + localPos[2]
  );

  return {
    compId: comp.id,
    termId,
    key: `${comp.id}:${termId}`,
    hitMesh,
    ringMesh,
    ringMat,
    screwGroup,
    worldPos,
  };
}

/** Add a sleek engraved nameplate mounted neatly below or above a component */
function addNameplate(
  parent: THREE.Group,
  title: string,
  subtitle: string | undefined,
  yOffset: number,
  width = 6.2,
  accent = '#F59E0B'
): { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial } {
  const tex = createNameplateTexture(title, subtitle, accent);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    metalness: 0.22,
  });
  const plate = new THREE.Mesh(new RoundedBoxGeometry(width, 1.45, 0.22, 2, 0.06), [
    new THREE.MeshStandardMaterial({ color: '#1E2530', metalness: 0.5, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#1E2530', metalness: 0.5, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#1E2530', metalness: 0.5, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#1E2530', metalness: 0.5, roughness: 0.4 }),
    mat,
    new THREE.MeshStandardMaterial({ color: '#1E2530' }),
  ]);
  plate.position.set(0, yOffset, 0.16);
  plate.castShadow = true;
  plate.receiveShadow = true;
  parent.add(plate);
  return { mesh: plate, mat };
}

/** Build the stepped IEC DIN modular casing (1P or 2P) + internal X-ray cutaway mechanism */
function buildDinBreakerOrRcd(
  comp: ComponentConfig,
  is2P: boolean
): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);
  const width = is2P ? 4.0 : 2.0;

  const shellMat = makeShellMat('#EAECEF', 0.36);
  const shellMeshes: THREE.Mesh[] = [];

  // Rear base body (full height 8.2, depth 4.2)
  const rearBody = new THREE.Mesh(
    new RoundedBoxGeometry(width - 0.08, 8.2, 4.2, 3, 0.16),
    shellMat
  );
  rearBody.position.set(0, 0, 2.3);
  rearBody.castShadow = true;
  rearBody.receiveShadow = true;
  group.add(rearBody);
  shellMeshes.push(rearBody);

  // Raised center DIN front nose (height 4.6, protruding to z = 6.2)
  const frontNose = new THREE.Mesh(
    new RoundedBoxGeometry(width - 0.1, 4.65, 2.1, 3, 0.14),
    shellMat
  );
  frontNose.position.set(0, 0, 5.15);
  frontNose.castShadow = true;
  frontNose.receiveShadow = true;
  group.add(frontNose);
  shellMeshes.push(frontNose);

  // Subtle side cooling ribs
  const ribMat = makeShellMat('#CFD5DD', 0.5);
  for (let i = -1; i <= 1; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.16, 2.8), ribMat);
    rib.position.set(0, i * 0.55, 2.4);
    group.add(rib);
    shellMeshes.push(rib);
  }

  // Front crisp faceplate decal
  let currentRating = comp.ratingAmps ?? 16;
  let faceTex: THREE.CanvasTexture;
  let rknDisplay: RknDisplayCanvas | null = null;

  if (comp.kind === 'rkn') {
    rknDisplay = new RknDisplayCanvas();
    faceTex = rknDisplay.texture;
  } else if (comp.kind === 'rcd') {
    faceTex = createRcdFaceTexture(currentRating, comp.leakageMa ?? 30);
  } else {
    faceTex = createMcbFaceTexture(currentRating, comp.sublabel, is2P);
  }

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: comp.kind === 'rkn' ? 0.18 : 0.34,
    metalness: 0.02,
    emissive: comp.kind === 'rkn' ? new THREE.Color('#ffffff') : new THREE.Color('#000000'),
    emissiveMap: comp.kind === 'rkn' ? faceTex : null,
    emissiveIntensity: comp.kind === 'rkn' ? 0.55 : 0,
  });
  const facePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.24, 4.35),
    faceMat
  );
  facePlane.position.set(0, 0, 6.22);
  group.add(facePlane);

  // Interactive toggle lever (for mcb1p, mcb2p, rcd)
  const interactiveMeshes: THREE.Object3D[] = [];
  let leverPivot: THREE.Group | null = null;
  let flagMat: THREE.MeshStandardMaterial | null = null;
  let testBtnMesh: THREE.Mesh | null = null;

  if (comp.kind !== 'rkn') {
    // Mechanical ON/OFF indicator window (Red = ВКЛ, Green = ОТКЛ — IEC standard!)
    flagMat = new THREE.MeshStandardMaterial({
      color: '#22C55E',
      emissive: '#14532D',
      emissiveIntensity: 0.35,
      roughness: 0.28,
    });
    const flagMesh = new THREE.Mesh(new THREE.BoxGeometry(is2P ? 1.1 : 0.72, 0.38, 0.15), flagMat);
    flagMesh.position.set(is2P ? -0.8 : 0, -0.15, 6.24);
    group.add(flagMesh);

    // Toggle actuator bar
    leverPivot = new THREE.Group();
    leverPivot.position.set(0, -1.05, 6.18);

    const leverColor =
      comp.kind === 'rcd' ? '#2563EB' : is2P ? '#1F2937' : '#252B34';
    const leverMat = makeShellMat(leverColor, 0.3);
    const leverWidth = is2P ? 3.1 : 1.38;

    const arm = new THREE.Mesh(
      new RoundedBoxGeometry(leverWidth, 0.42, 1.35, 2, 0.08),
      leverMat
    );
    arm.position.set(0, 0, 0.58);
    arm.castShadow = true;
    leverPivot.add(arm);

    // Ergonomic raised thumb lip at tip of lever
    const tip = new THREE.Mesh(
      new RoundedBoxGeometry(leverWidth + 0.08, 0.62, 0.38, 2, 0.09),
      leverMat
    );
    tip.position.set(0, 0.05, 1.24);
    tip.castShadow = true;
    leverPivot.add(tip);

    // Generous click target on lever & front face
    const toggleHit = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.95, 3.0, 2.2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    toggleHit.position.set(0, -0.35, 0.6);
    toggleHit.userData = { interactiveType: 'toggle', compId: comp.id };
    leverPivot.add(toggleHit);
    interactiveMeshes.push(toggleHit);

    group.add(leverPivot);
  }

  // Real clickable "ТЕСТ" button on RCD!
  if (comp.kind === 'rcd') {
    const btnMat = makeShellMat('#0284C7', 0.25);
    testBtnMesh = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.68, 0.55, 2, 0.08), btnMat);
    testBtnMesh.position.set(1.05, -0.05, 6.32);
    testBtnMesh.castShadow = true;
    testBtnMesh.userData = { interactiveType: 'testButton', compId: comp.id };
    group.add(testBtnMesh);
    interactiveMeshes.push(testBtnMesh);

    const tBadge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.52),
      new THREE.MeshBasicMaterial({ map: createBadgeTexture('Т', '#0284C7', '#FFFFFF') })
    );
    tBadge.position.set(0, 0, 0.285);
    testBtnMesh.add(tBadge);
  }

  // =========================================================================
  // X-RAY INTERNAL MECHANICS (visible when xrayMode === true!)
  // =========================================================================
  const internalsGroup = new THREE.Group();
  internalsGroup.visible = false;
  group.add(internalsGroup);

  let bimetalGroup: THREE.Group | null = null;
  let bimetalMat: THREE.MeshStandardMaterial | null = null;
  let coilMat: THREE.MeshStandardMaterial | null = null;
  let toroidHaloMat: THREE.MeshBasicMaterial | null = null;
  let toroidRing: THREE.Mesh | null = null;

  if (comp.kind === 'mcb1p' || comp.kind === 'mcb2p') {
    const copper = makeCopperMat();
    const steel = makeSteelMat();

    // Copper electromagnetic solenoid coil (instant short-circuit trip)
    coilMat = copper.clone();
    const coilGroup = new THREE.Group();
    coilGroup.position.set(0, 1.55, 3.6);
    for (let i = 0; i < 6; i++) {
      const turn = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.11, 10, 22), coilMat);
      turn.rotation.x = Math.PI / 2;
      turn.position.y = (i - 2.5) * 0.25;
      coilGroup.add(turn);
    }
    // Steel plunger core inside coil
    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.0, 14), steel);
    coilGroup.add(plunger);
    internalsGroup.add(coilGroup);

    // Bimetallic thermal strip (bends & glows red-orange on overload!)
    bimetalGroup = new THREE.Group();
    bimetalGroup.position.set(-0.32, -2.35, 3.7);
    bimetalMat = new THREE.MeshStandardMaterial({
      color: '#D4DFE8',
      metalness: 0.85,
      roughness: 0.25,
      emissive: '#FF4500',
      emissiveIntensity: 0,
    });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.7, 0.65), bimetalMat);
    strip.position.y = 1.3;
    bimetalGroup.add(strip);
    internalsGroup.add(bimetalGroup);

    // Arc chute metallic splitter plates (дугогасительная камера)
    for (let i = 0; i < 6; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 1.0), steel);
      plate.position.set(0.32, -2.2 + i * 0.28, 1.65);
      internalsGroup.add(plate);
    }
  }

  if (comp.kind === 'rcd') {
    // Ferrite toroidal differential transformer core!
    const ferriteMat = new THREE.MeshStandardMaterial({
      color: '#2B3038',
      metalness: 0.45,
      roughness: 0.42,
    });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.32, 16, 32), ferriteMat);
    torus.position.set(0, 0.65, 2.9);
    internalsGroup.add(torus);

    // L & N copper windings wrapping opposite sides of the toroid
    const copperL = new THREE.MeshStandardMaterial({ color: '#B45309', metalness: 0.85, roughness: 0.25 });
    const copperN = new THREE.MeshStandardMaterial({ color: '#2563EB', metalness: 0.75, roughness: 0.3 });
    for (let i = 0; i < 5; i++) {
      const aL = Math.PI * 0.72 + (i - 2) * 0.22;
      const wL = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.07, 8, 16), copperL);
      wL.position.set(Math.cos(aL) * 1.05, 0.65 + Math.sin(aL) * 1.05, 2.9);
      wL.rotation.y = Math.PI / 2;
      wL.rotation.x = aL;
      internalsGroup.add(wL);

      const aN = -0.22 + (i - 2) * 0.22;
      const wN = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.07, 8, 16), copperN);
      wN.position.set(Math.cos(aN) * 1.05, 0.65 + Math.sin(aN) * 1.05, 2.9);
      wN.rotation.y = Math.PI / 2;
      wN.rotation.x = aN;
      internalsGroup.add(wN);
    }

    // Glowing differential magnetic flux balance halo inside the toroid
    toroidHaloMat = new THREE.MeshBasicMaterial({
      color: '#22C55E',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
    });
    toroidRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.12, 12, 32), toroidHaloMat);
    toroidRing.position.set(0, 0.65, 3.28);
    internalsGroup.add(toroidRing);
  }

  // Terminals
  const terminals: TerminalVisual[] = [];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  // Thermal glow halo on breaker when overloading
  let leverAngle = comp.initialOn ? 0.48 : -0.48;
  let lastXray = false;

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(state, dt, time, xrayMode) {
      // Dynamic faceplate update if rating changed (Lesson 3: C16 <-> C25)
      if ((comp.kind === 'mcb1p' || comp.kind === 'mcb2p') && state.ratingAmps !== currentRating) {
        currentRating = state.ratingAmps;
        const old = faceMat.map;
        faceMat.map = createMcbFaceTexture(currentRating, comp.sublabel, is2P);
        faceMat.needsUpdate = true;
        old?.dispose();
      }

      // Dynamic РКН 7-segment display update
      if (rknDisplay) {
        rknDisplay.update(state.measuredVoltage, state.isOn && !state.tripped, state.tripped);
      }

      // Smooth spring toggle lever animation
      if (leverPivot) {
        const targetAngle = state.isOn && !state.tripped ? -0.45 : 0.45;
        leverAngle += (targetAngle - leverAngle) * Math.min(1, dt * 16);
        leverPivot.rotation.x = leverAngle;
      }

      // Red (ON) / Green (OFF) mechanical status flag (IEC 60898)
      if (flagMat) {
        const closed = state.isOn && !state.tripped;
        if (state.tripped) {
          const blink = 0.5 + 0.5 * Math.sin(time * 9);
          flagMat.color.set(closed ? '#EF4444' : '#F59E0B');
          flagMat.emissive.set('#F59E0B');
          flagMat.emissiveIntensity = 0.25 + blink * 0.55;
        } else {
          flagMat.color.set(closed ? '#DC2626' : '#16A34A');
          flagMat.emissive.set(closed ? '#991B1B' : '#14532D');
          flagMat.emissiveIntensity = 0.3;
        }
      }

      // X-ray cutaway mode! Trigger shader recompile via needsUpdate when toggling transparency
      const showXray = xrayMode && comp.kind !== 'rkn';
      if (showXray !== lastXray) {
        lastXray = showXray;
        internalsGroup.visible = showXray;
        shellMat.transparent = showXray;
        shellMat.opacity = showXray ? 0.16 : 1.0;
        shellMat.depthWrite = !showXray;
        shellMat.needsUpdate = true;
        ribMat.transparent = showXray;
        ribMat.opacity = showXray ? 0.12 : 1.0;
        ribMat.depthWrite = !showXray;
        ribMat.needsUpdate = true;
        facePlane.visible = !showXray;
      }

      // Animate MCB thermal bimetal bending & glowing
      if (bimetalGroup && bimetalMat) {
        bimetalGroup.rotation.z = -state.thermalLoad * 0.48;
        bimetalMat.emissiveIntensity = 0.25 + state.thermalLoad * 3.4;
      }
      if (coilMat) {
        const surge = state.tripped === 'magnetic' ? 1.0 : Math.min(1, state.currentAmps / 22);
        coilMat.emissive.set('#FF9E2C');
        coilMat.emissiveIntensity = 0.15 + surge * 1.4;
      }

      // Animate RCD differential toroid flux halo
      if (toroidHaloMat && toroidRing) {
        if (state.diffMa > 5 || state.tripped === 'leakage') {
          toroidHaloMat.color.set('#EF4444');
          toroidHaloMat.opacity = 0.55 + 0.45 * Math.sin(time * 14);
          toroidRing.scale.setScalar(1.0 + 0.08 * Math.sin(time * 14));
        } else if (state.currentL > 0.05) {
          toroidHaloMat.color.set('#22C55E');
          toroidHaloMat.opacity = 0.45 + 0.2 * Math.sin(time * 5);
          toroidRing.scale.setScalar(1.0);
        } else {
          toroidHaloMat.opacity = 0.12;
        }
      }
    },
    dispose() {
      faceTex.dispose();
    },
  };
}

/** Build Power Source Feed Block (Ввод 230 В ~ 50 Гц) */
function buildSourceBlock(comp: ComponentConfig): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);
  const w = comp.hasPE ? 6.8 : 5.2;
  const h = 4.5;

  const bodyMat = makeShellMat('#232A34', 0.42);
  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, 2.8, 3, 0.2), bodyMat);
  body.position.set(0, 0, 1.45);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Anodized metal top cap bar
  const cap = new THREE.Mesh(new RoundedBoxGeometry(w + 0.12, 0.45, 2.9, 2, 0.08), makeSteelMat());
  cap.position.set(0, h / 2 - 0.12, 1.45);
  group.add(cap);

  // Front crisp textured label
  const faceTex = createSourceFaceTexture(!!comp.hasPE, comp.label);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.3, h - 0.5),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35 })
  );
  face.position.set(0, -0.05, 2.87);
  group.add(face);

  // Live glowing amber power LED on top-right
  const ledMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    emissive: '#F59E0B',
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), ledMat);
  led.position.set(w / 2 - 0.55, h / 2 - 0.65, 2.88);
  group.add(led);

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(state, _dt, time) {
      const over = state.measuredVoltage > 253 || state.measuredVoltage < 195;
      ledMat.color.set(over ? '#EF4444' : '#22C55E');
      ledMat.emissive.set(over ? '#EF4444' : '#22C55E');
      ledMat.emissiveIntensity = over ? 1.0 + Math.sin(time * 12) * 0.9 : 1.3;
    },
    dispose() {
      faceTex.dispose();
    },
  };
}

/** Build Insulated Brass Busbar (Шина N — blue / Шина PE — yellow-green) */
function buildBusbar(comp: ComponentConfig): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);
  const count = comp.ports ?? 4;
  const isN = comp.kind === 'busbarN';
  const width = count * 1.65 + 1.4;

  // Insulated DIN mounting cradle (Blue for N, Green-Yellow for PE)
  const cradleMat = makeShellMat(isN ? '#1D6FD8' : '#1E9B42', 0.34);
  const cradle = new THREE.Mesh(new RoundedBoxGeometry(width, 2.0, 1.45, 2, 0.14), cradleMat);
  cradle.position.set(0, -0.15, 0.78);
  cradle.castShadow = true;
  cradle.receiveShadow = true;
  group.add(cradle);

  // Yellow accent stripe for PE cradle!
  if (!isN) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.1, 0.45, 1.5),
      makeShellMat('#E5C317', 0.35)
    );
    stripe.position.set(0, -0.55, 0.78);
    group.add(stripe);
  }

  // Solid machined brass busbar strip across all screws
  const brass = makeBrassMat();
  const bar = new THREE.Mesh(new RoundedBoxGeometry(width - 0.7, 0.9, 0.9, 2, 0.08), brass);
  bar.position.set(0, 0.3, 1.65);
  bar.castShadow = true;
  group.add(bar);

  addNameplate(group, comp.label, undefined, -2.0, Math.max(5.8, width), isN ? '#3B82F6' : '#84CC16');

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update() {},
    dispose() {},
  };
}

/** Build Authentic Translucent WAGO 221-413 Lever Connector! */
function buildWago(comp: ComponentConfig): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);

  // Translucent smoked polycarbonate body (see the copper clamp inside!)
  const clearBodyMat = new THREE.MeshPhysicalMaterial({
    color: '#E2EBF2',
    transparent: true,
    opacity: 0.42,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    depthWrite: false,
  });
  const body = new THREE.Mesh(new RoundedBoxGeometry(3.8, 2.3, 1.75, 3, 0.14), clearBodyMat);
  body.position.set(0, 0, 0.95);
  body.castShadow = true;
  group.add(body);

  // Internal tinned-copper conductive bridge bar
  const bus = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.45, 0.52), makeCopperMat());
  bus.position.set(0, 0.2, 0.92);
  group.add(bus);

  // 3 Animated Iconic Vivid-Orange WAGO 221 Levers!
  const leverMat = makeShellMat('#F05A18', 0.24);
  const levers: { pivot: THREE.Group; portId: string; angle: number }[] = [];
  const portXs = [-1.15, 0, 1.15];
  const portIds = ['p1', 'p2', 'p3'];

  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(portXs[i], 0.55, 1.78);

    const blade = new THREE.Mesh(new RoundedBoxGeometry(0.84, 1.55, 0.22, 2, 0.06), leverMat);
    blade.position.set(0, -0.58, 0.12);
    blade.castShadow = true;
    pivot.add(blade);

    // Curved finger tab at end of orange lever
    const tab = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.26, 0.46, 2, 0.06), leverMat);
    tab.position.set(0, -1.28, 0.24);
    pivot.add(tab);

    group.add(pivot);
    levers.push({ pivot, portId: portIds[i], angle: 0 });
  }

  addNameplate(group, comp.label, undefined, 2.1, 4.4, '#F05A18');

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(_state, dt, _time, _xray, connectedTermIds) {
      // Open lever when empty (ready to accept wire), snap SHUT flat when wire is inserted!
      for (const l of levers) {
        const clamped = connectedTermIds.has(l.portId);
        const target = clamped ? 0.0 : -0.78;
        l.angle += (target - l.angle) * Math.min(1, dt * 12);
        l.pivot.rotation.x = l.angle;
      }
    },
    dispose() {},
  };
}

/** Build Wall Switch (1P or 2-Way Pass-Through) with X-ray animated brass seesaw contact! */
function buildSwitch(comp: ComponentConfig, isTwoWay: boolean): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);

  const frameMat = makeShellMat('#F2F3F5', 0.34);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(7.6, 7.6, 1.5, 3, 0.28), frameMat);
  frame.position.set(0, 0, 0.8);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // Recessed inner bezel
  const innerRecess = new THREE.Mesh(
    new RoundedBoxGeometry(5.3, 5.3, 0.55, 2, 0.14),
    makeShellMat('#D5DBE3', 0.45)
  );
  innerRecess.position.set(0, 0, 1.45);
  group.add(innerRecess);

  // Pivoting rocker paddle
  const rockerPivot = new THREE.Group();
  rockerPivot.position.set(0, 0, 1.72);
  const rockerMat = makeShellMat('#F8FAFC', 0.26);
  const rocker = new THREE.Mesh(new RoundedBoxGeometry(4.7, 4.7, 0.65, 3, 0.16), rockerMat);
  rocker.position.set(0, 0, 0.32);
  rocker.castShadow = true;
  rockerPivot.add(rocker);

  // Subtle tactile notch/LED indicator strip on rocker
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    emissive: '#F59E0B',
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.08), ledStripMat);
  strip.position.set(0, 1.55, 0.66);
  rockerPivot.add(strip);

  // Generous clickable hit box for rocker
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 5.6, 2.2),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.userData = { interactiveType: 'toggle', compId: comp.id };
  rockerPivot.add(hit);
  group.add(rockerPivot);

  // X-ray internal seesaw brass contact mechanism!
  const internals = new THREE.Group();
  internals.visible = false;
  group.add(internals);

  const brass = makeBrassMat();
  const copper = makeCopperMat();
  const contactArm = new THREE.Group();
  contactArm.position.set(0, 0, 1.05);

  if (isTwoWay) {
    // Fixed terminals: top COM, bottom-left 1, bottom-right 2
    const comPost = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 14), brass);
    comPost.rotation.x = Math.PI / 2;
    comPost.position.set(0, 2.2, 1.05);
    internals.add(comPost);

    const t1Post = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 14), copper);
    t1Post.rotation.x = Math.PI / 2;
    t1Post.position.set(-1.55, -2.1, 1.05);
    internals.add(t1Post);

    const t2Post = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 14), copper);
    t2Post.rotation.x = Math.PI / 2;
    t2Post.position.set(1.55, -2.1, 1.05);
    internals.add(t2Post);

    // Pivoting bridge pivoting from COM down to either t1 or t2!
    contactArm.position.set(0, 2.2, 1.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.6, 0.25), copper);
    blade.position.set(0, -2.3, 0);
    contactArm.add(blade);
    internals.add(contactArm);
  } else {
    // 1P switch fixed posts left & right
    const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 14), brass);
    pL.rotation.x = Math.PI / 2;
    pL.position.set(-1.45, 1.4, 1.05);
    internals.add(pL);

    const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 14), copper);
    pR.rotation.x = Math.PI / 2;
    pR.position.set(1.45, 1.4, 1.05);
    internals.add(pR);

    // Pivoting copper bridge bar
    contactArm.position.set(-1.45, 1.4, 1.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.34, 0.26), copper);
    blade.position.set(1.5, 0, 0);
    contactArm.add(blade);
    internals.add(contactArm);
  }

  addNameplate(group, comp.label, comp.sublabel, -4.95, 7.6, '#F59E0B');

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [hit];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  let rockerAngle = 0;
  let armAngle = 0;
  let lastSwitchXray = false;

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(state, dt, _time, xrayMode) {
      const active = isTwoWay ? state.position2Way === 0 : state.isOn;
      const targetRocker = active ? -0.17 : 0.17;
      rockerAngle += (targetRocker - rockerAngle) * Math.min(1, dt * 18);
      rockerPivot.rotation.x = rockerAngle;

      if (isTwoWay) {
        const targetArm = state.position2Way === 0 ? -0.34 : 0.34;
        armAngle += (targetArm - armAngle) * Math.min(1, dt * 16);
        contactArm.rotation.z = armAngle;
        ledStripMat.color.set(state.position2Way === 0 ? '#38BDF8' : '#F59E0B');
        ledStripMat.emissive.set(state.position2Way === 0 ? '#38BDF8' : '#F59E0B');
      } else {
        const targetArm = state.isOn ? 0.0 : 0.58;
        armAngle += (targetArm - armAngle) * Math.min(1, dt * 16);
        contactArm.rotation.z = armAngle;
        ledStripMat.emissiveIntensity = state.isOn ? 1.4 : 0.15;
      }

      // X-ray glass switch (recompile shader via needsUpdate on toggle!)
      if (xrayMode !== lastSwitchXray) {
        lastSwitchXray = xrayMode;
        internals.visible = xrayMode;
        frameMat.transparent = xrayMode;
        frameMat.opacity = xrayMode ? 0.2 : 1.0;
        frameMat.depthWrite = !xrayMode;
        frameMat.needsUpdate = true;
        rockerMat.transparent = xrayMode;
        rockerMat.opacity = xrayMode ? 0.15 : 1.0;
        rockerMat.depthWrite = !xrayMode;
        rockerMat.needsUpdate = true;
        innerRecess.visible = !xrayMode;
      }
    },
    dispose() {},
  };
}

/** Build Ceramic E27 Lamp Holder + Clear Glass Bulb + Coiled Tungsten Filament + Dynamic PointLight! */
function buildLamp(comp: ComponentConfig): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);

  // Ceramic mounting collar base
  const ceramicMat = makeShellMat('#F4F2ED', 0.22);
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.35, 1.25, 32), ceramicMat);
  baseDisc.rotation.x = Math.PI / 2;
  baseDisc.position.set(0, 0.3, 0.65);
  baseDisc.castShadow = true;
  baseDisc.receiveShadow = true;
  group.add(baseDisc);

  // Terminal apron block underneath ceramic base
  const apron = new THREE.Mesh(
    new RoundedBoxGeometry(comp.hasPE ? 5.6 : 4.6, 1.8, 1.5, 2, 0.15),
    makeShellMat('#2C333D', 0.45)
  );
  apron.position.set(0, -2.95, 0.85);
  apron.castShadow = true;
  group.add(apron);

  // Threaded Edison E27 Brass collar
  const brass = makeBrassMat();
  const socketCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.48, 1.75, 28), brass);
  socketCollar.rotation.x = Math.PI / 2;
  socketCollar.position.set(0, 0.3, 1.9);
  socketCollar.castShadow = true;
  group.add(socketCollar);

  // Internal glass stem & tungsten support wires
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.38, 2.2, 12),
    new THREE.MeshPhysicalMaterial({ color: '#E2E8F0', transparent: true, opacity: 0.55, roughness: 0.1 })
  );
  stem.rotation.x = Math.PI / 2;
  stem.position.set(0, 0.3, 3.7);
  group.add(stem);

  // Coiled tungsten filament curve!
  const filPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const angle = Math.PI * t;
    const x = -0.85 + t * 1.7;
    const y = 0.3 + Math.sin(angle) * 0.75 + Math.sin(i * 3.1) * 0.08;
    const z = 4.6 + Math.sin(angle) * 1.25;
    filPts.push(new THREE.Vector3(x, y, z));
  }
  const filCurve = new THREE.CatmullRomCurve3(filPts);
  const filamentMat = new THREE.MeshStandardMaterial({
    color: '#52525B',
    metalness: 0.7,
    roughness: 0.3,
    emissive: '#FFBE42',
    emissiveIntensity: 0,
  });
  const filament = new THREE.Mesh(new THREE.TubeGeometry(filCurve, 36, 0.075, 8, false), filamentMat);
  group.add(filament);

  // Clear blown glass globe (A60 bulb silhouette via LatheGeometry!)
  const bulbPts: THREE.Vector2[] = [
    new THREE.Vector2(1.22, 0.0),
    new THREE.Vector2(1.36, 0.9),
    new THREE.Vector2(2.35, 2.3),
    new THREE.Vector2(2.55, 3.35),
    new THREE.Vector2(2.1, 4.45),
    new THREE.Vector2(1.1, 5.15),
    new THREE.Vector2(0.01, 5.32),
  ];
  const glassGeo = new THREE.LatheGeometry(bulbPts, 32);
  glassGeo.rotateX(Math.PI / 2);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#FFFDF7',
    transparent: true,
    opacity: 0.28,
    roughness: 0.06,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: '#FFD07A',
    emissiveIntensity: 0,
    depthWrite: false,
  });
  const glassGlobe = new THREE.Mesh(glassGeo, glassMat);
  glassGlobe.position.set(0, 0.3, 2.35);
  group.add(glassGlobe);

  // Volumetric incandescent glow sprite
  const glowMat = new THREE.SpriteMaterial({
    map: getGlowSpriteTexture(),
    color: '#FFD27D',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.position.set(0, 0.3, 5.2);
  glowSprite.scale.set(13, 13, 1);
  group.add(glowSprite);

  // Real warm 2700K point light casting illumination on the 3D board!
  const pointLight = new THREE.PointLight('#FFC973', 0, 34, 1.6);
  pointLight.position.set(0, 0.3, 6.2);
  group.add(pointLight);

  // Danger aura ring when lamp is OFF yet Phase 230V is sitting on the socket!
  const dangerRingMat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const dangerRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.65, 32), dangerRingMat);
  dangerRing.position.set(0, 0.3, 1.32);
  group.add(dangerRing);

  addNameplate(group, comp.label, comp.sublabel, 4.45, 6.8, '#F59E0B');

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  let smoothGlow = 0;

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(state, dt, time) {
      const target = state.isPowered ? state.brightness : 0;
      // Realistic incandescent tungsten thermal inertia (warm-up/cool-down!)
      smoothGlow += (target - smoothGlow) * Math.min(1, dt * (target > smoothGlow ? 11 : 6));

      filamentMat.emissiveIntensity = smoothGlow * 9.0;
      glassMat.emissiveIntensity = smoothGlow * 0.26;
      glowMat.opacity = smoothGlow * 0.58;
      glowSprite.scale.setScalar(8.5 + smoothGlow * 3.8);
      pointLight.intensity = smoothGlow * 48;

      if (state.dangerousPhaseWhenOff) {
        dangerRingMat.opacity = 0.45 + 0.45 * Math.sin(time * 9);
      } else {
        dangerRingMat.opacity = 0;
      }
    },
    dispose() {},
  };
}

/** Build Authentic Russian Schuko (Type F) Socket + Clickable Appliance Load Pod */
function buildSocket(comp: ComponentConfig): BuiltComponent3D {
  const group = new THREE.Group();
  group.position.set(...comp.position);

  const plateMat = makeShellMat('#F2F3F5', 0.34);
  const plate = new THREE.Mesh(new RoundedBoxGeometry(7.6, 7.6, 1.65, 3, 0.28), plateMat);
  plate.position.set(0, 0, 0.85);
  plate.castShadow = true;
  plate.receiveShadow = true;
  group.add(plate);

  // Recessed Schuko circular well (signature European/Russian socket geometry!)
  const wellMat = makeShellMat('#D6DCE3', 0.44);
  const wellOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.35, 0.55, 32), wellMat);
  wellOuter.rotation.x = Math.PI / 2;
  wellOuter.position.set(0, 0, 1.55);
  group.add(wellOuter);

  const wellInner = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.1, 0.4, 32),
    new THREE.MeshStandardMaterial({ color: '#C5CDD6', roughness: 0.55 })
  );
  wellInner.rotation.x = Math.PI / 2;
  wellInner.position.set(0, 0, 1.65);
  group.add(wellInner);

  // Twin recessed brass pin holes (Left L, Right N)
  const holeMat = new THREE.MeshStandardMaterial({ color: '#11161D', roughness: 0.9 });
  const brass = makeBrassMat();
  for (const xPos of [-0.95, 0.95]) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16), holeMat);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(xPos, 0, 1.82);
    group.add(hole);

    const rim = new THREE.Mesh(new THREE.RingGeometry(0.31, 0.44, 16), brass);
    rim.position.set(xPos, 0, 1.88);
    group.add(rim);
  }

  // Signature Russian Schuko Type F Spring-Steel PE Earthing Clips (top & bottom!)
  const steel = makeSteelMat();
  for (const ySign of [-1, 1]) {
    const clip = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.42, 0.85, 2, 0.06), steel);
    clip.position.set(0, ySign * 2.02, 1.72);
    clip.castShadow = true;
    group.add(clip);
  }

  // Center mounting screw
  const centerScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), steel);
  centerScrew.rotation.x = Math.PI / 2;
  centerScrew.position.set(0, 0, 1.88);
  group.add(centerScrew);

  // Compact Appliance Load Pod mounted neatly below the socket!
  const podGroup = new THREE.Group();
  podGroup.position.set(0, -5.25, 0);
  group.add(podGroup);

  const chassisMat = makeSteelMat();
  const podBody = new THREE.Mesh(new RoundedBoxGeometry(7.6, 2.15, 1.6, 2, 0.16), chassisMat);
  podBody.position.set(0, 0, 0.85);
  podBody.castShadow = true;
  podBody.receiveShadow = true;
  podGroup.add(podBody);

  // Running status LED on the pod
  const runLedMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    emissive: '#22C55E',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const runLed = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), runLedMat);
  runLed.position.set(3.15, 0.45, 1.68);
  podGroup.add(runLed);

  // Dynamic appliance nameplate on the pod
  let lastApplianceKey = '';
  const podLabelMat = new THREE.MeshStandardMaterial({
    map: createNameplateTexture(comp.label, comp.sublabel ?? 'Нагрузка', '#38BDF8'),
    roughness: 0.35,
  });
  const podLabelPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.65), podLabelMat);
  podLabelPlane.position.set(-0.25, 0, 1.67);
  podGroup.add(podLabelPlane);

  // Clickable hit target on the appliance pod to switch load ON/OFF
  const podHit = new THREE.Mesh(
    new THREE.BoxGeometry(7.8, 2.4, 2.2),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  podHit.position.set(0, 0, 1.0);
  podHit.userData = { interactiveType: 'applianceToggle', compId: comp.id };
  podGroup.add(podHit);

  // Dangerous 230V Chassis Electrification Aura (glows pulsing crimson when chassisLive === true!)
  const dangerChassisMat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0,
    wireframe: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dangerShell = new THREE.Mesh(new RoundedBoxGeometry(8.1, 2.65, 2.1, 2, 0.2), dangerChassisMat);
  dangerShell.position.set(0, 0, 0.85);
  podGroup.add(dangerShell);

  const terminals: TerminalVisual[] = [];
  const interactiveMeshes: THREE.Object3D[] = [podHit];
  for (const td of getComponentTerminals(comp)) {
    const tv = createTerminalVisual(comp, td.id, td.localPos, td.exitDir, td.shortLabel, td.expectedRole);
    group.add(tv.screwGroup);
    terminals.push(tv);
    interactiveMeshes.push(tv.hitMesh);
  }

  return {
    id: comp.id,
    config: comp,
    group,
    terminals,
    interactiveMeshes,
    update(state, _dt, time) {
      const preset = APPLIANCE_PRESETS[state.appliance];
      const statusText = state.chassisLive
        ? 'ОПАСНО! 230 В НА КОРПУСЕ!'
        : state.isPowered
          ? `РАБОТАЕТ • ${(state.powerDrawW / 1000).toFixed(1)} кВт (${state.currentAmps.toFixed(1)} А)`
          : state.appliance === 'none'
            ? 'Розетка свободна'
            : state.applianceOn
              ? `${preset.name} • нет питания`
              : `${preset.name} • ВЫКЛ (нажми)`;

      const accent = state.chassisLive
        ? '#EF4444'
        : state.isPowered
          ? '#22C55E'
          : '#64748B';

      const key = `${state.appliance}|${statusText}|${accent}`;
      if (key !== lastApplianceKey) {
        lastApplianceKey = key;
        const old = podLabelMat.map;
        podLabelMat.map = createNameplateTexture(
          state.appliance === 'none' ? comp.label : preset.name,
          statusText,
          accent
        );
        podLabelMat.needsUpdate = true;
        old?.dispose();
      }

      if (state.isPowered) {
        runLedMat.color.set('#22C55E');
        runLedMat.emissive.set('#22C55E');
        runLedMat.emissiveIntensity = 1.6;
      } else if (state.chassisLive) {
        runLedMat.color.set('#EF4444');
        runLedMat.emissive.set('#EF4444');
        runLedMat.emissiveIntensity = 1.5 + Math.sin(time * 14) * 1.0;
      } else {
        runLedMat.color.set('#475569');
        runLedMat.emissiveIntensity = 0;
      }

      if (state.chassisLive) {
        dangerChassisMat.opacity = 0.28 + 0.28 * Math.sin(time * 11);
        chassisMat.emissive.set('#DC2626');
        chassisMat.emissiveIntensity = 0.45 + 0.35 * Math.sin(time * 11);
      } else {
        dangerChassisMat.opacity = 0;
        chassisMat.emissiveIntensity = 0;
      }
    },
    dispose() {
      podLabelMat.map?.dispose();
    },
  };
}

/** Factory creating the right 3D model for any ComponentConfig */
export function buildComponent3D(comp: ComponentConfig): BuiltComponent3D {
  switch (comp.kind) {
    case 'source':
      return buildSourceBlock(comp);
    case 'mcb1p':
      return buildDinBreakerOrRcd(comp, false);
    case 'mcb2p':
    case 'rcd':
    case 'rkn':
      return buildDinBreakerOrRcd(comp, true);
    case 'busbarN':
    case 'busbarPE':
      return buildBusbar(comp);
    case 'wago':
      return buildWago(comp);
    case 'switch1p':
      return buildSwitch(comp, false);
    case 'switch2way':
      return buildSwitch(comp, true);
    case 'lamp':
      return buildLamp(comp);
    case 'socket':
      return buildSocket(comp);
  }
}

/** Build an authentic slotted galvanized TS-35 DIN rail */
export function buildDinRail3D(x: number, y: number, length: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  const steel = makeSteelMat();

  // Top & bottom lips of the hat-profile TS-35 DIN rail
  const lipH = 0.45;
  const topLip = new THREE.Mesh(new THREE.BoxGeometry(length, lipH, 0.14), steel);
  topLip.position.set(0, 1.55, 0.72);
  topLip.castShadow = true;
  g.add(topLip);

  const botLip = new THREE.Mesh(new THREE.BoxGeometry(length, lipH, 0.14), steel);
  botLip.position.set(0, -1.55, 0.72);
  botLip.castShadow = true;
  g.add(botLip);

  // Side walls
  for (const ys of [-1.32, 1.32]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(length, 0.14, 0.75), steel);
    wall.position.set(0, ys, 0.38);
    g.add(wall);
  }

  // Rear web against mounting plate
  const back = new THREE.Mesh(new THREE.BoxGeometry(length, 2.65, 0.14), steel);
  back.position.set(0, 0, 0.08);
  back.receiveShadow = true;
  g.add(back);

  // Mounting oblong slots along DIN rail
  const slotMat = new THREE.MeshStandardMaterial({ color: '#1F252D', roughness: 0.9 });
  const slotCount = Math.max(2, Math.floor(length / 3.2));
  for (let i = 0; i < slotCount; i++) {
    const sx = -length / 2 + 1.8 + (i * (length - 3.6)) / Math.max(1, slotCount - 1);
    const slot = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.45, 0.16, 2, 0.1), slotMat);
    slot.position.set(sx, 0, 0.11);
    g.add(slot);
  }

  return g;
}

/** Build an open IP55 wall junction box (Распредкоробка) */
export function buildJunctionBox3D(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);

  const boxMat = makeShellMat('#39424E', 0.48);
  const rimMat = makeShellMat('#525E6E', 0.42);

  // Back wall
  const back = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.3, 2, 0.15), boxMat);
  back.position.set(0, 0, 0.18);
  back.receiveShadow = true;
  g.add(back);

  // 4 perimeter walls (open front so WAGO connectors are crystal clear!)
  const wallD = 2.15;
  const wallT = 0.42;
  const topW = new THREE.Mesh(new RoundedBoxGeometry(w, wallT, wallD, 2, 0.08), rimMat);
  topW.position.set(0, h / 2 - wallT / 2, wallD / 2);
  topW.castShadow = true;
  g.add(topW);

  const botW = new THREE.Mesh(new RoundedBoxGeometry(w, wallT, wallD, 2, 0.08), rimMat);
  botW.position.set(0, -h / 2 + wallT / 2, wallD / 2);
  botW.castShadow = true;
  g.add(botW);

  const leftW = new THREE.Mesh(new RoundedBoxGeometry(wallT, h, wallD, 2, 0.08), rimMat);
  leftW.position.set(-w / 2 + wallT / 2, 0, wallD / 2);
  leftW.castShadow = true;
  g.add(leftW);

  const rightW = new THREE.Mesh(new RoundedBoxGeometry(wallT, h, wallD, 2, 0.08), rimMat);
  rightW.position.set(w / 2 - wallT / 2, 0, wallD / 2);
  rightW.castShadow = true;
  g.add(rightW);

  addNameplate(g, label, undefined, h / 2 + 1.05, Math.min(w, 12.5), '#94A3B8');
  return g;
}

/** Build Apartment Panel Enclosure Frame (Щиток ЩРн-12) */
export function buildPanelEnclosure3D(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);

  const backMat = makeShellMat('#2C3440', 0.5);
  const frameMat = makeShellMat('#CBD5E1', 0.35);

  const back = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.35, 2, 0.2), backMat);
  back.position.set(0, 0, 0.12);
  back.receiveShadow = true;
  g.add(back);

  const t = 0.65;
  const d = 2.8;
  const topB = new THREE.Mesh(new RoundedBoxGeometry(w + t, t, d, 2, 0.12), frameMat);
  topB.position.set(0, h / 2, d / 2);
  topB.castShadow = true;
  g.add(topB);

  const botB = new THREE.Mesh(new RoundedBoxGeometry(w + t, t, d, 2, 0.12), frameMat);
  botB.position.set(0, -h / 2, d / 2);
  botB.castShadow = true;
  g.add(botB);

  const leftB = new THREE.Mesh(new RoundedBoxGeometry(t, h + t, d, 2, 0.12), frameMat);
  leftB.position.set(-w / 2, 0, d / 2);
  leftB.castShadow = true;
  g.add(leftB);

  const rightB = new THREE.Mesh(new RoundedBoxGeometry(t, h + t, d, 2, 0.12), frameMat);
  rightB.position.set(w / 2, 0, d / 2);
  rightB.castShadow = true;
  g.add(rightB);

  const np = addNameplate(g, label, undefined, -h / 2 - 1.85, 19.5, '#F59E0B');
  np.mesh.position.z = 0.65;
  return g;
}

/** Build the interactive 3D Neon Phase-Tester Screwdriver (Индикаторная отвёртка) */
export function buildPhaseProbe3D(): {
  group: THREE.Group;
  setLit: (isLive: boolean, time: number) => void;
} {
  const group = new THREE.Group();
  group.visible = false;

  // Steel blade tip touching the terminal at (0,0,0)
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 3.6, 12), makeSteelMat());
  blade.position.set(0, 0, 1.8);
  blade.rotation.x = Math.PI / 2;
  group.add(blade);

  // Insulated safety collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.22, 0.7, 14),
    makeShellMat('#DC2626', 0.3)
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0, 3.7);
  group.add(collar);

  // Translucent amber/clear screwdriver handle
  const handleMat = new THREE.MeshPhysicalMaterial({
    color: '#F5E7C6',
    transparent: true,
    opacity: 0.48,
    roughness: 0.14,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 4.6, 16), handleMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0, 6.2);
  group.add(handle);

  // Internal neon bulb capsule!
  const neonMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    emissive: '#FF5500',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const neonBulb = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.9, 8, 12), neonMat);
  neonBulb.rotation.x = Math.PI / 2;
  neonBulb.position.set(0, 0, 6.0);
  group.add(neonBulb);

  const neonGlowMat = new THREE.SpriteMaterial({
    map: getGlowSpriteTexture(),
    color: '#FF5A1F',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const neonSprite = new THREE.Sprite(neonGlowMat);
  neonSprite.position.set(0, 0, 6.0);
  neonSprite.scale.set(3.2, 3.2, 1);
  group.add(neonSprite);

  // Metal touch cap at the rear end (where finger closes capacitive circuit!)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.55, 16), makeBrassMat());
  cap.rotation.x = Math.PI / 2;
  cap.position.set(0, 0, 8.65);
  group.add(cap);

  // Tilt slightly upward-right so handle is cleanly readable in perspective
  group.rotation.set(-0.28, 0.24, 0);

  return {
    group,
    setLit(isLive, time) {
      if (isLive) {
        const flicker = 0.85 + 0.15 * Math.sin(time * 45);
        neonMat.color.set('#FF7A18');
        neonMat.emissiveIntensity = 5.5 * flicker;
        neonGlowMat.opacity = 0.9 * flicker;
      } else {
        neonMat.color.set('#475569');
        neonMat.emissiveIntensity = 0;
        neonGlowMat.opacity = 0;
      }
    },
  };
}
