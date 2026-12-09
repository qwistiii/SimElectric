import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ElectricianTool, ToolAnimRequest } from '../sim/v2Types';
import { MultimeterScreenCanvas } from './roomTextures';

export interface AnimatedTools3D {
  group: THREE.Group;
  playToolAction: (req: ToolAnimRequest) => void;
  showMultimeterReadout: (
    worldPos: [number, number, number],
    valText: string,
    modeText: string,
    isDanger: boolean
  ) => void;
  hideMultimeter: () => void;
  update: (dt: number, time: number) => void;
}

/**
 * Builds genuine 3D animated electrician tools that physically fly into the scene
 * and perform realistic mechanical motions at the exact screw, cable, or terminal:
 * - Heel cable knife (Нож с пяткой КВТ) slicing along ВВГнг-LS sheath
 * - Wire stripper (Стриппер) clamping and pulling PVC insulation off copper
 * - Ferrule crimper (Пресс-клещи ПКВк-6) squeezing НШВИ 6-12 sleeve
 * - Cordless driver / 1000V insulated screwdriver spinning along screw axis
 * - Yellow digital multimeter with live LCD & red/black probes touching contacts
 */
export function buildAnimatedTools3D(): AnimatedTools3D {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({ color: '#CFD6E0', metalness: 0.92, roughness: 0.22 });
  const redInsMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.32 });
  const yellowInsMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.32 });
  const darkGripMat = new THREE.MeshStandardMaterial({ color: '#1E242C', roughness: 0.55 });

  // 1) HEEL CABLE KNIFE (Нож с пяткой)
  const knife = new THREE.Group();
  knife.visible = false;
  const kHandle = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.028, 0.11, 2, 0.007), redInsMat);
  kHandle.position.z = 0.085;
  knife.add(kHandle);
  const kGrip = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.024, 0.055, 2, 0.005), darkGripMat);
  kGrip.position.z = 0.085;
  knife.add(kGrip);
  const kBlade = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.012, 0.048), steelMat);
  kBlade.position.set(0, 0, 0.016);
  knife.add(kBlade);
  // Protective heel shoe at tip
  const kHeel = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 10, 10), steelMat);
  kHeel.position.set(0, -0.004, -0.006);
  knife.add(kHeel);
  group.add(knife);

  // 2) WIRE STRIPPER (Стриппер)
  const stripper = new THREE.Group();
  stripper.visible = false;
  const stJawL = new THREE.Group();
  const stJawR = new THREE.Group();
  const makeArm = (sign: number) => {
    const ag = new THREE.Group();
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.032), steelMat);
    jaw.position.set(sign * 0.007, 0, 0.015);
    ag.add(jaw);
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.018, 0.11, 2, 0.005), yellowInsMat);
    grip.position.set(sign * 0.018, 0, 0.085);
    grip.rotation.y = -sign * 0.12;
    ag.add(grip);
    return ag;
  };
  stJawL.add(makeArm(-1));
  stJawR.add(makeArm(1));
  stripper.add(stJawL, stJawR);
  group.add(stripper);

  // 3) NSHVI FERRULE CRIMPER (Пресс-клещи ПКВк-6)
  const crimper = new THREE.Group();
  crimper.visible = false;
  const crHead = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.034, 0.022, 2, 0.004), steelMat);
  crHead.position.z = 0.01;
  crimper.add(crHead);
  const crArmL = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.018, 0.125, 2, 0.005), redInsMat);
  crArmL.position.set(-0.022, 0, 0.082);
  crArmL.rotation.y = 0.18;
  const crArmR = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.018, 0.125, 2, 0.005), redInsMat);
  crArmR.position.set(0.022, 0, 0.082);
  crArmR.rotation.y = -0.18;
  crimper.add(crArmL, crArmR);
  group.add(crimper);

  // 4) CORDLESS DRIVER + 1000V DIELECTRIC BIT (Шуруповёрт / Отвёртка 1000В)
  const driver = new THREE.Group();
  driver.visible = false;
  const spinShaft = new THREE.Group();
  // Red 1000V VDE insulated shaft + bare PH2 steel tip
  const shaftIns = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.075, 12), redInsMat);
  shaftIns.rotation.x = Math.PI / 2;
  shaftIns.position.z = 0.044;
  spinShaft.add(shaftIns);
  const shaftTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0018, 0.016, 10), steelMat);
  shaftTip.rotation.x = Math.PI / 2;
  shaftTip.position.z = 0.006;
  spinShaft.add(shaftTip);
  const chuck = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.038, 16), darkGripMat);
  chuck.rotation.x = Math.PI / 2;
  chuck.position.z = 0.095;
  spinShaft.add(chuck);
  driver.add(spinShaft);

  // Cordless drill body + pistol handle + Li-Ion battery pack
  const drillBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.046, 0.052, 0.11, 3, 0.01),
    new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.34, metalness: 0.12 })
  );
  drillBody.position.set(0, 0.004, 0.165);
  driver.add(drillBody);

  const pistolGrip = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.095, 0.038, 2, 0.008), darkGripMat);
  pistolGrip.position.set(0, -0.058, 0.165);
  pistolGrip.rotation.x = 0.18;
  driver.add(pistolGrip);

  const battery = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.036, 0.075, 2, 0.006), darkGripMat);
  battery.position.set(0, -0.11, 0.172);
  driver.add(battery);
  group.add(driver);

  // 5) DIGITAL MULTIMETER WITH LIVE LCD & TWIN PROBES!
  const meter = new THREE.Group();
  meter.visible = false;
  const meterScreen = new MultimeterScreenCanvas();

  // Yellow protective rubber boot body floating cleanly beside the probed terminal
  const meterBodyGrp = new THREE.Group();
  meterBodyGrp.position.set(0.095, -0.025, 0.085);
  meterBodyGrp.rotation.y = -0.32;
  meter.add(meterBodyGrp);

  const mCase = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.132, 0.028, 3, 0.008), yellowInsMat);
  mCase.castShadow = true;
  meterBodyGrp.add(mCase);

  const mInner = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.12, 0.03, 2, 0.004), darkGripMat);
  meterBodyGrp.add(mInner);

  const mLcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.058, 0.032),
    new THREE.MeshStandardMaterial({
      map: meterScreen.texture,
      emissive: '#ffffff',
      emissiveMap: meterScreen.texture,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    })
  );
  mLcd.position.set(0, 0.036, 0.0155);
  meterBodyGrp.add(mLcd);

  const mDial = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.02, 0.008, 20), darkGripMat);
  mDial.rotation.x = Math.PI / 2;
  mDial.position.set(0, -0.006, 0.016);
  meterBodyGrp.add(mDial);

  // Red & Black precision probe needles touching right at (0,0,0) and (0.018,0,0)!
  const makeProbe = (x: number, color: string) => {
    const pg = new THREE.Group();
    pg.position.set(x, 0, 0);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.0005, 0.024, 8), steelMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.012;
    pg.add(tip);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.004, 0.068, 12),
      new THREE.MeshStandardMaterial({ color, roughness: 0.32 })
    );
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 0.056;
    pg.add(grip);
    pg.rotation.set(-0.22, x < 0 ? -0.18 : 0.18, 0);
    meter.add(pg);
  };
  makeProbe(-0.009, '#DC2626');
  makeProbe(0.009, '#1E242C');
  group.add(meter);

  // Active one-shot animation state
  let activeAnim: {
    tool: ElectricianTool;
    pos: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  let meterHoldTimer = 0;

  return {
    group,
    playToolAction(req) {
      if (req.tool === 'hand' || req.tool === 'multimeter') return;
      activeAnim = {
        tool: req.tool,
        pos: new THREE.Vector3(...req.position),
        elapsed: 0,
        duration: req.duration,
      };
    },
    showMultimeterReadout(worldPos, valText, modeText, isDanger) {
      meterScreen.update(valText, modeText, isDanger);
      meter.position.set(worldPos[0], worldPos[1], worldPos[2] + 0.008);
      meter.visible = true;
      meterHoldTimer = 3.2;
    },
    hideMultimeter() {
      meter.visible = false;
      meterHoldTimer = 0;
    },
    update(dt) {
      if (meterHoldTimer > 0) {
        meterHoldTimer -= dt;
        if (meterHoldTimer <= 0) meter.visible = false;
      }

      knife.visible = false;
      stripper.visible = false;
      crimper.visible = false;
      driver.visible = false;

      if (!activeAnim) return;
      activeAnim.elapsed += dt;
      const t = Math.min(1, activeAnim.elapsed / activeAnim.duration);
      if (t >= 1) {
        activeAnim = null;
        return;
      }

      const p = activeAnim.pos;
      if (activeAnim.tool === 'knife') {
        knife.visible = true;
        // Slice smoothly forward along the cable jacket!
        knife.position.set(p.x + 0.01, p.y + 0.008, p.z + THREE.MathUtils.lerp(-0.015, 0.055, t));
        knife.rotation.set(0.25, 0.35, -0.35);
      } else if (activeAnim.tool === 'stripper') {
        stripper.visible = true;
        const clamp = t < 0.4 ? t / 0.4 : 1;
        const pull = t > 0.4 ? (t - 0.4) / 0.6 : 0;
        stripper.position.set(p.x, p.y, p.z + pull * 0.032);
        stJawL.rotation.y = THREE.MathUtils.lerp(0.26, 0.02, clamp);
        stJawR.rotation.y = THREE.MathUtils.lerp(-0.26, -0.02, clamp);
      } else if (activeAnim.tool === 'crimper') {
        crimper.visible = true;
        const squeeze = Math.sin(t * Math.PI);
        crimper.position.set(p.x, p.y + 0.01, p.z + 0.012);
        crArmL.rotation.y = THREE.MathUtils.lerp(0.26, 0.06, squeeze);
        crArmR.rotation.y = THREE.MathUtils.lerp(-0.26, -0.06, squeeze);
      } else if (activeAnim.tool === 'driver') {
        driver.visible = true;
        const pushIn = Math.sin(t * Math.PI) * 0.008;
        driver.position.set(p.x, p.y, p.z + 0.012 - pushIn);
        spinShaft.rotation.z += dt * 26; // High-speed cordless driver spin!
      }
    },
  };
}
