import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  Flame,
  Gauge,
  Hand,
  Home,
  Info,
  Play,
  RotateCcw,
  Scissors,
  ShieldAlert,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { soundFx } from './audio/soundFx';
import { ApartmentViewport } from './components/ApartmentViewport';
import { MISSIONS } from './sim/v2Missions';
import { tickApartmentPhysics } from './sim/v2Physics';
import type {
  ApartmentSimState,
  CameraFocusId,
  ElectricianTool,
  SimToast,
  ToolAnimRequest,
  WallLayerMode,
} from './sim/v2Types';

const TOOL_CATALOG: { id: ElectricianTool; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'hand', label: 'Рука', short: 'Рука', icon: <Hand size={18} /> },
  { id: 'knife', label: 'Нож с пяткой', short: 'Нож', icon: <Scissors size={18} /> },
  { id: 'stripper', label: 'Стриппер', short: 'Стриппер', icon: <Zap size={18} /> },
  { id: 'crimper', label: 'Пресс НШВИ', short: 'НШВИ', icon: <Wrench size={18} /> },
  { id: 'driver', label: 'Шуруповёрт / Отвёртка', short: 'Отвёртка', icon: <Wrench size={18} /> },
  { id: 'multimeter', label: 'Мультиметр', short: 'Тестер', icon: <Gauge size={18} /> },
];

export default function App() {
  const [missionIdx, setMissionIdx] = useState(0);
  const mission = MISSIONS[missionIdx];

  const simStateRef = useRef<ApartmentSimState>(mission.createInitialState());
  const [uiVersion, setUiVersion] = useState(0);
  const bumpUi = useCallback(() => setUiVersion((v) => v + 1), []);

  const [selectedTool, setSelectedTool] = useState<ElectricianTool>('hand');
  const [cameraFocus, setCameraFocus] = useState<CameraFocusId>(mission.initialFocus);
  const [cameraFocusNonce, setCameraFocusNonce] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toast, setToast] = useState<SimToast | null>(null);
  const [completedMissions, setCompletedMissions] = useState<Set<string>>(() => new Set());

  const toolAnimQueueRef = useRef<ToolAnimRequest[]>([]);
  const multimeterTriggerRef = useRef<{
    pos: [number, number, number];
    val: string;
    mode: string;
    danger: boolean;
  } | null>(null);
  const sparkPosQueueRef = useRef<[number, number, number][]>([]);
  const animIdRef = useRef(1);
  const toastIdRef = useRef(1);

  const showToast = useCallback(
    (severity: SimToast['severity'], title: string, text: string) => {
      setToast({ id: toastIdRef.current++, severity, title, text });
    },
    []
  );

  // Sync audio
  useEffect(() => {
    soundFx.enabled = soundEnabled;
  }, [soundEnabled]);

  // Continuous physics simulation loop (30Hz)
  useEffect(() => {
    let last = performance.now();
    let uiAccum = 0;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;

      const out = tickApartmentPhysics(simStateRef.current, dt);
      if (out.sparkAt) sparkPosQueueRef.current.push(out.sparkAt);
      if (out.playTripSound) {
        soundFx.playBreakerClack(true);
        if (out.sparkAt) soundFx.playElectricZap();
      }
      if (out.events.length > 0) {
        const lastEv = out.events[out.events.length - 1];
        showToast(lastEv.severity, lastEv.title, lastEv.text);
      }

      uiAccum += dt;
      if (uiAccum >= 0.14) {
        uiAccum = 0;
        bumpUi();
      }
    }, 33);

    return () => window.clearInterval(timer);
  }, [bumpUi, showToast]);

  // Determine current active step in the mission
  const state = simStateRef.current;
  const activeStepIndex = useMemo(() => {
    void uiVersion;
    if (mission.steps.length === 0) return -1;
    const idx = mission.steps.findIndex((st) => !st.checkDone(simStateRef.current));
    return idx;
  }, [mission, uiVersion]);

  const activeStep = activeStepIndex >= 0 ? mission.steps[activeStepIndex] : null;
  const missionDone = mission.steps.length > 0 && activeStepIndex === -1;

  // Auto-focus camera & suggest wall layer smoothly whenever step advances!
  const lastStepIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeStep) {
      if (missionDone && !completedMissions.has(mission.id)) {
        setCompletedMissions((prev) => new Set(prev).add(mission.id));
        showToast(
          'success',
          `Задание ${mission.number} выполнено!`,
          'Можно свободно осмотреть результат или перейти к следующему этапу монтажа.'
        );
      }
      return;
    }
    if (activeStep.id !== lastStepIdRef.current) {
      lastStepIdRef.current = activeStep.id;
      setCameraFocus(activeStep.cameraFocus);
      setCameraFocusNonce((n) => n + 1);
      if (activeStep.recommendedWallLayer) {
        simStateRef.current.wallLayer = activeStep.recommendedWallLayer;
      }
    }
  }, [activeStep, missionDone, completedMissions, mission, showToast]);

  // Switch mission cleanly
  const loadMission = useCallback(
    (idx: number) => {
      const next = MISSIONS[idx];
      setMissionIdx(idx);
      simStateRef.current = next.createInitialState();
      lastStepIdRef.current = null;
      const firstTool = next.steps[0]?.requiredTool ?? 'hand';
      setSelectedTool(firstTool);
      setCameraFocus(next.initialFocus);
      setCameraFocusNonce((n) => n + 1);
      setToast(null);
      setMenuOpen(false);
      bumpUi();
    },
    [bumpUi]
  );

  // Set Wall Layer ("Стена" / "Штробы" / "Разрез")
  const setWallLayer = useCallback(
    (layer: WallLayerMode) => {
      simStateRef.current.wallLayer = layer;
      simStateRef.current.explodedAmount = layer === 'xray' ? 0.85 : 0;
      bumpUi();
    },
    [bumpUi]
  );

  // Execute a physical 3D action at hitId with tool!
  const executeAction = useCallback(
    (hitId: string, worldPos: [number, number, number], tool: ElectricianTool) => {
      const s = simStateRef.current;
      const p = s.panel;

      const queueToolAnim = (t: ElectricianTool, dur = 0.55) => {
        toolAnimQueueRef.current.push({
          id: animIdRef.current++,
          tool: t,
          position: worldPos,
          duration: dur,
        });
      };

      // --- 1) PANEL DOOR & BREAKERS ---
      if (hitId === 'panel:door') {
        p.doorOpen = !p.doorOpen;
        soundFx.playSwitchClick(p.doorOpen);
        bumpUi();
        return;
      }
      if (hitId === 'panel:mcbMain') {
        p.mainC40On = !p.mainC40On;
        if (p.mainC40On && p.plastronRemoved && p.pugvConnected && p.panelScrewsTight) {
          p.plastronRemoved = false;
          p.plastronScrewsOut = false;
        }
        soundFx.playBreakerClack(false);
        bumpUi();
        return;
      }
      if (hitId === 'panel:c10Light') {
        p.c10Tripped = null;
        p.c10LightOn = !p.c10LightOn;
        soundFx.playBreakerClack(false);
        bumpUi();
        return;
      }
      if (hitId === 'panel:c16Socket') {
        p.c16SocketTripped = null;
        p.c16ThermalLoad = 0;
        p.c16SocketOn = !p.c16SocketOn;
        soundFx.playBreakerClack(false);
        bumpUi();
        return;
      }
      if (hitId === 'panel:c16Washer') {
        p.c16WasherTripped = null;
        p.c16WasherOn = !p.c16WasherOn;
        soundFx.playBreakerClack(false);
        bumpUi();
        return;
      }
      if (hitId === 'panel:rcdToggle') {
        p.rcdTripped = null;
        p.rcdOn = !p.rcdOn;
        soundFx.playBreakerClack(false);
        bumpUi();
        return;
      }
      if (hitId === 'panel:rcdTest') {
        if (!p.mainC40On || !p.rknClosed || p.rknTripped) {
          showToast('warning', 'Нет питания на УЗО', 'Сначала включи вводной автомат 2P C40.');
          return;
        }
        p.rcdOn = false;
        p.rcdTripped = 'test';
        soundFx.playBreakerClack(true);
        showToast(
          'success',
          'Кнопка «ТЕСТ» сработала!',
          'УЗО мгновенно отрубило линию через встроенную тестовую утечку 35 мА — защита исправна.'
        );
        bumpUi();
        return;
      }

      // --- 2) MULTIMETER MEASUREMENTS ---
      if (hitId === 'panel:testPoint') {
        if (tool !== 'multimeter') {
          showToast('info', 'Возьми «Тестер» (мультиметр)', 'Выбери мультиметр в чемоданчике внизу, чтобы проверить напряжение.');
          return;
        }
        const live = p.mainC40On;
        const val = live ? `${s.supplyVoltage.toFixed(1)}` : '0.0';
        multimeterTriggerRef.current = { pos: worldPos, val, mode: 'V~ AC', danger: live };
        soundFx.playMultimeterBeep(live);
        if (!live) {
          s.checkedDeadAtPanel = true;
          showToast('success', 'Напряжение 0.0 В — безопасно!', 'Щупы подтвердили отсутствие 230 В. Теперь можно спокойно работать.');
        } else {
          showToast('danger', `Осторожно: ${val} В!`, 'Вводной автомат 2P C40 ещё включён — сначала выключи его.');
        }
        bumpUi();
        return;
      }

      if (hitId === 'socket:holes') {
        if (tool === 'multimeter') {
          const live = s.socketHasPower;
          const val = live ? `${s.supplyVoltage.toFixed(1)}` : '0.0';
          multimeterTriggerRef.current = { pos: worldPos, val, mode: 'V~ AC', danger: live };
          soundFx.playMultimeterBeep(live);
          if (live) {
            s.socket.testedVoltage = true;
            showToast('success', `В розетке ровно ${val} В~`, 'Фаза и Ноль на месте, заземление PE подключено — можно втыкать чайник!');
          } else {
            showToast('info', 'В розетке 0.0 В', 'Проверь, включён ли автомат C16 «Розетки» в щитке.');
          }
          bumpUi();
          return;
        }
        // If user clicks finished socket with Hand while kettle unplugged -> plug kettle directly!
        if (tool === 'hand' && s.socket.frameInstalled && !s.appliances.kettlePlugged) {
          s.appliances.kettlePlugged = true;
          soundFx.playSwitchClick(true);
          bumpUi();
          return;
        }
      }

      // --- 3) MISSION 2: REAL SCHUKO SOCKET ASSEMBLY IN Ø68mm BOX ---
      const checkSocketSafe = () => {
        if (p.mainC40On && p.c16SocketOn && !p.c16SocketTripped && !p.rcdTripped && !p.rknTripped) {
          sparkPosQueueRef.current.push(worldPos);
          soundFx.playElectricZap();
          showToast(
            'danger',
            'Стой! Линия под напряжением 230 В!',
            'Перед работой с проводами всегда выключай автомат C16 в щитке!'
          );
          return false;
        }
        return true;
      };

      if (hitId === 'socket:cableJacket') {
        if (tool !== 'knife') {
          showToast('info', 'Возьми «Нож с пяткой»', 'Для снятия чёрной внешней оболочки ВВГнг-LS нужен кабельный нож с пяткой.');
          return;
        }
        if (!checkSocketSafe()) return;
        queueToolAnim('knife', 0.55);
        soundFx.playKnifeSlice();
        s.socket.jacketStripped = true;
        bumpUi();
        return;
      }

      if (hitId === 'socket:cableCores') {
        if (tool !== 'stripper') {
          showToast('info', 'Возьми «Стриппер»', 'Зачисти концы трёх жил на 12 мм стриппером, чтобы не надрезать медь.');
          return;
        }
        if (!checkSocketSafe()) return;
        queueToolAnim('stripper', 0.55);
        soundFx.playStripperSnip();
        s.socket.coresStripped = true;
        bumpUi();
        return;
      }

      if (hitId === 'socket:mechanism') {
        if (!s.socket.coresStripped) {
          showToast('info', 'Сначала зачисти жилы', 'Зачисти концы кабеля стриппером, прежде чем вставлять их в клеммы.');
          return;
        }
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Вставь зачищенные медные жилы L, PE и N в задние клеммы механизма.');
          return;
        }
        soundFx.playSwitchClick(true);
        s.socket.wiresInserted = true;
        bumpUi();
        return;
      }

      if (hitId === 'socket:clampScrews') {
        if (tool !== 'driver') {
          showToast('info', 'Возьми «Отвёртку / Шуруповёрт»', 'Затяни три латунных винта клемм, чтобы зажать медные жилы.');
          return;
        }
        queueToolAnim('driver', 0.6);
        soundFx.playScrewdriverWhir();
        s.socket.clampScrewsTight = true;
        bumpUi();
        return;
      }

      if (hitId === 'socket:mountScrews') {
        if (tool !== 'driver') {
          showToast('info', 'Возьми «Отвёртку / Шуруповёрт»', 'Закрепи металлический суппорт розетки винтами в синем подрозетнике.');
          return;
        }
        queueToolAnim('driver', 0.6);
        soundFx.playScrewdriverWhir();
        s.socket.mechanismMounted = true;
        bumpUi();
        return;
      }

      if (hitId === 'socket:frameSlot') {
        if (!s.socket.mechanismMounted) return;
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Надень белую декоративную рамку и центральную накладку розетки.');
          return;
        }
        soundFx.playSwitchClick(true);
        s.socket.frameInstalled = true;
        bumpUi();
        return;
      }

      // --- 4) APPLIANCES: REAL SCHUKO PLUG, KETTLE & WASHING MACHINE ---
      if (hitId === 'kettle:plug') {
        if (!s.socket.frameInstalled) {
          showToast('info', 'Сначала закончи сборку розетки', 'Надень рамку и подай питание, потом втыкай вилку.');
          return;
        }
        s.appliances.kettlePlugged = !s.appliances.kettlePlugged;
        soundFx.playSwitchClick(s.appliances.kettlePlugged);
        bumpUi();
        return;
      }

      if (hitId === 'kettle:button') {
        s.appliances.kettleOn = !s.appliances.kettleOn;
        soundFx.playSwitchClick(s.appliances.kettleOn);
        if (s.appliances.kettleOn && !s.socketHasPower) {
          showToast('info', 'Чайник не греет — нет 230 В', 'Проверь вилку в розетке и автомат C16 в щитке.');
        }
        bumpUi();
        return;
      }

      if (hitId === 'washer:button') {
        s.appliances.washerOn = !s.appliances.washerOn;
        soundFx.playSwitchClick(s.appliances.washerOn);
        bumpUi();
        return;
      }

      // --- 5) MISSION 3: JUNCTION BOX Ø85mm, WAGO 221 & WALL SWITCH ---
      if (hitId === 'junction:lid') {
        s.junction.boxLidRemoved = !s.junction.boxLidRemoved;
        soundFx.playSwitchClick(true);
        bumpUi();
        return;
      }

      if (hitId === 'junction:wires') {
        if (tool !== 'stripper') {
          showToast('info', 'Возьми «Стриппер»', 'Для WAGO 221 жилы 1.5 мм² зачищаются ровно на 11 мм.');
          return;
        }
        queueToolAnim('stripper', 0.55);
        soundFx.playStripperSnip();
        s.junction.cablesStripped11mm = true;
        bumpUi();
        return;
      }

      if (hitId === 'junction:wagos') {
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Вставь зачищенные жилы в 3 клеммника WAGO 221.');
          return;
        }
        soundFx.playSwitchClick(true);
        s.junction.wagoInserted = true;
        bumpUi();
        return;
      }

      if (hitId === 'junction:levers') {
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Защёлкни оранжевые рычажки на клеммах WAGO 221.');
          return;
        }
        soundFx.playBreakerClack(false);
        s.junction.wagoLeversClosed = true;
        bumpUi();
        return;
      }

      if (hitId === 'switch:mechanism') {
        if (tool !== 'driver') {
          showToast('info', 'Возьми «Отвёртку»', 'Затяни клеммы и закрепи механизм выключателя в подрозетнике.');
          return;
        }
        queueToolAnim('driver', 0.6);
        soundFx.playScrewdriverWhir();
        s.junction.switchWired = true;
        bumpUi();
        return;
      }

      if (hitId === 'switch:rockerSlot') {
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Защёлкни белую рамку и клавишу выключателя.');
          return;
        }
        soundFx.playSwitchClick(true);
        s.junction.switchAssembled = true;
        bumpUi();
        return;
      }

      if (hitId === 'switch:rocker') {
        s.junction.switchOn = !s.junction.switchOn;
        soundFx.playSwitchClick(s.junction.switchOn);
        bumpUi();
        return;
      }

      // --- 6) MISSION 4: REAL PANEL ЩРв-18 ASSEMBLY (PLASTRON, DIN, PIN COMB, НШВИ) ---
      if (hitId === 'panel:plastronScrews') {
        if (tool !== 'driver') {
          showToast('info', 'Возьми «Шуруповёрт / Отвёртку»', 'Открути 4 угловых винта защитного пластрона.');
          return;
        }
        queueToolAnim('driver', 0.6);
        soundFx.playScrewdriverWhir();
        p.plastronScrewsOut = true;
        bumpUi();
        return;
      }

      if (hitId === 'panel:plastron') {
        if (!p.plastronScrewsOut) {
          showToast('info', 'Сначала открути винты', 'Возьми шуруповёрт и выкрути 4 винта пластрона.');
          return;
        }
        soundFx.playSwitchClick(true);
        p.plastronRemoved = true;
        bumpUi();
        return;
      }

      if (hitId === 'panel:dinRailSlot') {
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Защёлкни РКН-40, УЗО и групповые автоматы на DIN-рейку.');
          return;
        }
        soundFx.playBreakerClack(false);
        p.rknMounted = true;
        p.rcdMounted = true;
        p.groupMcbsMounted = true;
        bumpUi();
        return;
      }

      if (hitId === 'panel:combSlot') {
        if (tool !== 'hand') {
          showToast('info', 'Выбери «Руку»', 'Вставь латунную соединительную гребёнку PIN поверх C10 и C16.');
          return;
        }
        soundFx.playSwitchClick(true);
        p.pinCombMounted = true;
        bumpUi();
        return;
      }

      if (hitId === 'panel:pugvEnds') {
        if (!p.pugvStripped) {
          if (tool !== 'stripper') {
            showToast('info', 'Возьми «Стриппер»', 'Сначала зачисти гибкий провод ПУГВ 6 мм² на 12 мм.');
            return;
          }
          queueToolAnim('stripper', 0.55);
          soundFx.playStripperSnip();
          p.pugvStripped = true;
          bumpUi();
          return;
        }
        if (!p.pugvCrimped) {
          if (tool !== 'crimper') {
            showToast('info', 'Возьми «Пресс НШВИ»', 'Надень и обожми втулочный наконечник НШВИ пресс-клещами!');
            return;
          }
          queueToolAnim('crimper', 0.55);
          soundFx.playCrimpCrunch();
          p.pugvCrimped = true;
          bumpUi();
          return;
        }
      }

      if (hitId === 'panel:terminalScrews') {
        if (tool !== 'driver') {
          showToast('info', 'Возьми «Отвёртку»', 'Затяни клеммные винты на автоматах и гребёнке PIN.');
          return;
        }
        queueToolAnim('driver', 0.65);
        soundFx.playScrewdriverWhir();
        p.pugvConnected = true;
        p.panelScrewsTight = true;
        bumpUi();
        return;
      }
    },
    [bumpUi, showToast]
  );

  const handleHit3D = useCallback(
    (hitId: string, worldPos: [number, number, number]) => {
      executeAction(hitId, worldPos, selectedTool);
    },
    [executeAction, selectedTool]
  );

  // "Показать / Сделать шаг" — auto-selects the right tool, glides camera & plays the 3D animation!
  const handleAutoStep = useCallback(() => {
    if (!activeStep) return;
    setSelectedTool(activeStep.requiredTool);
    setCameraFocus(activeStep.cameraFocus);
    setCameraFocusNonce((n) => n + 1);

    // Approximate world position for the 3D tool animation
    const fallbackPos: Record<CameraFocusId, [number, number, number]> = {
      room: [0, 1.2, -0.74],
      panel: [-0.95, 1.54, -0.72],
      panel_mcb: [-0.98, 1.50, -0.72],
      socket: [0.36, 1.08, -0.73],
      switch: [-0.18, 1.05, -0.74],
      junction: [0.08, 2.08, -0.75],
      appliances: [0.55, 1.05, -0.64],
    };
    executeAction(activeStep.targetHitId, fallbackPos[activeStep.cameraFocus], activeStep.requiredTool);
  }, [activeStep, executeAction]);

  // Live Fault Drills (Mission 5 & Free mode)
  const triggerOverload = () => {
    const s = simStateRef.current;
    s.wallLayer = 'xray';
    s.explodedAmount = 0.85;
    s.panel.doorOpen = true;
    s.panel.plastronRemoved = true;
    s.panel.mainC40On = true;
    s.panel.c16SocketOn = true;
    s.panel.c16SocketTripped = null;
    s.appliances.kettlePlugged = true;
    s.appliances.kettleOn = true;
    s.appliances.extraHeaterOn = true;
    setCameraFocus('panel_mcb');
    setCameraFocusNonce((n) => n + 1);
    showToast(
      'warning',
      'Перегрузка 4.4 кВт (19.1 А) на C16!',
      'Смотри внутрь прозрачного автомата C16 — биметаллическая пластина раскаляется, гнётся и через 4 с вырубит линию!'
    );
    bumpUi();
  };

  const triggerLeakage = () => {
    const s = simStateRef.current;
    s.wallLayer = 'xray';
    s.panel.doorOpen = true;
    s.panel.plastronRemoved = true;
    s.panel.mainC40On = true;
    s.panel.rcdOn = true;
    s.panel.rcdTripped = null;
    s.panel.c16WasherOn = true;
    s.appliances.washerOn = true;
    s.appliances.washerLeakageFault = true;
    setCameraFocus('panel');
    setCameraFocusNonce((n) => n + 1);
    bumpUi();
  };

  const triggerOvervoltage = () => {
    const s = simStateRef.current;
    s.panel.doorOpen = true;
    s.panel.mainC40On = true;
    s.supplyVoltage = 278;
    setCameraFocus('panel');
    setCameraFocusNonce((n) => n + 1);
    bumpUi();
  };

  const resetAllFaults = () => {
    const s = simStateRef.current;
    s.supplyVoltage = 230;
    s.appliances.extraHeaterOn = false;
    s.appliances.washerLeakageFault = false;
    s.panel.rknTripped = null;
    s.panel.rknClosed = true;
    s.panel.rcdTripped = null;
    s.panel.rcdOn = true;
    s.panel.c10Tripped = null;
    s.panel.c10LightOn = true;
    s.panel.c16SocketTripped = null;
    s.panel.c16SocketOn = true;
    s.panel.c16WasherTripped = null;
    s.panel.c16WasherOn = true;
    s.panel.c16ThermalLoad = 0;
    soundFx.playBreakerClack(false);
    showToast('success', 'Сеть 230 В восстановлена', 'Все аварии сняты, автоматика взведена.');
    bumpUi();
  };

  const voltageV = Math.round(state.supplyVoltage);
  const powerKw = (state.totalPowerW / 1000).toFixed(2);
  const requiredToolName = activeStep
    ? TOOL_CATALOG.find((t) => t.id === activeStep.requiredTool)?.label ?? ''
    : '';

  return (
    <div className="app-root">
      {/* FULL-BLEED 3D RUSSIAN APARTMENT VIEWPORT */}
      <ApartmentViewport
        simStateRef={simStateRef}
        cameraFocus={cameraFocus}
        cameraFocusNonce={cameraFocusNonce}
        activeTargetHitId={activeStep?.targetHitId ?? null}
        toolAnimQueueRef={toolAnimQueueRef}
        multimeterTriggerRef={multimeterTriggerRef}
        sparkPosQueueRef={sparkPosQueueRef}
        onHit3D={handleHit3D}
      />

      {/* SLIM TOP NAVIGATION BAR */}
      <header className="top-nav">
        <div className="nav-left">
          <div className="logo-chip">
            <span className="logo-bolt">
              <Zap size={15} strokeWidth={2.6} />
            </span>
            <span className="logo-name">SimElectric</span>
          </div>

          <div className="mission-dropdown-wrap">
            <button
              type="button"
              className="mission-trigger"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
            >
              <span className="mission-trigger-text">{mission.shortTitle}</span>
              <ChevronDown size={14} />
            </button>

            {menuOpen && (
              <div className="mission-menu" role="menu">
                {MISSIONS.map((m, i) => {
                  const done = completedMissions.has(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`mission-option ${i === missionIdx ? 'active' : ''} ${done ? 'done' : ''}`}
                      onClick={() => loadMission(i)}
                    >
                      <span className="mission-num">
                        {done ? <Check size={13} /> : m.number === 6 ? '∞' : m.number}
                      </span>
                      <div>
                        <div className="mission-opt-title">{m.title}</div>
                        <div className="mission-opt-desc">{m.summary}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="nav-right">
          {/* Wall Layer Switcher (Стена / Штробы / Разрез) */}
          <div className="layer-seg" role="group" aria-label="Слой стены">
            {(
              [
                ['finished', 'Стена'],
                ['chases', 'Штробы'],
                ['xray', 'Разрез'],
              ] as [WallLayerMode, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`layer-btn ${state.wallLayer === id ? 'active' : ''}`}
                onClick={() => setWallLayer(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`meter-badge hide-sm ${voltageV > 253 || voltageV < 195 ? 'danger' : ''}`}>
            <span>{voltageV}</span>
            <small>В</small>
            <span style={{ marginLeft: 6 }}>{powerKw}</span>
            <small>кВт</small>
          </div>

          <button
            type="button"
            className="nav-icon-btn"
            onClick={() => {
              setCameraFocus('room');
              setCameraFocusNonce((n) => n + 1);
            }}
            title="Общий вид комнаты"
          >
            <Home size={16} />
          </button>

          <button
            type="button"
            className="nav-icon-btn"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Выключить звук' : 'Включить звук'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>
      </header>

      {/* COMPACT GUIDED CURRENT STEP CARD — ALWAYS CLEAR WHAT TO TAP! */}
      {activeStep && (
        <section className="step-hud" aria-live="polite">
          <div className="step-copy">
            <div className="step-meta">
              <span className="step-counter">
                Шаг {activeStepIndex + 1} из {mission.steps.length}
              </span>
              <span className="step-tool-hint">• Инструмент: {requiredToolName}</span>
            </div>
            <div className="step-title">{activeStep.title}</div>
            <div className="step-why">{activeStep.why}</div>
          </div>

          <div className="step-actions">
            <button
              type="button"
              className="cta-btn"
              onClick={handleAutoStep}
              title="Показать и выполнить этот шаг с 3D-анимацией инструмента"
            >
              <Play size={13} fill="currentColor" />
              <span>Показать</span>
            </button>
          </div>
        </section>
      )}

      {missionDone && (
        <section className="step-hud completed">
          <div className="step-copy">
            <div className="step-meta">
              <span className="step-counter" style={{ color: '#4ade80' }}>
                Готово!
              </span>
            </div>
            <div className="step-title">Задание {mission.number} пройдено</div>
            <div className="step-why">
              Покрути камеру, посмотри слои стены или переходи к следующему этапу.
            </div>
          </div>
          <div className="step-actions">
            {missionIdx < MISSIONS.length - 1 ? (
              <button
                type="button"
                className="cta-btn"
                onClick={() => loadMission(missionIdx + 1)}
              >
                <span>Дальше</span>
              </button>
            ) : (
              <button type="button" className="cta-btn" onClick={() => loadMission(0)}>
                <span>Сначала</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* QUICK CAMERA FOCUS & LIVE FAULT TEST PILLS (Mission 5 & Free mode, or always camera focus!) */}
      <div className="quick-strip">
        {mission.allowFaultControls ? (
          <>
            <button type="button" className="pill-btn warn" onClick={triggerOverload}>
              <Flame size={13} />
              <span>Перегрузка 4.4 кВт</span>
            </button>
            <button type="button" className="pill-btn danger" onClick={triggerLeakage}>
              <ShieldAlert size={13} />
              <span>Утечка 35 мА</span>
            </button>
            <button type="button" className="pill-btn danger" onClick={triggerOvervoltage}>
              <Zap size={13} />
              <span>Обрыв нуля 278 В</span>
            </button>
            <button type="button" className="pill-btn" onClick={resetAllFaults}>
              <RotateCcw size={13} />
              <span>Сброс 230 В</span>
            </button>
          </>
        ) : (
          <>
            {(
              [
                ['room', 'Комната'],
                ['panel', 'Щиток'],
                ['socket', 'Розетка'],
                ['junction', 'Коробка'],
                ['appliances', 'Чайник'],
              ] as [CameraFocusId, string][]
            ).map(([fid, label]) => (
              <button
                key={fid}
                type="button"
                className={`pill-btn ${cameraFocus === fid ? 'active' : ''}`}
                onClick={() => {
                  setCameraFocus(fid);
                  setCameraFocusNonce((n) => n + 1);
                }}
              >
                <Eye size={12} />
                <span>{label}</span>
              </button>
            ))}
          </>
        )}
      </div>

      {/* LIVE FEEDBACK TOAST */}
      {toast && (
        <div className={`toast-banner ${toast.severity}`} role="status">
          {toast.severity === 'danger' ? (
            <AlertTriangle size={18} color="#f87171" style={{ flexShrink: 0, marginTop: 2 }} />
          ) : toast.severity === 'success' ? (
            <CheckCircle2 size={18} color="#4ade80" style={{ flexShrink: 0, marginTop: 2 }} />
          ) : (
            <Info size={18} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />
          )}
          <div style={{ flex: 1 }}>
            <div className="toast-title">{toast.title}</div>
            <div className="toast-text">{toast.text}</div>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Закрыть"
            style={{ color: '#94a3b8', padding: 2 }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* BOTTOM REAL ELECTRICIAN TOOLBOX (6 CLEAN TOUCH-FRIENDLY TOOLS!) */}
      <nav className="toolbox-dock" aria-label="Чемоданчик инструментов">
        {TOOL_CATALOG.map((t) => {
          const isSelected = selectedTool === t.id;
          const isRec = activeStep?.requiredTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`tool-slot ${isSelected ? 'selected' : ''} ${isRec ? 'recommended' : ''}`}
              onClick={() => setSelectedTool(t.id)}
              title={t.label}
            >
              {t.icon}
              <span>{t.short}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
