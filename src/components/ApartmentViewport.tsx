import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ApartmentSimState,
  CameraFocusId,
  ToolAnimRequest,
} from '../sim/v2Types';
import { buildAppliances3D } from '../three/appliances3D';
import { buildJunctionWago3D } from '../three/junctionWago3D';
import { buildPanelShield3D } from '../three/panelShield3D';
import { buildRoomEnvironment3D, ROOM_ANCHORS } from '../three/roomEnvironment';
import { createTerminalRingShaderMaterial } from '../three/shaders';
import { buildSocketAndSwitch3D } from '../three/socketAssembly3D';
import { buildAnimatedTools3D } from '../three/tools3D';
import { ElectricEffectsManager } from '../three/wireMeshBuilder';

export interface ApartmentViewportProps {
  simStateRef: React.MutableRefObject<ApartmentSimState>;
  cameraFocus: CameraFocusId;
  cameraFocusNonce: number;
  activeTargetHitId: string | null;
  toolAnimQueueRef: React.MutableRefObject<ToolAnimRequest[]>;
  multimeterTriggerRef: React.MutableRefObject<{
    pos: [number, number, number];
    val: string;
    mode: string;
    danger: boolean;
  } | null>;
  sparkPosQueueRef: React.MutableRefObject<[number, number, number][]>;
  onHit3D: (hitId: string, worldPos: [number, number, number]) => void;
}

const CAMERA_PRESETS: Record<
  CameraFocusId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  room: {
    pos: [0.16, 1.48, 2.38],
    target: [0.14, 1.18, -0.62],
  },
  panel: {
    pos: [-0.88, 1.56, -0.02],
    target: [-0.95, 1.55, -0.76],
  },
  panel_mcb: {
    pos: [-0.92, 1.50, -0.26],
    target: [-0.98, 1.50, -0.76],
  },
  socket: {
    pos: [0.47, 1.16, -0.45],
    target: [0.36, 1.08, -0.77],
  },
  switch: {
    pos: [-0.08, 1.12, -0.45],
    target: [-0.18, 1.05, -0.77],
  },
  junction: {
    pos: [0.14, 2.06, -0.46],
    target: [0.08, 2.08, -0.78],
  },
  appliances: {
    pos: [0.72, 1.24, 0.38],
    target: [0.68, 0.98, -0.56],
  },
};

export const ApartmentViewport: React.FC<ApartmentViewportProps> = ({
  simStateRef,
  cameraFocus,
  cameraFocusNonce,
  activeTargetHitId,
  toolAnimQueueRef,
  multimeterTriggerRef,
  sparkPosQueueRef,
  onHit3D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const propsRef = useRef({
    activeTargetHitId,
    onHit3D,
  });
  propsRef.current = { activeTargetHitId, onHit3D };

  const glideRef = useRef<{
    active: boolean;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    t: number;
  }>({
    active: false,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    t: 1,
  });

  const sceneRef = useRef<{
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    startGlide: (focus: CameraFocusId, instant?: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1A1E26');
    scene.fog = new THREE.Fog('#1A1E26', 11, 24);

    const isMobile = window.innerWidth <= 900;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Rich Physical IBL Reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.58;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.02,
      30
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.75;
    controls.minDistance = 0.16;
    controls.maxDistance = 9.5;
    controls.maxPolarAngle = Math.PI * 0.58;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.minAzimuthAngle = -Math.PI * 0.44;
    controls.maxAzimuthAngle = Math.PI * 0.44;

    // Cancel camera auto-glide the moment user drags/zooms manually
    const onControlStart = () => {
      glideRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Natural Daylight Window Light + Subtle Cool Fill + Warm Floor Bounce
    const hemi = new THREE.HemisphereLight('#E8F0FA', '#3B342B', 0.62);
    scene.add(hemi);

    const windowKey = new THREE.DirectionalLight('#FFF6EA', 1.65);
    windowKey.position.set(2.4, 2.7, 2.8);
    windowKey.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    windowKey.shadow.mapSize.set(shadowSize, shadowSize);
    windowKey.shadow.camera.left = -2.4;
    windowKey.shadow.camera.right = 2.4;
    windowKey.shadow.camera.top = 2.6;
    windowKey.shadow.camera.bottom = -0.4;
    windowKey.shadow.camera.near = 0.5;
    windowKey.shadow.camera.far = 9.0;
    windowKey.shadow.bias = -0.0004;
    windowKey.shadow.normalBias = 0.008;
    scene.add(windowKey);

    const coolFill = new THREE.DirectionalLight('#9CC4F0', 0.52);
    coolFill.position.set(-2.2, 1.4, 2.2);
    scene.add(coolFill);

    // Build all 3D apartment modules!
    const room = buildRoomEnvironment3D();
    const appliances = buildAppliances3D();
    const socketSwitch = buildSocketAndSwitch3D();
    const junction = buildJunctionWago3D();
    const panel = buildPanelShield3D();
    const tools = buildAnimatedTools3D();
    const effects = new ElectricEffectsManager();
    effects.group.scale.setScalar(0.035); // Scale spark/smoke manager from cm to meters!

    scene.add(room.group);
    scene.add(appliances.group);
    scene.add(socketSwitch.group);
    scene.add(junction.group);
    scene.add(panel.group);
    scene.add(tools.group);
    scene.add(effects.group);

    // Pulsing 3D Guidance Target Ring (shows user the EXACT screw/wire/plug to tap!)
    const targetRingMat = createTerminalRingShaderMaterial();
    targetRingMat.depthTest = false;
    targetRingMat.uniforms.uColor.value.set('#F59E0B');
    targetRingMat.uniforms.uOpacity.value = 0.95;
    targetRingMat.uniforms.uPulseSpeed.value = 5.2;
    const targetRing = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.085), targetRingMat);
    targetRing.renderOrder = 10;
    targetRing.visible = false;
    scene.add(targetRing);

    const allHitMeshes: THREE.Object3D[] = [
      ...panel.hitMeshes,
      ...socketSwitch.hitMeshes,
      ...junction.hitMeshes,
      ...appliances.hitMeshes,
    ];

    const resolveTargetPos = (hitId: string): THREE.Vector3 | null => {
      return (
        panel.getTargetWorldPos(hitId) ??
        socketSwitch.getTargetWorldPos(hitId) ??
        junction.getTargetWorldPos(hitId) ??
        appliances.getTargetWorldPos(hitId)
      );
    };

    const startGlide = (focus: CameraFocusId, instant = false) => {
      const preset = CAMERA_PRESETS[focus];
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const aspect = w / h;

      // On narrow portrait Android phones, pull camera cleanly back so entire room or macro panel fits width!
      const portraitPull = aspect < 0.75 ? (focus === 'room' ? 2.45 : 1.52) : aspect < 0.95 ? 1.35 : 1.0;

      const tgt = new THREE.Vector3(...preset.target);
      const basePos = new THREE.Vector3(...preset.pos);
      const offset = basePos.clone().sub(tgt).multiplyScalar(portraitPull);
      const endPos = tgt.clone().add(offset);

      if (instant) {
        camera.position.copy(endPos);
        controls.target.copy(tgt);
        controls.update();
        glideRef.current.active = false;
      } else {
        glideRef.current = {
          active: true,
          startPos: camera.position.clone(),
          endPos,
          startTarget: controls.target.clone(),
          endTarget: tgt,
          t: 0,
        };
      }
    };

    sceneRef.current = { camera, controls, startGlide };
    startGlide(cameraFocus, true);

    // Raycaster & clean tap-vs-drag detection (never clashes with touch orbit/zoom!)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downPos = { x: 0, y: 0, t: 0 };
    let isDown = false;

    const getNdc = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    };

    const pickHit = (e: PointerEvent): { hitId: string; pos: [number, number, number] } | null => {
      getNdc(e);
      raycaster.setFromCamera(ndc, camera);
      const visibleHits = allHitMeshes.filter((m) => {
        let cur: THREE.Object3D | null = m;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      });
      const hits = raycaster.intersectObjects(visibleHits, false);
      if (hits.length === 0) return null;

      // Prefer the active guided mission target if multiple overlapping hit spheres are under the tap!
      const activeId = propsRef.current.activeTargetHitId;
      const chosen =
        (activeId ? hits.find((h) => h.object.userData.hitId === activeId) : undefined) ?? hits[0];
      const hitId = chosen.object.userData.hitId as string;
      const worldCenter = resolveTargetPos(hitId) ?? chosen.point;
      return { hitId, pos: [worldCenter.x, worldCenter.y, worldCenter.z] };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const h = pickHit(e);
      renderer.domElement.style.cursor = h ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDown = true;
      downPos = { x: e.clientX, y: e.clientY, t: performance.now() };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDown) return;
      isDown = false;
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 11 || performance.now() - downPos.t > 520) return;

      const h = pickHit(e);
      if (h) {
        propsRef.current.onHit3D(h.hitId, h.pos);
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);

    let lastAspect = (container.clientWidth || 1) / Math.max(1, container.clientHeight || 1);
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const nextA = w / h;
      camera.aspect = nextA;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (Math.abs(nextA - lastAspect) > 0.14) {
        lastAspect = nextA;
        startGlide(cameraFocus, true);
      }
    });
    ro.observe(container);

    // Main 60fps render & animation loop
    let rafId = 0;
    let lastTime = performance.now();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;

      // Smooth cubic ease-out camera glide between room overview & macro fixtures!
      const g = glideRef.current;
      if (g.active) {
        g.t = Math.min(1, g.t + dt * 1.65);
        const ease = 1 - Math.pow(1 - g.t, 3);
        camera.position.lerpVectors(g.startPos, g.endPos, ease);
        controls.target.lerpVectors(g.startTarget, g.endTarget, ease);
        if (g.t >= 1) g.active = false;
      }
      controls.update();

      // Drain queued 3D tool animations
      while (toolAnimQueueRef.current.length > 0) {
        const req = toolAnimQueueRef.current.shift()!;
        tools.playToolAction(req);
      }

      // Show 3D digital multimeter if triggered
      if (multimeterTriggerRef.current) {
        const mt = multimeterTriggerRef.current;
        multimeterTriggerRef.current = null;
        tools.showMultimeterReadout(mt.pos, mt.val, mt.mode, mt.danger);
      }

      // Drain electric spark positions
      while (sparkPosQueueRef.current.length > 0) {
        const sp = sparkPosQueueRef.current.shift()!;
        // Convert meters back to ElectricEffectsManager local scale (1 / 0.035)
        effects.emitSparks([sp[0] / 0.035, sp[1] / 0.035, sp[2] / 0.035], 1.1);
      }

      const st = simStateRef.current;
      room.update(st, dt, timeSec);
      appliances.update(st, dt, timeSec);
      socketSwitch.update(st, dt, timeSec);
      junction.update(st, dt, timeSec);
      panel.update(st, dt, timeSec);
      tools.update(dt, timeSec);
      effects.update(dt);

      // Update pulsing 3D Guidance Ring on the exact active step target!
      const tid = propsRef.current.activeTargetHitId;
      if (tid) {
        const tp = resolveTargetPos(tid);
        if (tp) {
          targetRing.visible = true;
          targetRing.position.copy(tp);
          targetRing.lookAt(camera.position);
          const distToCam = camera.position.distanceTo(tp);
          const s = THREE.MathUtils.clamp(distToCam * 0.125, 0.055, 0.22);
          targetRing.scale.setScalar(s / 0.085);
          targetRingMat.uniforms.uTime.value = timeSec;
        } else {
          targetRing.visible = false;
        }
      } else {
        targetRing.visible = false;
      }

      // Prevent unused lint warning on ROOM_ANCHORS
      void ROOM_ANCHORS;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envTex.dispose();
      renderer.dispose();
      if (dom.parentElement === container) container.removeChild(dom);
      sceneRef.current = null;
    };
  }, [simStateRef, toolAnimQueueRef, multimeterTriggerRef, sparkPosQueueRef]);

  // Trigger smooth camera glide whenever focus changes
  useEffect(() => {
    sceneRef.current?.startGlide(cameraFocus, false);
  }, [cameraFocus, cameraFocusNonce]);

  return <div className="viewport-3d" ref={containerRef} />;
};
