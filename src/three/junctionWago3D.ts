import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ApartmentSimState } from '../sim/v2Types';
import { ROOM_ANCHORS } from './roomEnvironment';

export interface JunctionWago3D {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  getTargetWorldPos: (hitId: string) => THREE.Vector3 | null;
  update: (state: ApartmentSimState, dt: number, time: number) => void;
}

/**
 * Recessed Ø85mm Wall Junction Box (Распредкоробка) with snap-off lid,
 * 3 incoming ВВГнг-LS 3×1.5 cables (strippable to 11mm), and 3 translucent
 * WAGO 221-413 lever connectors with animated bright-orange hinged levers!
 */
export function buildJunctionWago3D(): JunctionWago3D {
  const group = new THREE.Group();
  group.position.copy(ROOM_ANCHORS.junctionPos);

  const hitMeshes: THREE.Object3D[] = [];
  const targetMap = new Map<string, THREE.Object3D>();

  const boxMat = new THREE.MeshStandardMaterial({ color: '#39424E', roughness: 0.5 });
  const lidMat = new THREE.MeshStandardMaterial({
    color: '#EBECEB',
    roughness: 0.36,
    transparent: true,
    opacity: 1,
  });
  const copperMat = new THREE.MeshStandardMaterial({ color: '#D47639', metalness: 0.94, roughness: 0.2 });
  const orangeLeverMat = new THREE.MeshStandardMaterial({ color: '#F05A18', roughness: 0.26 });
  const clearWagoMat = new THREE.MeshPhysicalMaterial({
    color: '#E6EFF7',
    transparent: true,
    opacity: 0.45,
    roughness: 0.1,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // Recessed Ø92mm round IP55 box body embedded in wall
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.036, 28, 1, true), boxMat);
  body.rotation.x = Math.PI / 2;
  body.position.z = -0.016;
  group.add(body);

  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.004, 24), boxMat);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.033;
  group.add(back);

  // Snap-on white wall cover lid
  const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.006, 28), lidMat);
  lidMesh.rotation.x = Math.PI / 2;
  lidMesh.position.z = 0.004;
  lidMesh.castShadow = true;
  group.add(lidMesh);

  const lidHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.056, 0.025, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  lidHit.rotation.x = Math.PI / 2;
  lidHit.position.z = 0.012;
  lidHit.userData = { hitId: 'junction:lid' };
  group.add(lidHit);
  hitMeshes.push(lidHit);
  targetMap.set('junction:lid', lidMesh);

  // 3 Translucent WAGO 221-413 Connectors inside the box!
  const wagoOffsets: { x: number; y: number; colorHex: string }[] = [
    { x: -0.024, y: 0.016, colorHex: '#7A4220' }, // WAGO 1: L (from C10 to switch)
    { x: 0.0, y: 0.024, colorHex: '#DDD7CC' }, // WAGO 2: L* (switch return to lamp)
    { x: 0.024, y: 0.016, colorHex: '#1B66C9' }, // WAGO 3: N (from panel to lamp)
  ];

  const leverPivots: THREE.Group[] = [];
  const wagoGroup = new THREE.Group();
  group.add(wagoGroup);

  for (const wo of wagoOffsets) {
    const wg = new THREE.Group();
    wg.position.set(wo.x, wo.y, -0.006);

    const shell = new THREE.Mesh(new RoundedBoxGeometry(0.019, 0.013, 0.01, 2, 0.0015), clearWagoMat);
    wg.add(shell);

    // Internal copper bus strip
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.0025, 0.003), copperMat);
    bus.position.y = 0.002;
    wg.add(bus);

    // 3 Hinged vivid-orange WAGO 221 levers!
    for (const lx of [-0.0055, 0, 0.0055]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.003, 0.005);
      const blade = new THREE.Mesh(new RoundedBoxGeometry(0.0044, 0.009, 0.0015, 2, 0.0005), orangeLeverMat);
      blade.position.set(0, -0.0038, 0.0008);
      piv.add(blade);
      wg.add(piv);
      leverPivots.push(piv);
    }

    wagoGroup.add(wg);
  }

  // Incoming & connected colored 1.5mm² cores inside junction box
  const wiresGroup = new THREE.Group();
  group.add(wiresGroup);

  const wireDefs = [
    { from: [-0.036, -0.018, -0.018], to: [-0.029, 0.009, -0.006], color: '#7A4220' },
    { from: [-0.018, -0.032, -0.018], to: [-0.019, 0.009, -0.006], color: '#7A4220' },
    { from: [-0.006, -0.032, -0.018], to: [-0.005, 0.017, -0.006], color: '#DDD7CC' },
    { from: [0.008, 0.036, -0.018], to: [0.005, 0.017, -0.006], color: '#DDD7CC' },
    { from: [-0.032, -0.01, -0.022], to: [0.019, 0.009, -0.006], color: '#1B66C9' },
    { from: [0.022, 0.036, -0.02], to: [0.029, 0.009, -0.006], color: '#1B66C9' },
  ];

  const strippedTips: THREE.Mesh[] = [];
  const connectedCurves: THREE.Mesh[] = [];
  const looseCurves: THREE.Mesh[] = [];

  for (const wd of wireDefs) {
    const mat = new THREE.MeshStandardMaterial({ color: wd.color, roughness: 0.36 });
    const a = new THREE.Vector3(...(wd.from as [number, number, number]));
    const b = new THREE.Vector3(...(wd.to as [number, number, number]));
    const mid = a.clone().lerp(b, 0.5);
    mid.z += 0.012;

    // Connected into WAGO
    const cConn = new THREE.CatmullRomCurve3([a, mid, b]);
    const mConn = new THREE.Mesh(new THREE.TubeGeometry(cConn, 14, 0.0016, 8, false), mat);
    wiresGroup.add(mConn);
    connectedCurves.push(mConn);

    // Loose stripped wire ends sticking out toward front before insertion
    const looseEnd = a.clone().lerp(b, 0.62);
    looseEnd.z = 0.022;
    const cLoose = new THREE.CatmullRomCurve3([a, looseEnd]);
    const mLoose = new THREE.Mesh(new THREE.TubeGeometry(cLoose, 10, 0.0016, 8, false), mat);
    wiresGroup.add(mLoose);
    looseCurves.push(mLoose);

    // 11mm bare copper tip
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.011, 8), copperMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.copy(looseEnd).add(new THREE.Vector3(0, 0, 0.006));
    wiresGroup.add(tip);
    strippedTips.push(tip);
  }

  // Interactive hit targets for Junction Box steps
  const makeHit = (hitId: string, y: number, z: number, r = 0.044) => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(r, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m.position.set(0, y, z);
    m.userData = { hitId };
    group.add(m);
    hitMeshes.push(m);
    targetMap.set(hitId, m);
    return m;
  };
  makeHit('junction:wires', -0.012, 0.022, 0.045);
  makeHit('junction:wagos', 0.016, 0.006, 0.046);
  makeHit('junction:levers', 0.018, 0.012, 0.046);

  let leverAngle = 0;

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
      const j = state.junction;

      // Lid opens smoothly (slides aside/fades when removed OR in X-ray mode!)
      const lidHidden = j.boxLidRemoved || state.wallLayer === 'xray';
      lidMesh.visible = !lidHidden;

      // Loose wires vs inserted wires
      for (let i = 0; i < wireDefs.length; i++) {
        connectedCurves[i].visible = j.wagoInserted;
        looseCurves[i].visible = !j.wagoInserted;
        strippedTips[i].visible = !j.wagoInserted && j.cablesStripped11mm;
      }

      // WAGO orange levers: vertical (-1.25 rad) when open, flat (0 rad) when snapped shut!
      const targetAngle = j.wagoLeversClosed ? 0 : -1.25;
      leverAngle += (targetAngle - leverAngle) * Math.min(1, dt * 12);
      for (const piv of leverPivots) {
        piv.rotation.x = leverAngle;
      }
    },
  };
}
