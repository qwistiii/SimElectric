import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ApartmentSimState } from '../sim/v2Types';
import {
  getConcreteTextures,
  getCorrugatedBumpTexture,
  getCountertopTextures,
  getPlasterTextures,
  getWoodFloorTextures,
} from './roomTextures';
import { createCurrentFlowShaderMaterial } from './shaders';

/** Exact millimeter-aligned anchor coordinates of every fixture in the 3D Russian apartment */
export const ROOM_ANCHORS = {
  wallFrontZ: -0.79,
  panelPos: new THREE.Vector3(-0.95, 1.56, -0.79),
  junctionPos: new THREE.Vector3(0.08, 2.08, -0.79),
  switchPos: new THREE.Vector3(-0.18, 1.05, -0.79),
  socketPos: new THREE.Vector3(0.36, 1.08, -0.79),
  washerSocketPos: new THREE.Vector3(1.26, 1.08, -0.79),
  ceilingLampPos: new THREE.Vector3(0.15, 2.43, 0.14),
  kettleBasePos: new THREE.Vector3(0.68, 0.885, -0.46),
  washerCenterPos: new THREE.Vector3(1.36, 0.425, -0.49),
};

export interface RoomEnvironment3D {
  group: THREE.Group;
  update: (state: ApartmentSimState, dt: number, time: number) => void;
}

/**
 * Builds an authentic corner of a Russian apartment:
 * - Structural concrete wall with recessed cable chases (штробы) & corrugated PVC conduits (гофра)
 * - Outer plaster layer that smoothly dissolves when switching "Слой стены" -> Штробы / Разрез
 * - Flat ВВГнг-LS cable runs routed strictly at 90° per ПУЭ + live animated current-flow pulses
 * - PVC cable-channel (кабель-канал) trunking run beside the panel
 * - Oak laminate flooring, baseboard, kitchen cabinet with stone countertop
 * - Ceiling LED fixture with SMD LED array visible in cutaway + warm real room PointLight
 */
export function buildRoomEnvironment3D(): RoomEnvironment3D {
  const group = new THREE.Group();

  const plasterTex = getPlasterTextures();
  const concreteTex = getConcreteTextures();
  const woodTex = getWoodFloorTextures();
  const counterTex = getCountertopTextures();
  const corruBump = getCorrugatedBumpTexture();

  // 1) Structural Concrete Back Wall (behind the plaster layer!)
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    bumpMap: concreteTex.bump,
    bumpScale: 0.008,
    roughness: 0.88,
    metalness: 0.04,
  });
  const backConcrete = new THREE.Mesh(new THREE.BoxGeometry(3.65, 2.52, 0.09), concreteMat);
  backConcrete.position.set(0.06, 1.26, -0.855);
  backConcrete.receiveShadow = true;
  group.add(backConcrete);

  // Left corner side wall (concrete + plaster)
  const plasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex.map,
    bumpMap: plasterTex.bump,
    bumpScale: 0.004,
    roughness: 0.78,
    metalness: 0.02,
    transparent: true,
    opacity: 1.0,
  });
  const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.52, 2.6), new THREE.MeshStandardMaterial({
    map: plasterTex.map,
    bumpMap: plasterTex.bump,
    bumpScale: 0.004,
    roughness: 0.78,
  }));
  sideWall.position.set(-1.76, 1.26, 0.44);
  sideWall.receiveShadow = true;
  group.add(sideWall);

  // Outer plaster skin on the back wall (fades smoothly to reveal chases & conduits!)
  const frontPlaster = new THREE.Mesh(new THREE.BoxGeometry(3.56, 2.48, 0.014), plasterMat);
  frontPlaster.position.set(0.05, 1.24, -0.798);
  frontPlaster.receiveShadow = true;
  group.add(frontPlaster);

  // Ceiling slab
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#EAE7E1',
    roughness: 0.82,
    transparent: true,
    opacity: 1.0,
  });
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.08, 2.65), ceilingMat);
  ceiling.position.set(0.06, 2.49, 0.44);
  ceiling.receiveShadow = true;
  group.add(ceiling);

  // 2) Warm Oak Laminate Floor + Baseboard (Плинтус)
  const floorMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bump,
    bumpScale: 0.004,
    roughness: 0.48,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.06, 2.7), floorMat);
  floor.position.set(0.06, -0.03, 0.45);
  floor.receiveShadow = true;
  group.add(floor);

  const plinthMat = new THREE.MeshStandardMaterial({ color: '#D9D5CE', roughness: 0.45 });
  const backPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.075, 0.022), plinthMat);
  backPlinth.position.set(0.05, 0.038, -0.78);
  backPlinth.castShadow = true;
  group.add(backPlinth);

  const sidePlinth = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 2.55), plinthMat);
  sidePlinth.position.set(-1.7, 0.038, 0.48);
  group.add(sidePlinth);

  // 3) Kitchen Base Cabinet + Matte Quartz Countertop (Тубма со столешницей)
  const cabinetBodyMat = new THREE.MeshStandardMaterial({ color: '#2B313B', roughness: 0.52, metalness: 0.08 });
  const cabinetDoorMat = new THREE.MeshStandardMaterial({ color: '#39414F', roughness: 0.36, metalness: 0.12 });
  const handleMat = new THREE.MeshStandardMaterial({ color: '#C8CFD8', metalness: 0.88, roughness: 0.24 });

  const cab = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.84, 0.56, 2, 0.008), cabinetBodyMat);
  cab.position.set(0.525, 0.42, -0.50);
  cab.castShadow = true;
  cab.receiveShadow = true;
  group.add(cab);

  // Two sleek drawer/door fronts with brushed aluminum handles
  for (const dx of [-0.23, 0.23]) {
    const door = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.72, 0.022, 2, 0.005), cabinetDoorMat);
    door.position.set(0.525 + dx, 0.45, -0.215);
    door.castShadow = true;
    group.add(door);

    const handle = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.016, 0.024, 2, 0.004), handleMat);
    handle.position.set(0.525 + dx, 0.74, -0.196);
    group.add(handle);
  }

  // Stone countertop slab
  const counterMat = new THREE.MeshStandardMaterial({
    map: counterTex.map,
    bumpMap: counterTex.bump,
    bumpScale: 0.003,
    roughness: 0.32,
    metalness: 0.1,
  });
  const countertop = new THREE.Mesh(new RoundedBoxGeometry(1.01, 0.042, 0.61, 3, 0.006), counterMat);
  countertop.position.set(0.525, 0.864, -0.485);
  countertop.castShadow = true;
  countertop.receiveShadow = true;
  group.add(countertop);

  // Kitchen backsplash subtle ceramic trim behind socket
  const splashMat = new THREE.MeshStandardMaterial({
    color: '#DCE1E6',
    roughness: 0.25,
    metalness: 0.04,
    transparent: true,
    opacity: 1,
  });
  const backsplash = new THREE.Mesh(new THREE.BoxGeometry(1.01, 0.54, 0.008), splashMat);
  backsplash.position.set(0.525, 1.155, -0.788);
  backsplash.receiveShadow = true;
  group.add(backsplash);

  // =========================================================================
  // 4) REAL WALL CHASES (ШТРОБЫ), CORRUGATED CONDUITS (ГОФРА), CABLE CHANNEL
  //    AND FLAT ВВГнг-LS CABLES ROUTED STRICTLY AT 90° PER ПУЭ!
  // =========================================================================
  const chasesGroup = new THREE.Group();
  group.add(chasesGroup);

  const chaseGrooveMat = new THREE.MeshStandardMaterial({
    color: '#464C54',
    roughness: 0.96,
    bumpMap: concreteTex.bump,
    bumpScale: 0.012,
  });
  const conduitMat = new THREE.MeshStandardMaterial({
    color: '#6C7480',
    roughness: 0.55,
    bumpMap: corruBump,
    bumpScale: 0.012,
  });
  const cableJacketMat = new THREE.MeshStandardMaterial({
    color: '#191C22',
    roughness: 0.42,
    metalness: 0.06,
  });

  interface AnimatedBranch {
    flowMat: THREE.ShaderMaterial;
    flowMesh: THREE.Mesh;
    kind: 'main' | 'light' | 'switchDrop' | 'lampFeed' | 'socket' | 'washer';
  }
  const animatedBranches: AnimatedBranch[] = [];

  const addWallRoute = (
    points: [number, number, number][],
    conduitRadius: number,
    branchKind: AnimatedBranch['kind'],
    useCableChannel = false
  ) => {
    const vecs = points.map((p) => new THREE.Vector3(...p));

    // Recessed concrete chase groove along each straight segment
    for (let i = 0; i < vecs.length - 1; i++) {
      const a = vecs[i];
      const b = vecs[i + 1];
      const len = a.distanceTo(b);
      if (len < 0.005) continue;
      const mid = a.clone().add(b).multiplyScalar(0.5);

      if (Math.abs(a.z - b.z) < 0.05) {
        const groove = new THREE.Mesh(
          new THREE.BoxGeometry(
            Math.abs(a.x - b.x) > Math.abs(a.y - b.y) ? len + 0.03 : 0.036,
            Math.abs(a.y - b.y) > Math.abs(a.x - b.x) ? len + 0.03 : 0.036,
            0.012
          ),
          chaseGrooveMat
        );
        groove.position.set(mid.x, mid.y, -0.808);
        chasesGroup.add(groove);
      }

      // Optional surface-mounted white PVC cable channel (кабель-канал) on exposed drop
      if (useCableChannel) {
        const ch = new THREE.Mesh(
          new RoundedBoxGeometry(
            Math.abs(a.x - b.x) > Math.abs(a.y - b.y) ? len : 0.038,
            Math.abs(a.y - b.y) > Math.abs(a.x - b.x) ? len : 0.038,
            0.022,
            2,
            0.003
          ),
          new THREE.MeshStandardMaterial({ color: '#EAECEF', roughness: 0.34 })
        );
        ch.position.set(mid.x, mid.y, -0.782);
        ch.castShadow = true;
        group.add(ch);
      }
    }

    // Build crisp 90-degree bent spline with tight electrician radius corners
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.08);
    const totalLen = curve.getLength();
    const segs = Math.max(24, Math.round(totalLen * 40));

    // Ribbed PVC corrugated conduit (гофра)
    const conduitGeo = new THREE.TubeGeometry(curve, segs, conduitRadius, 10, false);
    const conduitMesh = new THREE.Mesh(conduitGeo, conduitMat);
    chasesGroup.add(conduitMesh);

    // Inner black ВВГнг-LS cable (visible cleanly through/along conduit)
    const cableGeo = new THREE.TubeGeometry(curve, segs, conduitRadius * 0.56, 8, false);
    const cableMesh = new THREE.Mesh(cableGeo, cableJacketMat);
    chasesGroup.add(cableMesh);

    // Custom GLSL glowing current-flow pulse along the wall route (visible in Chases & X-ray!)
    const flowGeo = new THREE.TubeGeometry(curve, segs, conduitRadius * 1.18, 8, false);
    const flowMat = createCurrentFlowShaderMaterial();
    flowMat.uniforms.uRepeat.value = Math.max(4, totalLen * 5.5);
    const flowMesh = new THREE.Mesh(flowGeo, flowMat);
    flowMesh.renderOrder = 3;
    chasesGroup.add(flowMesh);

    animatedBranches.push({ flowMat, flowMesh, kind: branchKind });
  };

  const zChase = -0.816;
  // A) Riser input cable (Ввод 3×10 мм² из подъезда сверху в щиток)
  addWallRoute(
    [
      [-1.02, 2.46, zChase],
      [-1.02, 1.80, zChase],
    ],
    0.015,
    'main',
    true // Neat white cable-channel riser entry into the top of the panel!
  );

  // B) Lighting feed: Panel C10 -> Junction box Ø85mm
  addWallRoute(
    [
      [-0.86, 1.80, zChase],
      [-0.86, 2.08, zChase],
      [0.04, 2.08, zChase],
    ],
    0.010,
    'light'
  );

  // C) Switch drop: Junction box -> Wall switch Ø68mm (strictly 90°!)
  addWallRoute(
    [
      [0.04, 2.04, zChase],
      [-0.18, 2.04, zChase],
      [-0.18, 1.09, zChase],
    ],
    0.009,
    'switchDrop'
  );

  // D) Lamp ceiling feed: Junction box -> up to ceiling -> LED fixture
  addWallRoute(
    [
      [0.12, 2.12, zChase],
      [0.15, 2.43, zChase],
      [0.15, 2.43, 0.14],
    ],
    0.009,
    'lampFeed'
  );

  // E) Kitchen Socket line (ВВГнг-LS 3×2.5): Panel C16 -> up -> right -> straight down into blue Ø68 box
  addWallRoute(
    [
      [-0.81, 1.80, zChase],
      [-0.81, 2.21, zChase],
      [0.36, 2.21, zChase],
      [0.36, 1.12, zChase],
    ],
    0.0115,
    'socket'
  );

  // F) Washing machine dedicated line (ВВГнг-LS 3×2.5): Panel C16 Стиралка -> up -> right -> down
  addWallRoute(
    [
      [-0.76, 1.80, zChase],
      [-0.76, 2.31, zChase],
      [1.26, 2.31, zChase],
      [1.26, 1.12, zChase],
    ],
    0.0115,
    'washer'
  );

  // =========================================================================
  // 5) REALISTIC CEILING LED LUMINAIRE (Светодиодный светильник с SMD-платой)
  // =========================================================================
  const lampGroup = new THREE.Group();
  lampGroup.position.copy(ROOM_ANCHORS.ceilingLampPos);
  group.add(lampGroup);

  // Aluminum heatsink base plate
  const heatsinkMat = new THREE.MeshStandardMaterial({
    color: '#B8C2CC',
    metalness: 0.85,
    roughness: 0.3,
  });
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.195, 0.022, 32), heatsinkMat);
  basePlate.position.y = 0.006;
  lampGroup.add(basePlate);

  // Outer sleek satin ring bezel
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(0.19, 0.014, 12, 36),
    new THREE.MeshStandardMaterial({ color: '#2B313B', roughness: 0.35, metalness: 0.4 })
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.y = -0.014;
  lampGroup.add(bezel);

  // Internal white PCB with ring of 18 individual glowing SMD 2835 LED chips!
  const pcb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.006, 28),
    new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.35 })
  );
  pcb.position.y = -0.008;
  lampGroup.add(pcb);

  const smdMat = new THREE.MeshStandardMaterial({
    color: '#F5C842',
    emissive: '#FFE4A3',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const rad = i % 2 === 0 ? 0.125 : 0.072;
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.014), smdMat);
    led.position.set(Math.cos(ang) * rad, -0.013, Math.sin(ang) * rad);
    lampGroup.add(led);
  }

  // Frosted acrylic diffuser dome (becomes translucent in X-ray so SMD LEDs show!)
  const diffuserMat = new THREE.MeshPhysicalMaterial({
    color: '#FFFDF8',
    roughness: 0.28,
    metalness: 0.02,
    emissive: '#FFE5B4',
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0.94,
  });
  const diffuserGeo = new THREE.SphereGeometry(0.185, 32, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  diffuserGeo.scale(1, 0.32, 1);
  const diffuser = new THREE.Mesh(diffuserGeo, diffuserMat);
  diffuser.position.y = -0.01;
  lampGroup.add(diffuser);

  // Real warm 3200K ceiling PointLight lighting the entire 3D apartment room!
  const roomLampLight = new THREE.PointLight('#FFE2B3', 0, 7.5, 1.45);
  roomLampLight.position.set(0, -0.08, 0);
  roomLampLight.castShadow = true;
  roomLampLight.shadow.mapSize.set(1024, 1024);
  roomLampLight.shadow.bias = -0.0005;
  lampGroup.add(roomLampLight);

  let smoothLight = 0;

  return {
    group,
    update(state, dt, time) {
      // 1) Smoothly transition wall plaster opacity based on "Слой стены" slider!
      const targetPlasterOp =
        state.wallLayer === 'finished' ? 1.0 : state.wallLayer === 'chases' ? 0.22 : 0.08;
      plasterMat.opacity += (targetPlasterOp - plasterMat.opacity) * Math.min(1, dt * 8);
      plasterMat.depthWrite = plasterMat.opacity > 0.85;

      splashMat.opacity = Math.max(0.12, plasterMat.opacity);
      splashMat.depthWrite = splashMat.opacity > 0.85;

      const targetCeilOp = state.wallLayer === 'finished' ? 1.0 : 0.35;
      ceilingMat.opacity += (targetCeilOp - ceilingMat.opacity) * Math.min(1, dt * 8);

      // Diffuser becomes clear in X-ray mode to show SMD LED chips
      const targetDiffOp = state.wallLayer === 'xray' ? 0.25 : 0.94;
      diffuserMat.opacity += (targetDiffOp - diffuserMat.opacity) * Math.min(1, dt * 8);

      // 2) Ceiling LED warm glow & real lighting
      const targetLit = state.lampLit ? 1.0 : 0.0;
      smoothLight += (targetLit - smoothLight) * Math.min(1, dt * 12);
      smdMat.emissiveIntensity = smoothLight * 6.5;
      diffuserMat.emissiveIntensity = smoothLight * 1.45;
      roomLampLight.intensity = smoothLight * 3.8;

      // 3) Live GLSL animated current flow inside wall conduits!
      const showWallFlow = state.wallLayer !== 'finished';
      for (const b of animatedBranches) {
        let amps = 0;
        let energized = false;
        switch (b.kind) {
          case 'main':
            amps = state.totalCurrentA;
            energized = state.panel.mainC40On;
            break;
          case 'light':
            amps = state.currentLightA;
            energized = state.panel.c10LightOn && state.panel.mainC40On && !state.panel.rcdTripped && !state.panel.rknTripped;
            break;
          case 'switchDrop':
            amps = state.currentLightA;
            energized = state.panel.c10LightOn && state.panel.mainC40On && state.junction.wagoInserted;
            break;
          case 'lampFeed':
            amps = state.currentLightA;
            energized = state.lampLit;
            break;
          case 'socket':
            amps = state.currentSocketA;
            energized = state.socketHasPower;
            break;
          case 'washer':
            amps = state.currentWasherA;
            energized = state.washerHasPower;
            break;
        }

        if (!showWallFlow || (!energized && amps < 0.02)) {
          b.flowMesh.visible = false;
          continue;
        }
        b.flowMesh.visible = true;
        b.flowMat.uniforms.uTime.value = time;
        if (amps > 0.02) {
          b.flowMat.uniforms.uSpeed.value = 0.8 + Math.min(3.5, Math.pow(amps, 0.55) * 0.7);
          b.flowMat.uniforms.uIntensity.value = Math.min(1.0, 0.55 + amps * 0.035);
          b.flowMat.uniforms.uColor.value.set(amps > 16 ? '#FF5A1F' : '#FFBE3D');
        } else {
          b.flowMat.uniforms.uSpeed.value = 0.0;
          b.flowMat.uniforms.uIntensity.value = 0.22;
          b.flowMat.uniforms.uColor.value.set('#38BDF8');
        }
      }
    },
  };
}
