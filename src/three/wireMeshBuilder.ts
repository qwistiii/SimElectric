import * as THREE from 'three';
import {
  CROSS_SECTION_META,
  getTerminalExitDir,
  getTerminalWorldPos,
  WIRE_ROLE_META,
} from '../sim/componentDefs';
import type { ComponentConfig, WireConnection, WireRuntimeState } from '../sim/types';
import { getGlowSpriteTexture, getPeStripeTexture } from './proceduralTextures';
import { createCurrentFlowShaderMaterial } from './shaders';

export interface BuiltWire3D {
  id: string;
  wire: WireConnection;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  insulationMat: THREE.MeshPhysicalMaterial;
  flowMat: THREE.ShaderMaterial;
  flowMesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  update: (state: WireRuntimeState | undefined, time: number, showFlow: boolean) => void;
  dispose: () => void;
}

function hashLane(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 5) * 0.14;
}

/** Compute an authentic, neat electrician-style 3D Catmull-Rom spline between two terminals */
export function buildWireCurve(
  configs: ComponentConfig[],
  wire: WireConnection
): THREE.CatmullRomCurve3 | null {
  const compA = configs.find((c) => c.id === wire.fromCompId);
  const compB = configs.find((c) => c.id === wire.toCompId);
  if (!compA || !compB) return null;

  const posA = new THREE.Vector3(...getTerminalWorldPos(compA, wire.fromTermId));
  const posB = new THREE.Vector3(...getTerminalWorldPos(compB, wire.toTermId));
  const dirA = new THREE.Vector3(...getTerminalExitDir(compA, wire.fromTermId));
  const dirB = new THREE.Vector3(...getTerminalExitDir(compB, wire.toTermId));

  const lane = wire.routeLane ?? 0;
  const microZ = hashLane(wire.id);
  const stub = 1.35;

  const p1 = posA.clone().addScaledVector(dirA, stub);
  const pEnd1 = posB.clone().addScaledVector(dirB, stub);

  const dx = posB.x - posA.x;
  const dy = posB.y - posA.y;
  const dist = posA.distanceTo(posB);

  const pts: THREE.Vector3[] = [posA, p1];

  // Case 1: Same-side short horizontal jumper (e.g. comb bridge between C10->C16 or 2-way travellers t1<->t1)
  if (Math.sign(dirA.y) === Math.sign(dirB.y) && Math.abs(dy) < 1.8 && Math.abs(dx) < 22) {
    const archH = Math.min(3.4, 1.35 + Math.abs(dx) * 0.11 + lane * 0.75);
    const zLift = Math.max(posA.z, posB.z) + 0.15 + lane * 0.25;
    pts.push(
      new THREE.Vector3(posA.x + dx * 0.25, posA.y + dirA.y * archH, zLift),
      new THREE.Vector3(posA.x + dx * 0.75, posB.y + dirB.y * archH, zLift)
    );
  }
  // Case 2: Adjacent DIN bottom-to-top hop (e.g. 2P C40 bottom -> РКН top)
  else if (
    ((dirA.y < 0 && dirB.y > 0 && dy > 2.5) || (dirA.y > 0 && dirB.y < 0 && dy < -2.5)) &&
    Math.abs(dx) < 13.5
  ) {
    const bottomP = dirA.y < 0 ? posA : posB;
    const topP = dirA.y < 0 ? posB : posA;
    const midX = (posA.x + posB.x) * 0.5 + (wire.role === 'N' ? 0.32 : -0.32);
    const backZ = 1.05 + lane * 0.22 + microZ;

    const c1 = new THREE.Vector3(midX, bottomP.y - 1.55 - lane * 0.25, backZ);
    const c2 = new THREE.Vector3(midX, topP.y + 1.55 + lane * 0.25, backZ);

    if (dirA.y < 0) {
      pts.push(c1, c2);
    } else {
      pts.push(c2, c1);
    }
  }
  // Case 3: General smooth routed cable across the workbench
  else {
    const roleZOffset = wire.role === 'PE' ? -0.35 : wire.role === 'N' ? 0.15 : 0.55;
    const midZ = Math.max(posA.z, posB.z) + 0.45 + roleZOffset + lane * 0.35 + microZ;

    // Gentle orthogonal-ish electrician curve (smoothly bent, never jagged)
    const turnA = p1.clone();
    turnA.x = THREE.MathUtils.lerp(p1.x, pEnd1.x, 0.22);
    turnA.y = p1.y + dirA.y * Math.min(2.2, dist * 0.08);
    turnA.z = midZ;

    const turnB = pEnd1.clone();
    turnB.x = THREE.MathUtils.lerp(p1.x, pEnd1.x, 0.78);
    turnB.y = pEnd1.y + dirB.y * Math.min(2.2, dist * 0.08);
    turnB.z = midZ;

    pts.push(turnA, turnB);
  }

  pts.push(pEnd1, posB);

  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
}

export function buildWire3D(
  configs: ComponentConfig[],
  wire: WireConnection
): BuiltWire3D | null {
  const curve = buildWireCurve(configs, wire);
  if (!curve) return null;

  const group = new THREE.Group();
  const roleMeta = WIRE_ROLE_META[wire.role];
  const secMeta = CROSS_SECTION_META[wire.crossSection];
  const radius = secMeta.radiusCm;
  const curveLen = curve.getLength();
  const tubularSegs = Math.max(28, Math.min(96, Math.round(curveLen * 2.4)));

  // 1) Realistic glossy PVC cable jacket (with GOST yellow-green spiral stripes for PE!)
  const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, radius, 12, false);
  const insulationMat = new THREE.MeshPhysicalMaterial({
    color: roleMeta.striped ? '#FFFFFF' : roleMeta.hex,
    map: roleMeta.striped ? getPeStripeTexture() : null,
    roughness: 0.32,
    metalness: 0.04,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  });

  if (roleMeta.striped && insulationMat.map) {
    // Adjust UV scaling for tube length so stripes stay uniform density!
    const uvAttr = tubeGeo.attributes.uv;
    const scaleU = Math.max(2, curveLen / 3.2);
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, uvAttr.getX(i) * scaleU);
    }
    uvAttr.needsUpdate = true;
  }

  const cableMesh = new THREE.Mesh(tubeGeo, insulationMat);
  cableMesh.castShadow = true;
  cableMesh.receiveShadow = true;
  group.add(cableMesh);

  // 2) Bare stripped copper conductor ferruled tips right at both screw clamps!
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#D67B3A',
    metalness: 0.94,
    roughness: 0.2,
  });
  for (const t of [0.0, 1.0]) {
    const pt = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const tipGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.75, 10);
    const tip = new THREE.Mesh(tipGeo, copperMat);
    tip.position.copy(pt).addScaledVector(tangent, t === 0 ? 0.32 : -0.32);
    tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    group.add(tip);
  }

  // 3) Custom GLSL Current-Flow Energy Pulse Sheath!
  const flowGeo = new THREE.TubeGeometry(curve, tubularSegs, radius * 1.38, 10, false);
  const flowMat = createCurrentFlowShaderMaterial();
  flowMat.uniforms.uRepeat.value = Math.max(3, curveLen / 3.8);
  const flowMesh = new THREE.Mesh(flowGeo, flowMat);
  flowMesh.renderOrder = 2;
  group.add(flowMesh);

  // 4) Generous invisible hit tube for effortless "Cut wire" tapping on PC & Android!
  const hitGeo = new THREE.TubeGeometry(curve, Math.max(16, Math.round(tubularSegs * 0.5)), Math.max(0.55, radius * 2.8), 8, false);
  const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
  hitMesh.userData = {
    interactiveType: 'wire',
    wireId: wire.id,
  };
  group.add(hitMesh);

  return {
    id: wire.id,
    wire,
    group,
    hitMesh,
    insulationMat,
    flowMat,
    flowMesh,
    curve,
    update(state, time, showFlow) {
      if (!state) {
        flowMesh.visible = false;
        insulationMat.emissiveIntensity = 0;
        return;
      }

      // Thermal conductor glow when wire heats up past 65 °C!
      const heatNorm = THREE.MathUtils.clamp((state.temperatureC - 65) / 85, 0, 1);
      if (state.isShorted) {
        insulationMat.emissive.set('#FF2200');
        insulationMat.emissiveIntensity = 1.6 + Math.sin(time * 28) * 0.8;
      } else if (heatNorm > 0.02) {
        insulationMat.emissive.set('#FF4500');
        insulationMat.emissiveIntensity = heatNorm * 2.4;
      } else {
        insulationMat.emissiveIntensity = 0;
      }

      // Animated current flow shader
      if (!showFlow) {
        flowMesh.visible = false;
        return;
      }

      if (state.isShorted) {
        flowMesh.visible = true;
        flowMat.uniforms.uTime.value = time;
        flowMat.uniforms.uSpeed.value = 6.5;
        flowMat.uniforms.uDirection.value = 1;
        flowMat.uniforms.uIntensity.value = 1.0;
        flowMat.uniforms.uColor.value.set('#FF3B30');
      } else if (state.currentAmps > 0.015) {
        flowMesh.visible = true;
        flowMat.uniforms.uTime.value = time;
        // Speed scales logarithmically/smoothly with real Amperage (0.4A gentle -> 19A intense!)
        const speed = 0.75 + Math.min(3.8, Math.pow(state.currentAmps, 0.55) * 0.72);
        flowMat.uniforms.uSpeed.value = speed;
        flowMat.uniforms.uDirection.value = state.flowDir === -1 ? -1 : 1;
        flowMat.uniforms.uIntensity.value = THREE.MathUtils.clamp(
          0.52 + state.currentAmps * 0.04,
          0.52,
          1.0
        );
        // Color-coded energy pulses: warm amber-gold on Phase L, crisp cyan-blue on Neutral N
        if (state.hasPhase) {
          flowMat.uniforms.uColor.value.set('#FFB830');
        } else {
          flowMat.uniforms.uColor.value.set('#38BDF8');
        }
      } else if (state.hasPhase) {
        // Static live 230V wire (no current flowing, but energized!) -> very subtle warm standby shimmer
        flowMesh.visible = true;
        flowMat.uniforms.uTime.value = time;
        flowMat.uniforms.uSpeed.value = 0.0;
        flowMat.uniforms.uIntensity.value = 0.16;
        flowMat.uniforms.uColor.value.set('#F59E0B');
      } else {
        flowMesh.visible = false;
      }
    },
    dispose() {
      tubeGeo.dispose();
      flowGeo.dispose();
      hitGeo.dispose();
      insulationMat.dispose();
      flowMat.dispose();
    },
  };
}

/** Lightweight 3D Spark & Overheat Smoke Particle System */
export class ElectricEffectsManager {
  group = new THREE.Group();
  private sparks: {
    sprite: THREE.Sprite;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
  }[] = [];
  private flashLight: THREE.PointLight;
  private flashIntensity = 0;

  constructor() {
    this.flashLight = new THREE.PointLight('#80D4FF', 0, 38, 1.5);
    this.group.add(this.flashLight);
  }

  emitSparks(pos: [number, number, number], intensity = 1.0) {
    const tex = getGlowSpriteTexture();
    const count = Math.round(18 * intensity);
    this.flashLight.position.set(pos[0], pos[1], pos[2] + 1.5);
    this.flashIntensity = 95 * intensity;

    for (let i = 0; i < count; i++) {
      const isBlueCore = i % 3 === 0;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: isBlueCore ? '#BAE6FD' : '#FFD166',
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(pos[0], pos[1], pos[2]);
      const scale = (0.45 + Math.random() * 0.75) * intensity;
      sp.scale.set(scale, scale, 1);

      const angle = Math.random() * Math.PI * 2;
      const speed = (6 + Math.random() * 14) * intensity;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        Math.sin(angle) * speed + 4.5,
        2.5 + Math.random() * 9.0
      );
      this.group.add(sp);
      this.sparks.push({
        sprite: sp,
        vel,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.45,
      });
    }
  }

  emitSmokePuff(pos: THREE.Vector3) {
    const tex = getGlowSpriteTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: '#94A3B8',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(1.2, 1.2, 1);
    this.group.add(sp);
    this.sparks.push({
      sprite: sp,
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 3.2 + Math.random() * 2.2, 0.8),
      life: 0,
      maxLife: 1.15,
    });
  }

  update(dt: number) {
    if (this.flashIntensity > 0.1) {
      this.flashIntensity *= Math.exp(-dt * 18);
      this.flashLight.intensity = this.flashIntensity;
    } else {
      this.flashLight.intensity = 0;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.sprite);
        p.sprite.material.dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      const isSmoke = p.maxLife > 0.9;
      if (!isSmoke) {
        p.vel.y -= 28 * dt; // Gravity on flying sparks
      } else {
        p.sprite.scale.multiplyScalar(1 + dt * 1.3);
      }
      p.sprite.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      p.sprite.material.opacity = (isSmoke ? 0.35 : 1.0) * (1 - t);
    }
  }
}
