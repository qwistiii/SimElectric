import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ApartmentSimState } from '../sim/v2Types';
import { getGlowSpriteTexture } from './proceduralTextures';
import { ROOM_ANCHORS } from './roomEnvironment';

export interface Appliances3D {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  getTargetWorldPos: (hitId: string) => THREE.Vector3 | null;
  update: (state: ApartmentSimState, dt: number, time: number) => void;
}

/** Build a detailed molded Schuko (Type F) angled plug with twin brass pins & side PE earth clips */
function createSchukoPlugMesh(hitId: string): {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
} {
  const g = new THREE.Group();
  const rubberMat = new THREE.MeshStandardMaterial({ color: '#1F242C', roughness: 0.55, metalness: 0.05 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D8A94B', metalness: 0.92, roughness: 0.22 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#CFD6DF', metalness: 0.9, roughness: 0.25 });

  // Round Schuko plug face entering the socket well (along -Z)
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.02, 22), rubberMat);
  face.rotation.x = Math.PI / 2;
  face.position.z = -0.008;
  face.castShadow = true;
  g.add(face);

  // Molded angled grip handle
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.044, 0.028, 2, 0.006), rubberMat);
  grip.position.set(0, -0.005, 0.012);
  grip.castShadow = true;
  g.add(grip);

  // Strain-relief flexible rubber boot at bottom
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.005, 0.024, 12), rubberMat);
  boot.position.set(0, -0.036, 0.012);
  g.add(boot);

  // Twin solid brass 4.8mm pins pointing toward wall (-Z)
  for (const px of [-0.0095, 0.0095]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.022, 12), brassMat);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(px, 0, -0.026);
    g.add(pin);
  }

  // Signature Schuko Type F side PE earth contact strips (top & bottom of cylinder!)
  for (const py of [-0.018, 0.018]) {
    const peStrip = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.0025, 0.018), steelMat);
    peStrip.position.set(0, py, -0.01);
    g.add(peStrip);
  }

  // Generous touch hit box
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData = { hitId };
  g.add(hitMesh);

  return { group: g, hitMesh };
}

export function buildAppliances3D(): Appliances3D {
  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const targetMap = new Map<string, THREE.Object3D>();

  const steelMat = new THREE.MeshStandardMaterial({ color: '#CFD6DF', metalness: 0.88, roughness: 0.24 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: '#1F252E', roughness: 0.42, metalness: 0.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#F4FAFF',
    transparent: true,
    opacity: 0.34,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // =========================================================================
  // 1) REALISTIC 3D GLASS ELECTRIC KETTLE (Вода, пузырьки, кнопка, пар, шнур+вилка!)
  // =========================================================================
  const kettleGroup = new THREE.Group();
  kettleGroup.position.copy(ROOM_ANCHORS.kettleBasePos);
  group.add(kettleGroup);

  // 360° circular power base dock
  const dock = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.102, 0.024, 32), darkTrimMat);
  dock.position.y = 0.012;
  dock.castShadow = true;
  dock.receiveShadow = true;
  kettleGroup.add(dock);

  // Brushed stainless heating base collar
  const metalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.045, 32), steelMat);
  metalBase.position.y = 0.046;
  metalBase.castShadow = true;
  kettleGroup.add(metalBase);

  // Glowing LED heater ring at water bottom (lights up vivid blue/amber when heating!)
  const ledRingMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    emissive: '#0EA5E9',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const ledRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.005, 10, 28), ledRingMat);
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = 0.071;
  kettleGroup.add(ledRing);

  // Translucent blue water column inside glass carafe
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#7DD3FC',
    transparent: true,
    opacity: 0.42,
    roughness: 0.08,
    metalness: 0.02,
    emissive: '#0284C7',
    emissiveIntensity: 0,
  });
  const waterMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.082, 0.115, 28), waterMat);
  waterMesh.position.y = 0.128;
  kettleGroup.add(waterMesh);

  // Animated rising boiling bubbles inside the kettle!
  const bubbles: { mesh: THREE.Mesh; baseAngle: number; radius: number; speed: number; y: number }[] = [];
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    transparent: true,
    opacity: 0.72,
    roughness: 0.1,
  });
  const bubbleGeo = new THREE.SphereGeometry(0.0045, 8, 8);
  for (let i = 0; i < 18; i++) {
    const bm = new THREE.Mesh(bubbleGeo, bubbleMat);
    bm.visible = false;
    kettleGroup.add(bm);
    bubbles.push({
      mesh: bm,
      baseAngle: Math.random() * Math.PI * 2,
      radius: 0.015 + Math.random() * 0.055,
      speed: 0.14 + Math.random() * 0.16,
      y: Math.random() * 0.105,
    });
  }

  // Clear borosilicate glass carafe body
  const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.088, 0.175, 32, 1, true), glassMat);
  carafe.position.y = 0.155;
  kettleGroup.add(carafe);

  // Top stainless rim + hinged lid
  const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.022, 32), steelMat);
  topRim.position.y = 0.245;
  kettleGroup.add(topRim);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.076, 0.018, 28), darkTrimMat);
  lid.position.y = 0.262;
  lid.castShadow = true;
  kettleGroup.add(lid);

  // Pouring spout on left (-X)
  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.045, 12), steelMat);
  spout.rotation.z = Math.PI * 0.42;
  spout.position.set(-0.085, 0.232, 0);
  kettleGroup.add(spout);

  // Ergonomic handle on right (+X)
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.075, 0.235, 0),
    new THREE.Vector3(0.132, 0.222, 0),
    new THREE.Vector3(0.134, 0.125, 0),
    new THREE.Vector3(0.085, 0.065, 0),
  ]);
  const handleMesh = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 20, 0.013, 10, false), darkTrimMat);
  handleMesh.castShadow = true;
  kettleGroup.add(handleMesh);

  // Interactive Power Switch Button on handle top!
  const btnMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    emissive: '#F59E0B',
    emissiveIntensity: 0.2,
    roughness: 0.25,
  });
  const kettleBtn = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.018, 0.022, 2, 0.004), btnMat);
  kettleBtn.position.set(0.112, 0.245, 0);
  kettleGroup.add(kettleBtn);

  const kettleBtnHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  kettleBtnHit.position.set(0.05, 0.19, 0.02);
  kettleBtnHit.userData = { hitId: 'kettle:button' };
  kettleGroup.add(kettleBtnHit);
  hitMeshes.push(kettleBtnHit);
  targetMap.set('kettle:button', kettleBtn);

  // 3D Steam Sprite Puffs rising from spout when boiling (>85°C)!
  const steamTex = getGlowSpriteTexture();
  const steamPuffs: { sprite: THREE.Sprite; age: number; maxAge: number; vx: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const sm = new THREE.SpriteMaterial({
      map: steamTex,
      color: '#E2E8F0',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.position.set(-0.095, 0.255, 0);
    kettleGroup.add(sp);
    steamPuffs.push({
      sprite: sp,
      age: (i / 12) * 1.4,
      maxAge: 1.4,
      vx: (Math.random() - 0.5) * 0.04,
    });
  }

  // Kettle Schuko Plug + Dynamic Flexible Cord!
  const plugRestingPos = new THREE.Vector3(0.45, 0.935, -0.66);
  const plugInsertedPos = new THREE.Vector3(
    ROOM_ANCHORS.socketPos.x,
    ROOM_ANCHORS.socketPos.y,
    ROOM_ANCHORS.wallFrontZ + 0.026
  );

  const kettlePlug = createSchukoPlugMesh('kettle:plug');
  kettlePlug.group.position.copy(plugRestingPos);
  group.add(kettlePlug.group);
  hitMeshes.push(kettlePlug.hitMesh);
  targetMap.set('kettle:plug', kettlePlug.group);

  const cordMat = new THREE.MeshStandardMaterial({ color: '#181C22', roughness: 0.45 });
  let kettleCordMesh: THREE.Mesh | null = null;
  let lastPlugLerp = -1;

  const rebuildKettleCord = (plugPos: THREE.Vector3) => {
    if (kettleCordMesh) {
      group.remove(kettleCordMesh);
      kettleCordMesh.geometry.dispose();
    }
    const baseExit = new THREE.Vector3(
      ROOM_ANCHORS.kettleBasePos.x - 0.04,
      ROOM_ANCHORS.kettleBasePos.y + 0.015,
      ROOM_ANCHORS.kettleBasePos.z - 0.08
    );
    const bootBottom = new THREE.Vector3(plugPos.x, plugPos.y - 0.048, plugPos.z + 0.012);
    const midSag = new THREE.Vector3(
      (baseExit.x + bootBottom.x) * 0.5,
      Math.min(baseExit.y, bootBottom.y) - 0.01,
      Math.max(baseExit.z, bootBottom.z) - 0.06
    );
    const curve = new THREE.CatmullRomCurve3([baseExit, midSag, bootBottom]);
    kettleCordMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0042, 8, false), cordMat);
    kettleCordMesh.castShadow = true;
    group.add(kettleCordMesh);
  };
  rebuildKettleCord(plugRestingPos);

  // =========================================================================
  // 2) REALISTIC 3D WASHING MACHINE (Металлический корпус, хром-люк, барабан!)
  // =========================================================================
  const washerGroup = new THREE.Group();
  washerGroup.position.copy(ROOM_ANCHORS.washerCenterPos);
  group.add(washerGroup);

  const enamelMat = new THREE.MeshPhysicalMaterial({
    color: '#F1F3F6',
    roughness: 0.24,
    metalness: 0.14,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
  });

  // Main 60×85×54 cm steel body
  const wBody = new THREE.Mesh(new RoundedBoxGeometry(0.59, 0.84, 0.53, 3, 0.014), enamelMat);
  wBody.castShadow = true;
  wBody.receiveShadow = true;
  washerGroup.add(wBody);

  // Top dark bevel control panel strip
  const ctrlPanel = new THREE.Mesh(
    new RoundedBoxGeometry(0.57, 0.125, 0.022, 2, 0.005),
    new THREE.MeshStandardMaterial({ color: '#222832', roughness: 0.3 })
  );
  ctrlPanel.position.set(0, 0.34, 0.262);
  washerGroup.add(ctrlPanel);

  // Detergent drawer left
  const drawer = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.095, 0.016, 2, 0.004), enamelMat);
  drawer.position.set(-0.18, 0.34, 0.27);
  washerGroup.add(drawer);

  // Chrome program dial knob center
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.024, 24), steelMat);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0, 0.34, 0.278);
  washerGroup.add(dial);

  // Status LED + Start button on right
  const wLedMat = new THREE.MeshStandardMaterial({
    color: '#22C55E',
    emissive: '#22C55E',
    emissiveIntensity: 0,
  });
  const wLed = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.012), wLedMat);
  wLed.position.set(0.16, 0.34, 0.273);
  washerGroup.add(wLed);

  // Clickable start/stop hit area on washer front
  const washerHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.45, 0.12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  washerHit.position.set(0, 0.08, 0.28);
  washerHit.userData = { hitId: 'washer:button' };
  washerGroup.add(washerHit);
  hitMeshes.push(washerHit);
  targetMap.set('washer:button', dial);

  // Chrome front porthole door bezel!
  const doorRing = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 16, 36), steelMat);
  doorRing.position.set(0, -0.02, 0.268);
  doorRing.castShadow = true;
  washerGroup.add(doorRing);

  // Dark inner recess behind glass
  const drumRecess = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.14, 28),
    new THREE.MeshStandardMaterial({ color: '#181D24', roughness: 0.7 })
  );
  drumRecess.rotation.x = Math.PI / 2;
  drumRecess.position.set(0, -0.02, 0.19);
  washerGroup.add(drumRecess);

  // Rotating stainless steel drum with 3 internal lifter paddles!
  const drumSpinGroup = new THREE.Group();
  drumSpinGroup.position.set(0, -0.02, 0.215);
  washerGroup.add(drumSpinGroup);

  const drumBack = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 24), steelMat);
  drumBack.rotation.x = Math.PI / 2;
  drumSpinGroup.add(drumBack);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.13, 0.06), steelMat);
    paddle.position.set(Math.cos(ang) * 0.095, Math.sin(ang) * 0.095, 0.02);
    paddle.rotation.z = ang + Math.PI / 2;
    drumSpinGroup.add(paddle);
  }
  // A bit of colorful laundry tumbling inside!
  const cloth = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.048, 0.018, 24, 8),
    new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.85 })
  );
  cloth.position.set(0.02, -0.03, 0.028);
  drumSpinGroup.add(cloth);

  // Tinted convex porthole glass
  const doorGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
    new THREE.MeshPhysicalMaterial({
      color: '#1E293B',
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      clearcoat: 1.0,
    })
  );
  doorGlass.rotation.x = Math.PI / 2;
  doorGlass.position.set(0, -0.02, 0.145);
  washerGroup.add(doorGlass);

  // Dedicated wall Schuko socket for washing machine + plugged cord
  const wSockPlate = new THREE.Mesh(
    new RoundedBoxGeometry(0.082, 0.082, 0.014, 2, 0.004),
    new THREE.MeshStandardMaterial({ color: '#F1F3F5', roughness: 0.34 })
  );
  wSockPlate.position.copy(ROOM_ANCHORS.washerSocketPos);
  group.add(wSockPlate);

  const wPlug = createSchukoPlugMesh('washer:plug');
  wPlug.group.position.set(
    ROOM_ANCHORS.washerSocketPos.x,
    ROOM_ANCHORS.washerSocketPos.y,
    ROOM_ANCHORS.wallFrontZ + 0.026
  );
  group.add(wPlug.group);

  const wCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ROOM_ANCHORS.washerSocketPos.x, ROOM_ANCHORS.washerSocketPos.y - 0.04, ROOM_ANCHORS.wallFrontZ + 0.04),
    new THREE.Vector3(ROOM_ANCHORS.washerSocketPos.x + 0.05, 0.94, -0.72),
    new THREE.Vector3(ROOM_ANCHORS.washerCenterPos.x - 0.06, 0.72, -0.73),
  ]);
  const wCord = new THREE.Mesh(new THREE.TubeGeometry(wCordCurve, 18, 0.0042, 8, false), cordMat);
  group.add(wCord);

  // Danger aura on washing machine if leakage fault active
  const faultGlowMat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const faultGlow = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.87, 0.56, 2, 0.02), faultGlowMat);
  washerGroup.add(faultGlow);

  let plugLerp = 0;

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
      const app = state.appliances;

      // 1) Smooth physical insertion animation of Schuko plug into wall socket!
      const targetPlug = app.kettlePlugged ? 1 : 0;
      plugLerp += (targetPlug - plugLerp) * Math.min(1, dt * 8);
      if (Math.abs(plugLerp - lastPlugLerp) > 0.004) {
        lastPlugLerp = plugLerp;
        const p = new THREE.Vector3().lerpVectors(plugRestingPos, plugInsertedPos, plugLerp);
        // Gentle arc forward so brass pins align straight with socket holes before sliding in!
        if (plugLerp > 0.1 && plugLerp < 0.85) {
          p.z += Math.sin(plugLerp * Math.PI) * 0.045;
        }
        kettlePlug.group.position.copy(p);
        kettlePlug.group.rotation.x = THREE.MathUtils.lerp(0.65, 0, plugLerp);
        rebuildKettleCord(p);
      }

      // 2) Kettle heating glow, boiling bubbles & 3D rising steam!
      const heating = state.socketHasPower && app.kettlePlugged && app.kettleOn;
      ledRingMat.emissive.set(app.kettleWaterTempC > 82 ? '#F97316' : '#0EA5E9');
      ledRingMat.emissiveIntensity = heating ? 3.5 + Math.sin(time * 8) * 0.6 : 0;
      waterMat.emissiveIntensity = heating ? 0.55 : 0;
      btnMat.emissiveIntensity = heating ? 2.2 : 0.1;
      kettleBtn.rotation.z = heating ? -0.18 : 0.1;

      const boilFactor = THREE.MathUtils.clamp((app.kettleWaterTempC - 55) / 45, 0, 1);
      for (const b of bubbles) {
        if (boilFactor < 0.05) {
          b.mesh.visible = false;
          continue;
        }
        b.mesh.visible = true;
        b.y += dt * b.speed * (0.4 + boilFactor * 1.4);
        if (b.y > 0.105) b.y = 0;
        b.mesh.position.set(
          Math.cos(b.baseAngle + time * 1.5) * b.radius,
          0.075 + b.y,
          Math.sin(b.baseAngle + time * 1.5) * b.radius
        );
      }

      const steamFactor = THREE.MathUtils.clamp((app.kettleWaterTempC - 78) / 22, 0, 1);
      for (const sp of steamPuffs) {
        if (steamFactor < 0.05) {
          sp.sprite.material.opacity = 0;
          continue;
        }
        sp.age += dt * (0.65 + steamFactor * 0.5);
        if (sp.age >= sp.maxAge) sp.age = 0;
        const t = sp.age / sp.maxAge;
        sp.sprite.position.set(
          -0.095 + sp.vx * t * 2 + Math.sin(time * 3 + sp.age * 5) * 0.012,
          0.255 + t * 0.24,
          Math.cos(time * 2 + sp.age * 4) * 0.012
        );
        const sc = 0.04 + t * 0.14;
        sp.sprite.scale.set(sc, sc, 1);
        sp.sprite.material.opacity = Math.sin(t * Math.PI) * 0.42 * steamFactor;
      }

      // 3) Washing machine rotating drum & LED
      const washerRunning = state.washerHasPower && app.washerPlugged && app.washerOn;
      drumSpinGroup.rotation.z = app.washerSpinAngle;
      wLedMat.color.set(app.washerLeakageFault ? '#EF4444' : washerRunning ? '#22C55E' : '#334155');
      wLedMat.emissive.set(app.washerLeakageFault ? '#EF4444' : '#22C55E');
      wLedMat.emissiveIntensity = washerRunning || app.washerLeakageFault ? 1.8 : 0;

      // Subtle chassis vibration while spinning
      washerGroup.position.x =
        ROOM_ANCHORS.washerCenterPos.x + (washerRunning ? Math.sin(time * 55) * 0.0008 : 0);

      faultGlowMat.opacity = app.washerLeakageFault ? 0.16 + 0.16 * Math.sin(time * 16) : 0;
    },
  };
}
