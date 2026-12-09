import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getComponentTerminals } from '../sim/componentDefs';
import { tKey } from '../sim/circuitEngine';
import type {
  LessonDef,
  SimulationSnapshot,
  SparkEvent,
  ToolMode,
  WireConnection,
} from '../sim/types';
import {
  buildComponent3D,
  buildDinRail3D,
  buildJunctionBox3D,
  buildPanelEnclosure3D,
  buildPhaseProbe3D,
  type BuiltComponent3D,
  type TerminalVisual,
} from '../three/componentModels';
import { getWorkbenchBoardTextures } from '../three/proceduralTextures';
import {
  buildWire3D,
  ElectricEffectsManager,
  type BuiltWire3D,
} from '../three/wireMeshBuilder';

export interface Workbench3DProps {
  lesson: LessonDef;
  wires: WireConnection[];
  snapshotRef: React.MutableRefObject<SimulationSnapshot | null>;
  toolMode: ToolMode;
  showFlow: boolean;
  xrayMode: boolean;
  showGuides: boolean;
  cameraResetTrigger: number;
  sparkQueueRef: React.MutableRefObject<SparkEvent[]>;
  onToggleComponent: (compId: string) => void;
  onPressRcdTest: (compId: string) => void;
  onToggleAppliance: (compId: string) => void;
  onConnectTerminals: (fromCompId: string, fromTermId: string, toCompId: string, toTermId: string) => void;
  onRemoveWire: (wireId: string) => void;
  onProbeTerminal: (compId: string, termId: string, isLive: boolean, voltage: number) => void;
}

interface FloatingTooltip {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  badge?: 'live' | 'neutral' | 'pe' | 'off' | 'cut';
}

export const Workbench3D: React.FC<Workbench3DProps> = ({
  lesson,
  wires,
  snapshotRef,
  toolMode,
  showFlow,
  xrayMode,
  showGuides,
  cameraResetTrigger,
  sparkQueueRef,
  onToggleComponent,
  onPressRcdTest,
  onToggleAppliance,
  onConnectTerminals,
  onRemoveWire,
  onProbeTerminal,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tooltip, setTooltip] = useState<FloatingTooltip | null>(null);
  const [selectedTerm, setSelectedTerm] = useState<{ compId: string; termId: string; label: string } | null>(null);

  // Keep fresh props accessible inside animation/event closures without tearing down WebGL!
  const propsRef = useRef({
    lesson,
    wires,
    toolMode,
    showFlow,
    xrayMode,
    showGuides,
    onToggleComponent,
    onPressRcdTest,
    onToggleAppliance,
    onConnectTerminals,
    onRemoveWire,
    onProbeTerminal,
  });
  propsRef.current = {
    lesson,
    wires,
    toolMode,
    showFlow,
    xrayMode,
    showGuides,
    onToggleComponent,
    onPressRcdTest,
    onToggleAppliance,
    onConnectTerminals,
    onRemoveWire,
    onProbeTerminal,
  };

  const selectedTermRef = useRef<{ compId: string; termId: string } | null>(null);

  // Scene refs for rebuilding lesson / wires cleanly
  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    lessonGroup: THREE.Group;
    wiresGroup: THREE.Group;
    builtComponents: Map<string, BuiltComponent3D>;
    builtWires: Map<string, BuiltWire3D>;
    allTerminals: Map<string, TerminalVisual>;
    effects: ElectricEffectsManager;
    probe: ReturnType<typeof buildPhaseProbe3D>;
    probedTermKey: string | null;
    hoveredTermKey: string | null;
    hoveredWireId: string | null;
    previewLine: THREE.Line;
    fitCamera: (l: LessonDef) => void;
  } | null>(null);

  // Cancel active wire start if tool changes
  useEffect(() => {
    if (toolMode !== 'wire') {
      selectedTermRef.current = null;
      setSelectedTerm(null);
    }
    if (toolMode !== 'probe' && sceneCtxRef.current) {
      sceneCtxRef.current.probe.group.visible = false;
      sceneCtxRef.current.probedTermKey = null;
    }
  }, [toolMode]);

  // 1) Initialize Three.js renderer, studio lighting, PMREM RoomEnvironment & RAF loop ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1B2028');
    scene.fog = new THREE.Fog('#1B2028', 180, 420);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isMobile = window.innerWidth <= 900;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Physical studio Image-Based Lighting (gives realistic metallic reflections & plastic speculars!)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.5,
      520
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.85;
    controls.minDistance = 14;
    controls.maxDistance = 105;
    controls.minAzimuthAngle = -Math.PI * 0.42;
    controls.maxAzimuthAngle = Math.PI * 0.42;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.76;

    // 3-Point Industrial Studio Lighting
    const hemi = new THREE.HemisphereLight('#DCE8F7', '#1D222B', 0.48);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF5E6', 1.85);
    keyLight.position.set(16, 28, 42);
    keyLight.castShadow = true;
    const shadowRes = isMobile ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    keyLight.shadow.camera.left = -40;
    keyLight.shadow.camera.right = 40;
    keyLight.shadow.camera.top = 30;
    keyLight.shadow.camera.bottom = -30;
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.bias = -0.00045;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#8EBCEB', 0.68);
    fillLight.position.set(-28, -6, 26);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFD8A8', 0.42);
    rimLight.position.set(0, 26, -18);
    scene.add(rimLight);

    const lessonGroup = new THREE.Group();
    const wiresGroup = new THREE.Group();
    scene.add(lessonGroup);
    scene.add(wiresGroup);

    const effects = new ElectricEffectsManager();
    scene.add(effects.group);

    const probe = buildPhaseProbe3D();
    scene.add(probe.group);

    // Live drag preview line when wiring
    const previewGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const previewMat = new THREE.LineDashedMaterial({
      color: '#F59E0B',
      dashSize: 0.9,
      gapSize: 0.45,
    });
    const previewLine = new THREE.Line(previewGeo, previewMat);
    previewLine.visible = false;
    scene.add(previewLine);

    const fitCamera = (l: LessonDef) => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const aspect = w / h;
      const [bw, bh] = l.boardSize;
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const tanHalfFov = Math.tan(fovRad / 2);

      const isDesktopWide = w > 900;
      // Compute unobstructed safe-area fraction (left rail + right drawer on desktop; top+bottom dock on mobile)
      const usableWidthFrac = isDesktopWide ? Math.max(0.5, (w - 460) / w) : 0.92;
      const usableHeightFrac = isDesktopWide ? 0.84 : 0.66;

      const distForHeight = (bh * 0.56) / (tanHalfFov * usableHeightFrac);
      const distForWidth = (bw * 0.54) / (tanHalfFov * aspect * usableWidthFrac);
      const dist = Math.min(280, Math.max(l.cameraPos[2] * 0.88, distForHeight, distForWidth));

      // Shift camera target right on desktop so the board visually centers inside the unobstructed canvas between left rail (86px) & right drawer (360px)
      const visWidthAtTarget = 2 * dist * tanHalfFov * aspect;
      const desktopPxOffset = isDesktopWide ? (360 - 86) / 2 : 0; // +137px right panel bias -> move camera right so board sits left of right panel
      const worldXShift = isDesktopWide ? (desktopPxOffset / w) * visWidthAtTarget : 0;
      const worldYShift = !isDesktopWide ? -bh * 0.04 : 0;

      camera.position.set(
        l.cameraTarget[0] + worldXShift,
        l.cameraPos[1] + worldYShift + 1.2,
        dist
      );
      controls.target.set(
        l.cameraTarget[0] + worldXShift,
        l.cameraTarget[1] + worldYShift,
        l.cameraTarget[2]
      );
      controls.maxDistance = Math.max(115, dist * 1.45);
      controls.update();
    };

    const ctx = {
      scene,
      camera,
      controls,
      lessonGroup,
      wiresGroup,
      builtComponents: new Map<string, BuiltComponent3D>(),
      builtWires: new Map<string, BuiltWire3D>(),
      allTerminals: new Map<string, TerminalVisual>(),
      effects,
      probe,
      probedTermKey: null as string | null,
      hoveredTermKey: null as string | null,
      hoveredWireId: null as string | null,
      previewLine,
      fitCamera,
    };
    sceneCtxRef.current = ctx;

    // Raycaster & pointer tap-vs-drag logic (works identically for mouse & Android touch!)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -3.5);
    const planeHit = new THREE.Vector3();

    let pointerDownPos = { x: 0, y: 0, time: 0 };
    let isPointerDown = false;

    const getPointerNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      return { localX: e.clientX - rect.left, localY: e.clientY - rect.top };
    };

    const getInteractiveTargets = (): THREE.Object3D[] => {
      const mode = propsRef.current.toolMode;
      const list: THREE.Object3D[] = [];
      if (mode === 'cut') {
        for (const bw of ctx.builtWires.values()) list.push(bw.hitMesh);
        return list;
      }
      if (mode === 'wire' || mode === 'probe') {
        for (const tv of ctx.allTerminals.values()) list.push(tv.hitMesh);
        return list;
      }
      // interact mode: toggles, test buttons, appliance pods, AND terminals (for quick status info)
      for (const bc of ctx.builtComponents.values()) {
        for (const m of bc.interactiveMeshes) list.push(m);
      }
      return list;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return; // Hover only for mouse/pen
      const { localX, localY } = getPointerNdc(e);
      raycaster.setFromCamera(ndc, camera);
      const targets = getInteractiveTargets();
      const hits = raycaster.intersectObjects(targets, false);

      // Update live wire preview line if a start terminal is selected
      if (propsRef.current.toolMode === 'wire' && selectedTermRef.current) {
        const startTv = ctx.allTerminals.get(
          tKey(selectedTermRef.current.compId, selectedTermRef.current.termId)
        );
        if (startTv && raycaster.ray.intersectPlane(boardPlane, planeHit)) {
          const posAttr = previewLine.geometry.attributes.position as THREE.BufferAttribute;
          posAttr.setXYZ(0, startTv.worldPos.x, startTv.worldPos.y, startTv.worldPos.z + 0.5);
          posAttr.setXYZ(1, planeHit.x, planeHit.y, planeHit.z);
          posAttr.needsUpdate = true;
          previewLine.computeLineDistances();
          previewLine.visible = true;
        }
      } else {
        previewLine.visible = false;
      }

      if (hits.length === 0) {
        ctx.hoveredTermKey = null;
        ctx.hoveredWireId = null;
        renderer.domElement.style.cursor = 'grab';
        setTooltip(null);
        return;
      }

      const ud = hits[0].object.userData;
      renderer.domElement.style.cursor = 'pointer';

      if (ud.interactiveType === 'wire') {
        ctx.hoveredWireId = ud.wireId;
        ctx.hoveredTermKey = null;
        setTooltip({
          x: localX,
          y: localY,
          title: 'Удалить провод',
          subtitle: 'Нажмите, чтобы отсоединить',
          badge: 'cut',
        });
      } else if (ud.interactiveType === 'terminal') {
        const key = tKey(ud.compId, ud.termId);
        ctx.hoveredTermKey = key;
        ctx.hoveredWireId = null;
        const comp = propsRef.current.lesson.components.find((c) => c.id === ud.compId);
        const tDef = comp ? getComponentTerminals(comp).find((t) => t.id === ud.termId) : null;
        const snap = snapshotRef.current;
        const tState = snap?.terminals[key];

        // Live phase probe hover preview on desktop!
        if (propsRef.current.toolMode === 'probe') {
          const tv = ctx.allTerminals.get(key);
          if (tv) {
            ctx.probedTermKey = key;
            probe.group.position.copy(tv.worldPos);
            probe.group.visible = true;
          }
          const isLive = !!tState?.hasPhase;
          setTooltip({
            x: localX,
            y: localY,
            title: isLive ? `ФАЗА ${Math.round(snap?.supplyVoltage ?? 230)} В` : '0 В — Нет фазы',
            subtitle: tDef?.label ?? ud.termId,
            badge: isLive ? 'live' : tState?.hasPE ? 'pe' : tState?.hasNeutral ? 'neutral' : 'off',
          });
        } else {
          const voltText = tState?.hasPhase
            ? `Под фазой ${Math.round(snap?.supplyVoltage ?? 230)} В`
            : tState?.hasPE
              ? 'Заземление PE (0 В)'
              : tState?.hasNeutral
                ? 'Рабочий Ноль N (0 В)'
                : 'Обесточено';
          setTooltip({
            x: localX,
            y: localY,
            title: tDef?.label ?? ud.termId,
            subtitle:
              propsRef.current.toolMode === 'wire'
                ? selectedTermRef.current
                  ? 'Нажмите, чтобы завершить провод'
                  : 'Нажмите, чтобы начать провод'
                : voltText,
            badge: tState?.hasPhase ? 'live' : tState?.hasPE ? 'pe' : tState?.hasNeutral ? 'neutral' : 'off',
          });
        }
      } else if (ud.interactiveType === 'toggle') {
        ctx.hoveredTermKey = null;
        ctx.hoveredWireId = null;
        const comp = propsRef.current.lesson.components.find((c) => c.id === ud.compId);
        setTooltip({
          x: localX,
          y: localY,
          title: comp?.label ?? 'Переключатель',
          subtitle: 'Нажмите, чтобы переключить',
        });
      } else if (ud.interactiveType === 'testButton') {
        ctx.hoveredTermKey = null;
        ctx.hoveredWireId = null;
        setTooltip({
          x: localX,
          y: localY,
          title: 'Кнопка «ТЕСТ» УЗО',
          subtitle: 'Создаёт тестовую утечку внутри УЗО',
        });
      } else if (ud.interactiveType === 'applianceToggle') {
        ctx.hoveredTermKey = null;
        ctx.hoveredWireId = null;
        setTooltip({
          x: localX,
          y: localY,
          title: 'Прибор в розетке',
          subtitle: 'Нажмите, чтобы включить / выключить нагрузку',
        });
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isPointerDown = true;
      pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      const elapsed = performance.now() - pointerDownPos.time;
      // Ignore orbit/pan drags!
      if (dist > 10 || elapsed > 500) return;

      const { localX, localY } = getPointerNdc(e);
      raycaster.setFromCamera(ndc, camera);
      const targets = getInteractiveTargets();
      const hits = raycaster.intersectObjects(targets, false);

      if (hits.length === 0) {
        if (selectedTermRef.current) {
          selectedTermRef.current = null;
          setSelectedTerm(null);
          previewLine.visible = false;
        }
        if (e.pointerType === 'touch') setTooltip(null);
        return;
      }

      const ud = hits[0].object.userData;
      const mode = propsRef.current.toolMode;

      if (mode === 'cut' && ud.interactiveType === 'wire') {
        propsRef.current.onRemoveWire(ud.wireId);
        setTooltip(null);
        return;
      }

      if (mode === 'wire' && ud.interactiveType === 'terminal') {
        const comp = propsRef.current.lesson.components.find((c) => c.id === ud.compId);
        const tDef = comp ? getComponentTerminals(comp).find((t) => t.id === ud.termId) : null;
        if (!selectedTermRef.current) {
          selectedTermRef.current = { compId: ud.compId, termId: ud.termId };
          setSelectedTerm({
            compId: ud.compId,
            termId: ud.termId,
            label: tDef?.label ?? ud.termId,
          });
        } else if (
          selectedTermRef.current.compId === ud.compId &&
          selectedTermRef.current.termId === ud.termId
        ) {
          selectedTermRef.current = null;
          setSelectedTerm(null);
          previewLine.visible = false;
        } else {
          propsRef.current.onConnectTerminals(
            selectedTermRef.current.compId,
            selectedTermRef.current.termId,
            ud.compId,
            ud.termId
          );
          selectedTermRef.current = null;
          setSelectedTerm(null);
          previewLine.visible = false;
        }
        return;
      }

      if (mode === 'probe' && ud.interactiveType === 'terminal') {
        const key = tKey(ud.compId, ud.termId);
        const tv = ctx.allTerminals.get(key);
        const snap = snapshotRef.current;
        const tState = snap?.terminals[key];
        const isLive = !!tState?.hasPhase;
        const v = isLive ? Math.round(snap?.supplyVoltage ?? 230) : 0;

        if (tv) {
          ctx.probedTermKey = key;
          probe.group.position.copy(tv.worldPos);
          probe.group.visible = true;
        }
        propsRef.current.onProbeTerminal(ud.compId, ud.termId, isLive, v);

        const comp = propsRef.current.lesson.components.find((c) => c.id === ud.compId);
        const tDef = comp ? getComponentTerminals(comp).find((t) => t.id === ud.termId) : null;
        setTooltip({
          x: localX,
          y: localY,
          title: isLive ? `ФАЗА ${v} В!` : '0 В — Нет фазы',
          subtitle: tDef?.label ?? ud.termId,
          badge: isLive ? 'live' : tState?.hasPE ? 'pe' : tState?.hasNeutral ? 'neutral' : 'off',
        });
        return;
      }

      // Interact mode actions
      if (ud.interactiveType === 'toggle') {
        propsRef.current.onToggleComponent(ud.compId);
      } else if (ud.interactiveType === 'testButton') {
        propsRef.current.onPressRcdTest(ud.compId);
      } else if (ud.interactiveType === 'applianceToggle') {
        propsRef.current.onToggleAppliance(ud.compId);
      } else if (ud.interactiveType === 'terminal') {
        const key = tKey(ud.compId, ud.termId);
        const snap = snapshotRef.current;
        const tState = snap?.terminals[key];
        const comp = propsRef.current.lesson.components.find((c) => c.id === ud.compId);
        const tDef = comp ? getComponentTerminals(comp).find((t) => t.id === ud.termId) : null;
        setTooltip({
          x: localX,
          y: localY,
          title: tDef?.label ?? ud.termId,
          subtitle: tState?.hasPhase
            ? `Под напряжением ${Math.round(snap?.supplyVoltage ?? 230)} В`
            : tState?.hasPE
              ? 'Заземление PE (0 В)'
              : tState?.hasNeutral
                ? 'Рабочий Ноль N (0 В)'
                : 'Обесточено',
          badge: tState?.hasPhase ? 'live' : tState?.hasPE ? 'pe' : tState?.hasNeutral ? 'neutral' : 'off',
        });
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointerup', handlePointerUp);

    // Resize observer — auto-refit camera when viewport aspect/breakpoint changes (e.g. rotating Android!)
    let lastAspect = (container.clientWidth || 1) / Math.max(1, container.clientHeight || 1);
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const nextAspect = w / h;
      camera.aspect = nextAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (Math.abs(nextAspect - lastAspect) > 0.12) {
        lastAspect = nextAspect;
        fitCamera(propsRef.current.lesson);
      }
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Animation Loop
    let rafId = 0;
    let lastTime = performance.now();
    let smokeAccum = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;

      controls.update();

      // Drain spark queue emitted by physics simulation
      while (sparkQueueRef.current.length > 0) {
        const sp = sparkQueueRef.current.shift()!;
        effects.emitSparks(sp.position, sp.intensity);
      }

      const snap = snapshotRef.current;
      const { showFlow: flowOn, xrayMode: xray, toolMode: mode, showGuides: guides, wires: curWires, lesson: curLesson } =
        propsRef.current;

      // Determine connected terminal IDs per component (for animated WAGO levers!)
      const connectedByComp = new Map<string, Set<string>>();
      for (const w of curWires) {
        if (!connectedByComp.has(w.fromCompId)) connectedByComp.set(w.fromCompId, new Set());
        if (!connectedByComp.has(w.toCompId)) connectedByComp.set(w.toCompId, new Set());
        connectedByComp.get(w.fromCompId)!.add(w.fromTermId);
        connectedByComp.get(w.toCompId)!.add(w.toTermId);
      }

      // Compute next guided wire terminals (first solution wire not yet wired)
      const guidedKeys = new Set<string>();
      if (guides && curLesson.solutionWires.length > 0) {
        for (const sol of curLesson.solutionWires) {
          const exists = curWires.some(
            (w) =>
              (w.fromCompId === sol.fromCompId &&
                w.fromTermId === sol.fromTermId &&
                w.toCompId === sol.toCompId &&
                w.toTermId === sol.toTermId) ||
              (w.fromCompId === sol.toCompId &&
                w.fromTermId === sol.toTermId &&
                w.toCompId === sol.fromCompId &&
                w.toTermId === sol.fromTermId)
          );
          if (!exists) {
            guidedKeys.add(tKey(sol.fromCompId, sol.fromTermId));
            guidedKeys.add(tKey(sol.toCompId, sol.toTermId));
            break; // Highlight one clear next step at a time!
          }
        }
      }

      // Update 3D hardware models
      if (snap) {
        for (const [id, bc] of ctx.builtComponents) {
          const st = snap.components[id];
          if (st) {
            bc.update(st, dt, timeSec, xray, connectedByComp.get(id) ?? new Set());
          }
        }

        // Update 3D wires & emit subtle smoke from overheated cables!
        smokeAccum += dt;
        const shouldSmoke = smokeAccum > 0.14;
        if (shouldSmoke) smokeAccum = 0;

        for (const [wid, bw] of ctx.builtWires) {
          const ws = snap.wires[wid];
          bw.update(ws, timeSec, flowOn);

          // Highlight wire bright red when hovering with Cut tool
          if (mode === 'cut' && ctx.hoveredWireId === wid) {
            bw.insulationMat.emissive.set('#EF4444');
            bw.insulationMat.emissiveIntensity = 0.85;
          }

          if (shouldSmoke && ws?.isOverheated) {
            const pt = bw.curve.getPoint(0.2 + Math.random() * 0.6);
            effects.emitSmokePuff(pt);
          }
        }

        // Update terminal indicator rings (hover, active wire start, guided step hint)
        const activeStartKey = selectedTermRef.current
          ? tKey(selectedTermRef.current.compId, selectedTermRef.current.termId)
          : null;

        for (const [k, tv] of ctx.allTerminals) {
          tv.ringMat.uniforms.uTime.value = timeSec;
          if (k === activeStartKey) {
            tv.ringMat.uniforms.uColor.value.set('#22C55E');
            tv.ringMat.uniforms.uOpacity.value = 1.0;
            tv.ringMat.uniforms.uPulseSpeed.value = 6.0;
          } else if (k === ctx.hoveredTermKey) {
            tv.ringMat.uniforms.uColor.value.set(mode === 'probe' ? '#38BDF8' : '#F59E0B');
            tv.ringMat.uniforms.uOpacity.value = 0.95;
            tv.ringMat.uniforms.uPulseSpeed.value = 4.0;
          } else if (guidedKeys.has(k) && (mode === 'wire' || guides)) {
            tv.ringMat.uniforms.uColor.value.set('#F59E0B');
            tv.ringMat.uniforms.uOpacity.value = 0.78;
            tv.ringMat.uniforms.uPulseSpeed.value = 4.5;
          } else if (mode === 'wire') {
            tv.ringMat.uniforms.uColor.value.set('#94A3B8');
            tv.ringMat.uniforms.uOpacity.value = 0.28;
            tv.ringMat.uniforms.uPulseSpeed.value = 1.5;
          } else {
            tv.ringMat.uniforms.uOpacity.value = 0.0;
          }
        }

        // Update 3D phase tester screwdriver neon bulb!
        if (probe.group.visible && ctx.probedTermKey) {
          const tSt = snap.terminals[ctx.probedTermKey];
          probe.setLit(!!tSt?.hasPhase, timeSec);
        }
      }

      effects.update(dt);
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      envTex.dispose();
      renderer.dispose();
      if (domEl.parentElement === container) {
        container.removeChild(domEl);
      }
      sceneCtxRef.current = null;
    };
  }, [snapshotRef, sparkQueueRef]);

  // 2) Rebuild workbench & 3D components whenever lesson changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // Dispose old lesson hardware
    for (const bc of ctx.builtComponents.values()) bc.dispose();
    ctx.builtComponents.clear();
    ctx.allTerminals.clear();
    ctx.lessonGroup.clear();
    ctx.probe.group.visible = false;
    ctx.probedTermKey = null;
    selectedTermRef.current = null;
    setSelectedTerm(null);
    setTooltip(null);

    const [bw, bh] = lesson.boardSize;

    // 1) Anodized technical mounting panel with micro-pebble & etched cm grid!
    const { map: boardMap, bump: boardBump } = getWorkbenchBoardTextures();
    boardMap.repeat.set(bw / 28, bh / 28);
    boardMap.wrapS = THREE.RepeatWrapping;
    boardMap.wrapT = THREE.RepeatWrapping;
    boardBump.repeat.set(bw / 28, bh / 28);
    boardBump.wrapS = THREE.RepeatWrapping;
    boardBump.wrapT = THREE.RepeatWrapping;

    const boardMat = new THREE.MeshStandardMaterial({
      map: boardMap,
      bumpMap: boardBump,
      bumpScale: 0.04,
      roughness: 0.62,
      metalness: 0.18,
    });
    const board = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, 1.5, 3, 0.32), boardMat);
    board.position.set(0, 0, -0.78);
    board.receiveShadow = true;
    board.castShadow = true;
    ctx.lessonGroup.add(board);

    // Brushed aluminum perimeter frame bezel
    const railMat = new THREE.MeshStandardMaterial({
      color: '#6C7786',
      metalness: 0.8,
      roughness: 0.32,
    });
    const frameThick = 0.75;
    const topF = new THREE.Mesh(new RoundedBoxGeometry(bw + 1.2, frameThick, 1.9, 2, 0.15), railMat);
    topF.position.set(0, bh / 2 + 0.25, -0.65);
    ctx.lessonGroup.add(topF);
    const botF = new THREE.Mesh(new RoundedBoxGeometry(bw + 1.2, frameThick, 1.9, 2, 0.15), railMat);
    botF.position.set(0, -bh / 2 - 0.25, -0.65);
    ctx.lessonGroup.add(botF);
    const leftF = new THREE.Mesh(new RoundedBoxGeometry(frameThick, bh + 1.2, 1.9, 2, 0.15), railMat);
    leftF.position.set(-bw / 2 - 0.25, 0, -0.65);
    ctx.lessonGroup.add(leftF);
    const rightF = new THREE.Mesh(new RoundedBoxGeometry(frameThick, bh + 1.2, 1.9, 2, 0.15), railMat);
    rightF.position.set(bw / 2 + 0.25, 0, -0.65);
    ctx.lessonGroup.add(rightF);

    // Studio workbench table slab underneath the vertical test-stand
    const deskMat = new THREE.MeshStandardMaterial({
      color: '#222832',
      roughness: 0.75,
      metalness: 0.12,
    });
    const desk = new THREE.Mesh(new RoundedBoxGeometry(bw + 24, 1.8, 28, 2, 0.2), deskMat);
    desk.position.set(0, -bh / 2 - 1.5, 9.5);
    desk.receiveShadow = true;
    ctx.lessonGroup.add(desk);

    // Optional Panel Enclosure (Lesson 7)
    if (lesson.panelEnclosure) {
      const pe = lesson.panelEnclosure;
      ctx.lessonGroup.add(buildPanelEnclosure3D(pe.x, pe.y, pe.w, pe.h, pe.label));
    }

    // Optional Junction Boxes (Lesson 4)
    if (lesson.junctionBoxes) {
      for (const jb of lesson.junctionBoxes) {
        ctx.lessonGroup.add(buildJunctionBox3D(jb.x, jb.y, jb.w, jb.h, jb.label));
      }
    }

    // Galvanized TS-35 DIN Rails
    for (const rail of lesson.dinRails) {
      ctx.lessonGroup.add(buildDinRail3D(rail.x, rail.y, rail.length));
    }

    // Build all lesson 3D electrical components
    for (const comp of lesson.components) {
      const built = buildComponent3D(comp);
      ctx.lessonGroup.add(built.group);
      ctx.builtComponents.set(comp.id, built);
      for (const tv of built.terminals) {
        ctx.allTerminals.set(tv.key, tv);
      }
    }

    ctx.fitCamera(lesson);
  }, [lesson]);

  // 3) Reset camera when user clicks "Сброс вида"
  useEffect(() => {
    if (cameraResetTrigger > 0 && sceneCtxRef.current) {
      sceneCtxRef.current.fitCamera(lesson);
    }
  }, [cameraResetTrigger, lesson]);

  // 4) Sync 3D wire meshes whenever wires array changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // Remove stale wires
    const nextIds = new Set(wires.map((w) => w.id));
    for (const [id, bw] of ctx.builtWires) {
      // Rebuild also if crossSection or role changed
      const match = wires.find((w) => w.id === id);
      if (!match || match.crossSection !== bw.wire.crossSection || match.role !== bw.wire.role) {
        ctx.wiresGroup.remove(bw.group);
        bw.dispose();
        ctx.builtWires.delete(id);
      }
    }

    // Add new wires
    for (const w of wires) {
      if (!nextIds.has(w.id) || ctx.builtWires.has(w.id)) continue;
      const built = buildWire3D(lesson.components, w);
      if (built) {
        ctx.wiresGroup.add(built.group);
        ctx.builtWires.set(w.id, built);
      }
    }
  }, [wires, lesson]);

  return (
    <div className="workbench-canvas-wrap" ref={containerRef}>
      {/* Active Wire Start Banner (especially helpful on Android touch!) */}
      {toolMode === 'wire' && selectedTerm && (
        <div className="wire-connecting-pill">
          <span>
            Провод от <strong>{selectedTerm.label}</strong> — выберите вторую клемму
          </span>
          <button
            type="button"
            className="pill-cancel-btn"
            onClick={() => {
              selectedTermRef.current = null;
              setSelectedTerm(null);
              if (sceneCtxRef.current) sceneCtxRef.current.previewLine.visible = false;
            }}
          >
            Отмена
          </button>
        </div>
      )}

      {/* Floating Contextual Terminal / Probe Readout Tooltip */}
      {tooltip && (
        <div
          className={`canvas-tooltip ${tooltip.badge ? `badge-${tooltip.badge}` : ''}`}
          style={{
            left: Math.min(window.innerWidth - 230, Math.max(12, tooltip.x + 16)),
            top: Math.max(64, tooltip.y - 54),
          }}
        >
          <div className="canvas-tooltip-title">{tooltip.title}</div>
          <div className="canvas-tooltip-sub">{tooltip.subtitle}</div>
        </div>
      )}
    </div>
  );
};
