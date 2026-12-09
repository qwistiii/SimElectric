import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ApartmentSimState } from '../sim/v2Types';
import { getPeStripeTexture } from './proceduralTextures';
import { ROOM_ANCHORS } from './roomEnvironment';

export interface SocketSwitchAssembly3D {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  getTargetWorldPos: (hitId: string) => THREE.Vector3 | null;
  update: (state: ApartmentSimState, dt: number, time: number) => void;
}

/**
 * Builds the macro-detailed, anatomically accurate Russian Ø68mm flush-mounted:
 * 1) Schuko Type F Socket assembly (blue recessed box, flat black ВВГнг-LS 3×2.5 cable with removable sheath
 *    and 12mm strippable copper cores, galvanized steel support plate with mounting ears & claws,
 *    ceramic core with rear/side brass screw clamps that physically turn, spring-steel PE earth clips,
 *    detachable white decorative frame & recessed cover plate!)
 * 2) Wall Light Switch assembly in Ø68mm box (support, rear terminals, frame, pivoting rocker paddle!)
 */
export function buildSocketAndSwitch3D(): SocketSwitchAssembly3D {
  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const targetMap = new Map<string, THREE.Object3D>();

  const blueBoxMat = new THREE.MeshStandardMaterial({ color: '#1E63B8', roughness: 0.45 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#C4CCD5', metalness: 0.88, roughness: 0.28 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D8A94B', metalness: 0.92, roughness: 0.22 });
  const copperMat = new THREE.MeshStandardMaterial({ color: '#D47639', metalness: 0.94, roughness: 0.18 });
  const blackJacketMat = new THREE.MeshStandardMaterial({ color: '#181B20', roughness: 0.42 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: '#E8E4DC', roughness: 0.32 });
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: '#F5F6F8',
    roughness: 0.28,
    clearcoat: 0.2,
    transparent: true,
    opacity: 1,
  });

  // =========================================================================
  // 1) KITCHEN SCHUKO SOCKET IN BLUE Ø68×45mm RECESSED BOX
  // =========================================================================
  const sockRoot = new THREE.Group();
  sockRoot.position.copy(ROOM_ANCHORS.socketPos);
  group.add(sockRoot);

  // Recessed blue Ø68mm mounting box (подрозетник) embedded into concrete wall
  const podOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.044, 28, 1, true),
    blueBoxMat
  );
  podOuter.rotation.x = Math.PI / 2;
  podOuter.position.z = -0.022;
  sockRoot.add(podOuter);

  const podBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.033, 0.033, 0.004, 24),
    new THREE.MeshStandardMaterial({ color: '#144480', roughness: 0.6 })
  );
  podBack.rotation.x = Math.PI / 2;
  podBack.position.z = -0.042;
  sockRoot.add(podBack);

  // Blue front lip ring flush with wall plaster
  const podRim = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.003, 10, 28), blueBoxMat);
  podRim.position.z = -0.001;
  sockRoot.add(podRim);

  // --- Incoming Flat ВВГнг-LS 3×2.5 Cable (Jacket + 3 Colored Cores + Bare Copper Tips!) ---
  const cableGroup = new THREE.Group();
  sockRoot.add(cableGroup);

  // Outer black flat PVC jacket (slides back when cut with heel knife!)
  const jacketMesh = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.006, 0.085, 2, 0.002), blackJacketMat);
  jacketMesh.position.set(0, 0.008, 0.025);
  jacketMesh.castShadow = true;
  cableGroup.add(jacketMesh);

  const jacketHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.045, 0.095),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  jacketHit.position.set(0, 0.008, 0.035);
  jacketHit.userData = { hitId: 'socket:cableJacket' };
  cableGroup.add(jacketHit);
  hitMeshes.push(jacketHit);
  targetMap.set('socket:cableJacket', jacketMesh);

  // 3 Individual GOST insulated cores: Brown L (-X), Yellow-Green PE (center), Blue N (+X)
  const peMat = new THREE.MeshStandardMaterial({ map: getPeStripeTexture(), roughness: 0.35 });
  const coreDefs = [
    { id: 'L', x: -0.015, mat: new THREE.MeshStandardMaterial({ color: '#6E3B1E', roughness: 0.36 }) },
    { id: 'PE', x: 0.0, mat: peMat },
    { id: 'N', x: 0.015, mat: new THREE.MeshStandardMaterial({ color: '#1B66C9', roughness: 0.36 }) },
  ];

  const coresGroup = new THREE.Group();
  cableGroup.add(coresGroup);
  const copperTips: THREE.Mesh[] = [];
  const coreSleeves: THREE.Mesh[] = [];

  for (const cd of coreDefs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cd.x * 0.25, 0.012, -0.028),
      new THREE.Vector3(cd.x * 0.85, 0.006, 0.015),
      new THREE.Vector3(cd.x, -0.004, 0.056),
    ]);
    const ins = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0021, 10, false), cd.mat);
    ins.castShadow = true;
    coresGroup.add(ins);
    coreSleeves.push(ins);

    // 12mm stripped solid copper wire tip (Ø1.78mm for 2.5mm²!)
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.014, 10), copperMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(cd.x, -0.004, 0.064);
    tip.visible = false;
    coresGroup.add(tip);
    copperTips.push(tip);
  }

  const coresHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.045, 0.07),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  coresHit.position.set(0, 0, 0.055);
  coresHit.userData = { hitId: 'socket:cableCores' };
  coresGroup.add(coresHit);
  hitMeshes.push(coresHit);
  targetMap.set('socket:cableCores', coresHit);

  // --- Socket Mechanism (Galvanized Support + Ceramic Body + Rear Brass Clamps + PE Clips) ---
  const mechGroup = new THREE.Group();
  mechGroup.position.set(0, 0, 0.075); // Starts pulled out in front of box during wiring!
  sockRoot.add(mechGroup);

  // 71×71mm stamped galvanized steel mounting flange (суппорт)
  const flange = new THREE.Mesh(new RoundedBoxGeometry(0.071, 0.071, 0.0025, 2, 0.001), steelMat);
  flange.castShadow = true;
  mechGroup.add(flange);

  // Side expanding claws (распорные лапки)
  for (const sx of [-1, 1]) {
    const claw = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.014, 0.022), steelMat);
    claw.position.set(sx * 0.028, 0, -0.013);
    claw.rotation.y = sx * 0.2;
    mechGroup.add(claw);
  }

  // Ceramic/polyamide internal insulating core block
  const coreBlock = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.048, 0.026, 2, 0.004), ceramicMat);
  coreBlock.position.z = -0.012;
  coreBlock.castShadow = true;
  mechGroup.add(coreBlock);

  // Twin brass Schuko contact sleeves inside mechanism
  for (const sx of [-0.0095, 0.0095]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.02, 14), brassMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(sx, 0, 0.004);
    mechGroup.add(sleeve);
  }

  // Central spring-steel Schuko PE earthing bracket + top/bottom spring clips!
  const peBar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.044, 0.004), steelMat);
  peBar.position.set(0, 0, 0.004);
  mechGroup.add(peBar);
  for (const sy of [-0.019, 0.019]) {
    const clip = new THREE.Mesh(new RoundedBoxGeometry(0.0065, 0.005, 0.015, 2, 0.001), steelMat);
    clip.position.set(0, sy, 0.012);
    mechGroup.add(clip);
  }

  // 3 REAL BRASS CLAMP SCREWS (turn & sink in as dielectric screwdriver tightens them!)
  const clampScrews: THREE.Group[] = [];
  for (const sx of [-0.015, 0, 0.015]) {
    const clampCage = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.012), brassMat);
    clampCage.position.set(sx, 0.023, -0.008);
    mechGroup.add(clampCage);

    const screwGrp = new THREE.Group();
    screwGrp.position.set(sx, 0.023, 0.006);
    const sHead = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.004, 14), brassMat);
    sHead.rotation.x = Math.PI / 2;
    screwGrp.add(sHead);
    const slot = new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.001, 0.002),
      new THREE.MeshStandardMaterial({ color: '#4A3614' })
    );
    slot.position.z = 0.0018;
    screwGrp.add(slot);
    mechGroup.add(screwGrp);
    clampScrews.push(screwGrp);
  }

  // 2 Mounting flange screws (fastening support into Ø68 blue box!)
  const mountScrews: THREE.Group[] = [];
  for (const sx of [-0.03, 0.03]) {
    const ms = new THREE.Group();
    ms.position.set(sx, 0, 0.008);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0035, 12), steelMat);
    sh.rotation.x = Math.PI / 2;
    ms.add(sh);
    mechGroup.add(ms);
    mountScrews.push(ms);
  }

  // Clickable targets for Socket steps
  const mechHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, 0.045),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mechHit.userData = { hitId: 'socket:mechanism' };
  mechGroup.add(mechHit);
  hitMeshes.push(mechHit);
  targetMap.set('socket:mechanism', mechGroup);

  const clampHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.028, 0.032),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  clampHit.position.set(0, 0.023, 0.006);
  clampHit.userData = { hitId: 'socket:clampScrews' };
  mechGroup.add(clampHit);
  hitMeshes.push(clampHit);
  targetMap.set('socket:clampScrews', clampHit);

  const mountHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.082, 0.035, 0.03),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mountHit.position.set(0, 0, 0.008);
  mountHit.userData = { hitId: 'socket:mountScrews' };
  mechGroup.add(mountHit);
  hitMeshes.push(mountHit);
  targetMap.set('socket:mountScrews', mountHit);

  // --- White Decorative Frame & Recessed Schuko Cover Plate ---
  const frameGroup = new THREE.Group();
  sockRoot.add(frameGroup);

  const outerFrame = new THREE.Mesh(new RoundedBoxGeometry(0.084, 0.084, 0.011, 3, 0.003), frameMat);
  outerFrame.position.z = 0.006;
  outerFrame.castShadow = true;
  frameGroup.add(outerFrame);

  const wellRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.023, 0.014, 28),
    new THREE.MeshStandardMaterial({ color: '#E2E6EC', roughness: 0.4 })
  );
  wellRim.rotation.x = Math.PI / 2;
  wellRim.position.z = 0.008;
  frameGroup.add(wellRim);

  for (const sx of [-0.0095, 0.0095]) {
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0028, 0.0028, 0.016, 12),
      new THREE.MeshStandardMaterial({ color: '#11151B' })
    );
    hole.rotation.x = Math.PI / 2;
    hole.position.set(sx, 0, 0.0085);
    frameGroup.add(hole);
  }
  // Exposed PE spring clips poking cleanly into well
  for (const sy of [-0.019, 0.019]) {
    const visClip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0038, 0.012), steelMat);
    visClip.position.set(0, sy, 0.012);
    frameGroup.add(visClip);
  }

  const frameSlotHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, 0.03),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  frameSlotHit.position.z = 0.015;
  frameSlotHit.userData = { hitId: 'socket:frameSlot' };
  sockRoot.add(frameSlotHit);
  hitMeshes.push(frameSlotHit);
  targetMap.set('socket:frameSlot', frameSlotHit);

  const holesHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.03, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  holesHit.rotation.x = Math.PI / 2;
  holesHit.position.z = 0.018;
  holesHit.userData = { hitId: 'socket:holes' };
  sockRoot.add(holesHit);
  hitMeshes.push(holesHit);
  targetMap.set('socket:holes', holesHit);

  // =========================================================================
  // 2) WALL LIGHT SWITCH IN BLUE Ø68mm RECESSED BOX
  // =========================================================================
  const swRoot = new THREE.Group();
  swRoot.position.copy(ROOM_ANCHORS.switchPos);
  group.add(swRoot);

  const swBox = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.042, 24, 1, true), blueBoxMat);
  swBox.rotation.x = Math.PI / 2;
  swBox.position.z = -0.021;
  swRoot.add(swBox);

  const swMechGroup = new THREE.Group();
  swRoot.add(swMechGroup);

  const swFlange = new THREE.Mesh(new RoundedBoxGeometry(0.071, 0.071, 0.0025, 2, 0.001), steelMat);
  swMechGroup.add(swFlange);

  const swCore = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.044, 0.024, 2, 0.004), ceramicMat);
  swCore.position.z = -0.01;
  swMechGroup.add(swCore);

  // Internal brass rocker contact bridge (visible when frame off or X-ray!)
  const swContactBlade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.005, 0.004), copperMat);
  swContactBlade.position.set(0, 0, 0.005);
  swMechGroup.add(swContactBlade);

  const swMechHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, 0.04),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  swMechHit.userData = { hitId: 'switch:mechanism' };
  swMechGroup.add(swMechHit);
  hitMeshes.push(swMechHit);
  targetMap.set('switch:mechanism', swMechGroup);

  // Switch decorative white frame + pivoting rocker paddle
  const swCoverGroup = new THREE.Group();
  swRoot.add(swCoverGroup);

  const swFrameMat = frameMat.clone();
  const swFrame = new THREE.Mesh(new RoundedBoxGeometry(0.084, 0.084, 0.011, 3, 0.003), swFrameMat);
  swFrame.position.z = 0.006;
  swFrame.castShadow = true;
  swCoverGroup.add(swFrame);

  const rockerPivot = new THREE.Group();
  rockerPivot.position.z = 0.012;
  const rockerMat = swFrameMat.clone();
  const rocker = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.056, 0.009, 3, 0.002), rockerMat);
  rocker.position.z = 0.004;
  rocker.castShadow = true;
  rockerPivot.add(rocker);

  // Subtle glowing amber night-locator strip on switch
  const swLedMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    emissive: '#F59E0B',
    emissiveIntensity: 0.6,
  });
  const swLed = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0025, 0.002), swLedMat);
  swLed.position.set(0, 0.018, 0.009);
  rockerPivot.add(swLed);
  swCoverGroup.add(rockerPivot);

  const swRockerSlotHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, 0.03),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  swRockerSlotHit.position.z = 0.015;
  swRockerSlotHit.userData = { hitId: 'switch:rockerSlot' };
  swRoot.add(swRockerSlotHit);
  hitMeshes.push(swRockerSlotHit);
  targetMap.set('switch:rockerSlot', swRockerSlotHit);

  const swRockerHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.085, 0.035),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  swRockerHit.position.z = 0.02;
  swRockerHit.userData = { hitId: 'switch:rocker' };
  swRoot.add(swRockerHit);
  hitMeshes.push(swRockerHit);
  targetMap.set('switch:rocker', rockerPivot);

  let smoothMechZ = 0;
  let smoothRockerAng = 0;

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
    update(state, dt) {
      const s = state.socket;
      const j = state.junction;

      // 1) Socket cable stripping progression (hide loose front cores once seated inside recessed box!)
      jacketMesh.visible = !s.mechanismMounted;
      jacketMesh.position.z = s.jacketStripped ? -0.028 : 0.025;
      jacketMesh.scale.z = s.jacketStripped ? 0.45 : 1.0;
      coresGroup.visible = s.jacketStripped && !s.mechanismMounted;
      for (const tip of copperTips) {
        tip.visible = s.coresStripped && !s.wiresInserted;
      }

      // 2) Socket mechanism visibility & smooth seating into blue Ø68 box
      const showMech = s.coresStripped || s.wiresInserted || s.mechanismMounted || s.frameInstalled;
      mechGroup.visible = showMech;

      const explodeZ = state.wallLayer === 'xray' ? state.explodedAmount * 0.045 : 0;
      const targetMechZ = s.mechanismMounted ? 0.002 + explodeZ * 0.5 : s.wiresInserted ? 0.042 : 0.068;
      smoothMechZ += (targetMechZ - smoothMechZ) * Math.min(1, dt * 9);
      mechGroup.position.z = smoothMechZ;

      // Clamp screws sink & rotate when tightened
      for (const sc of clampScrews) {
        sc.position.z = s.clampScrewsTight ? 0.0025 : 0.0095;
        sc.rotation.z = s.clampScrewsTight ? Math.PI * 2.5 : 0;
      }
      for (const ms of mountScrews) {
        ms.visible = s.wiresInserted || s.mechanismMounted;
        ms.position.z = s.mechanismMounted ? 0.0025 : 0.013;
      }

      // 3) Socket decorative frame & X-ray cutaway
      frameGroup.visible = s.frameInstalled;
      frameGroup.position.z = state.wallLayer === 'xray' ? state.explodedAmount * 0.065 : 0;
      const frameOp = state.wallLayer === 'xray' ? 0.28 : 1.0;
      frameMat.opacity += (frameOp - frameMat.opacity) * Math.min(1, dt * 8);
      frameMat.depthWrite = frameMat.opacity > 0.85;

      // 4) Switch assembly progression & live rocker tilt
      swMechGroup.position.z = j.switchWired ? 0.002 : 0.032;
      swCoverGroup.visible = j.switchAssembled;
      swCoverGroup.position.z = state.wallLayer === 'xray' ? state.explodedAmount * 0.045 : 0;
      swFrameMat.opacity = frameMat.opacity;
      swFrameMat.depthWrite = frameMat.depthWrite;
      rockerMat.opacity = frameMat.opacity;
      rockerMat.depthWrite = frameMat.depthWrite;

      const targetAng = j.switchOn ? -0.16 : 0.16;
      smoothRockerAng += (targetAng - smoothRockerAng) * Math.min(1, dt * 16);
      rockerPivot.rotation.x = smoothRockerAng;
      swContactBlade.rotation.z = j.switchOn ? 0 : 0.42;
      swLedMat.emissiveIntensity = state.lampLit ? 0.15 : 1.4;
    },
  };
}
