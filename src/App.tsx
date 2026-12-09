import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  Hand,
  HelpCircle,
  Info,
  RotateCcw,
  Scissors,
  Search,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { soundFx } from './audio/soundFx';
import { Schematic2D } from './components/Schematic2D';
import { Workbench3D } from './components/Workbench3D';
import { createInitialRuntime, stepSimulation } from './sim/circuitEngine';
import {
  APPLIANCE_PRESETS,
  CROSS_SECTION_META,
  WIRE_ROLE_META,
} from './sim/componentDefs';
import { LESSONS } from './sim/lessons';
import type {
  AppliancePreset,
  ComponentRuntimeState,
  CrossSectionMm2,
  SimEvent,
  SimulationSnapshot,
  SparkEvent,
  ToolMode,
  WireConnection,
  WireRole,
} from './sim/types';

export default function App() {
  const [lessonIdx, setLessonIdx] = useState(0);
  const lesson = LESSONS[lessonIdx];

  const [wires, setWires] = useState<WireConnection[]>(() =>
    lesson.initialWires.map((w) => ({ ...w }))
  );
  const [toolMode, setToolMode] = useState<ToolMode>('interact');
  const [wireRole, setWireRole] = useState<WireRole>('L');
  const [crossSection, setCrossSection] = useState<CrossSectionMm2>(lesson.defaultCrossSection);

  const [showFlow, setShowFlow] = useState(true);
  const [xrayMode, setXrayMode] = useState(false);
  const [showSchematic, setShowSchematic] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraResetTrigger, setCameraResetTrigger] = useState(0);

  const [lessonMenuOpen, setLessonMenuOpen] = useState(false);
  const [drawerCollapsed, setDrawerCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false
  );

  // Simulation mutable refs for smooth 60Hz updates
  const compStatesRef = useRef<Record<string, ComponentRuntimeState>>(
    createInitialRuntime(lesson).components
  );
  const wireTempsRef = useRef<Record<string, number>>({});
  const supplyVoltageRef = useRef<number>(230);
  const wiresRef = useRef<WireConnection[]>(wires);
  wiresRef.current = wires;
  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;

  const snapshotRef = useRef<SimulationSnapshot | null>(null);
  const sparkQueueRef = useRef<SparkEvent[]>([]);

  // Throttled UI state for telemetry & goal checklists
  const [uiSnapshot, setUiSnapshot] = useState<SimulationSnapshot | null>(null);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [probedLive, setProbedLive] = useState(false);
  const [triggeredExps, setTriggeredExps] = useState<Set<string>>(() => new Set());
  const [completedLessons, setCompletedLessons] = useState<Set<string>>(() => new Set());

  const eventIdRef = useRef(1);
  const sparkIdRef = useRef(1);

  const pushEvent = useCallback((ev: Omit<SimEvent, 'id' | 'timestamp'>) => {
    const item: SimEvent = {
      ...ev,
      id: eventIdRef.current++,
      timestamp: Date.now(),
    };
    setEvents((prev) => [item, ...prev.filter((e) => e.title !== item.title)].slice(0, 2));
  }, []);

  // Load a lesson cleanly
  const loadLesson = useCallback((index: number) => {
    const next = LESSONS[index];
    setLessonIdx(index);
    const init = createInitialRuntime(next);
    compStatesRef.current = init.components;
    wireTempsRef.current = {};
    supplyVoltageRef.current = 230;
    setWires(next.initialWires.map((w) => ({ ...w })));
    setCrossSection(next.defaultCrossSection);
    setWireRole(next.id === 'lesson-2-grounding' ? 'PE' : 'L');
    setToolMode(next.id === 'lesson-4-wago' || next.id === 'lesson-6-twoway' || next.id === 'sandbox' ? 'wire' : 'interact');
    setXrayMode(next.id === 'lesson-3-mcb');
    setProbedLive(false);
    setTriggeredExps(new Set());
    setEvents([]);
    setLessonMenuOpen(false);
  }, []);

  // Sync audio mute
  useEffect(() => {
    soundFx.enabled = soundEnabled;
  }, [soundEnabled]);

  // Continuous physics simulation tick (~30Hz logic, 60Hz 3D animation reads snapshotRef!)
  useEffect(() => {
    let last = performance.now();
    let uiTick = 0;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;

      const res = stepSimulation(
        lessonRef.current.components,
        compStatesRef.current,
        wiresRef.current,
        wireTempsRef.current,
        supplyVoltageRef.current,
        dt
      );
      snapshotRef.current = res.snapshot;

      // Dispatch sparks + sounds
      if (res.sparks.length > 0) {
        for (const sp of res.sparks) {
          sparkQueueRef.current.push({ ...sp, id: sparkIdRef.current++ });
        }
        soundFx.playElectricZap();
        soundFx.playBreakerClack(true);
      }

      // Dispatch event banners
      if (res.events.length > 0) {
        for (const ev of res.events) {
          pushEvent(ev);
          if (ev.title.includes('Тепловое') || ev.title.includes('Защита') || ev.title.includes('УЗО')) {
            soundFx.playBreakerClack(true);
          }
        }
      }

      // Auto-clear transient short-circuit fault on sockets right after breaker tripped so user can re-arm
      for (const c of lessonRef.current.components) {
        const st = compStatesRef.current[c.id];
        if (c.kind === 'socket' && st?.fault === 'short_ln' && res.snapshot.shortCircuitCompId) {
          st.fault = 'none';
        }
      }

      uiTick += dt;
      if (uiTick >= 0.1) {
        uiTick = 0;
        // Shallow clone component states so React triggers clean re-render for gauges/checklists
        const clonedComps: Record<string, ComponentRuntimeState> = {};
        for (const k of Object.keys(res.snapshot.components)) {
          clonedComps[k] = { ...res.snapshot.components[k] };
        }
        setUiSnapshot({
          ...res.snapshot,
          components: clonedComps,
        });
      }
    }, 33);

    return () => window.clearInterval(timer);
  }, [pushEvent]);

  // Evaluate lesson goals dynamically
  const goalStates = useMemo(() => {
    if (!uiSnapshot) return lesson.goals.map(() => false);
    const ctx = {
      components: uiSnapshot.components,
      wires,
      wireStates: uiSnapshot.wires,
      terminals: uiSnapshot.terminals,
      supplyVoltage: uiSnapshot.supplyVoltage,
      probedLiveTerminal: probedLive,
      triggeredExperimentIds: triggeredExps,
    };
    return lesson.goals.map((g) => g.check(ctx));
  }, [lesson, uiSnapshot, wires, probedLive, triggeredExps]);

  const allGoalsDone = lesson.goals.length > 0 && goalStates.every(Boolean);

  useEffect(() => {
    if (allGoalsDone && !completedLessons.has(lesson.id)) {
      setCompletedLessons((prev) => new Set(prev).add(lesson.id));
      pushEvent({
        severity: 'success',
        title: `Урок ${lesson.number} пройден!`,
        detail: 'Отлично разобрались с этой схемой — можно переходить к следующему уроку.',
      });
    }
  }, [allGoalsDone, completedLessons, lesson, pushEvent]);

  // Hardware interaction handlers
  const handleToggleComponent = useCallback(
    (compId: string) => {
      const cfg = lessonRef.current.components.find((c) => c.id === compId);
      const st = compStatesRef.current[compId];
      if (!cfg || !st) return;

      if (cfg.kind === 'switch2way') {
        st.position2Way = st.position2Way === 0 ? 1 : 0;
        soundFx.playSwitchClick(st.position2Way === 0);
        return;
      }

      if (cfg.kind === 'switch1p') {
        st.isOn = !st.isOn;
        soundFx.playSwitchClick(st.isOn);
        return;
      }

      if (cfg.kind === 'mcb1p' || cfg.kind === 'mcb2p' || cfg.kind === 'rcd') {
        if (st.tripped) {
          st.tripped = null;
          st.thermalLoad = 0;
          st.isOn = true;
          soundFx.playBreakerClack(false);
          pushEvent({
            severity: 'info',
            title: `${cfg.label} взведён`,
            detail: 'Если авария не устранена, защита сработает повторно.',
          });
        } else {
          st.isOn = !st.isOn;
          soundFx.playBreakerClack(false);
        }
      }
    },
    [pushEvent]
  );

  const handlePressRcdTest = useCallback(
    (compId: string) => {
      const cfg = lessonRef.current.components.find((c) => c.id === compId);
      const st = compStatesRef.current[compId];
      if (!cfg || !st) return;

      const snap = snapshotRef.current;
      const hasSupply =
        snap?.terminals[`${compId}:L_in`]?.hasPhase &&
        snap?.terminals[`${compId}:N_in`]?.hasNeutral;

      if (!hasSupply) {
        pushEvent({
          severity: 'warning',
          title: 'Кнопка «ТЕСТ» не сработала — нет питания на входе УЗО',
          detail: 'Убедитесь, что вводной автомат включён и на УЗО приходят Фаза L и Ноль N.',
        });
        return;
      }

      if (st.isOn && !st.tripped) {
        st.isOn = false;
        st.tripped = 'test';
        soundFx.playBreakerClack(true);
        setTriggeredExps((prev) => new Set(prev).add('exp-rcd-test'));
        pushEvent({
          severity: 'success',
          title: `${cfg.label}: Самотестирование пройдено!`,
          detail:
            'Кнопка «ТЕСТ» пропустила ток ~35 мА через встроенный резистор в обход кольца — механика УЗО исправна!',
        });
      }
    },
    [pushEvent]
  );

  const handleToggleAppliance = useCallback((compId: string) => {
    const st = compStatesRef.current[compId];
    if (!st) return;
    st.applianceOn = !st.applianceOn;
    soundFx.playSwitchClick(st.applianceOn);
  }, []);

  const handleSetAppliance = useCallback((compId: string, preset: AppliancePreset) => {
    const st = compStatesRef.current[compId];
    if (!st) return;
    st.appliance = preset;
    st.applianceOn = preset !== 'none';
    soundFx.playSwitchClick(true);
  }, []);

  const handleConnectTerminals = useCallback(
    (fromCompId: string, fromTermId: string, toCompId: string, toTermId: string) => {
      if (fromCompId === toCompId && fromTermId === toTermId) return;

      // Avoid duplicate wire between identical terminal pair
      const dup = wiresRef.current.some(
        (w) =>
          (w.fromCompId === fromCompId &&
            w.fromTermId === fromTermId &&
            w.toCompId === toCompId &&
            w.toTermId === toTermId) ||
          (w.fromCompId === toCompId &&
            w.fromTermId === toTermId &&
            w.toCompId === fromCompId &&
            w.toTermId === fromTermId)
      );
      if (dup) {
        pushEvent({
          severity: 'info',
          title: 'Эти клеммы уже соединены',
          detail: 'Выберите другую пару клемм или удалите лишний провод «Кусачками».',
        });
        return;
      }

      const newWire: WireConnection = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromCompId,
        fromTermId,
        toCompId,
        toTermId,
        role: wireRole,
        crossSection,
      };
      soundFx.playWireConnect();
      setWires((prev) => [...prev, newWire]);
    },
    [wireRole, crossSection, pushEvent]
  );

  const handleRemoveWire = useCallback((wireId: string) => {
    soundFx.playWireCut();
    setWires((prev) => prev.filter((w) => w.id !== wireId));
  }, []);

  const handleProbeTerminal = useCallback(
    (_compId: string, _termId: string, isLive: boolean, voltage: number) => {
      soundFx.playProbeBeep(isLive);
      if (isLive) {
        setProbedLive(true);
        pushEvent({
          severity: 'warning',
          title: `Пробник светится! На клемме Фаза ${voltage} В`,
          detail: 'Опасно касаться голыми руками — здесь присутствует фазное напряжение относительно земли.',
        });
      } else {
        pushEvent({
          severity: 'info',
          title: 'Пробник не горит (0 В)',
          detail: 'На этой клемме нет фазного напряжения (Ноль N, Земля PE или цепь разомкнута).',
        });
      }
    },
    [pushEvent]
  );

  // Interactive Lesson Experiments
  const handleRunExperiment = useCallback(
    (expId: string) => {
      setTriggeredExps((prev) => new Set(prev).add(expId));
      const comps = compStatesRef.current;

      switch (expId) {
        case 'exp-break-neutral': {
          // Put switch into Neutral wire instead of Phase, and switch OFF!
          setWires([
            { id: 'bad-L-lamp', fromCompId: 'src', fromTermId: 'L', toCompId: 'lamp1', toTermId: 'L', role: 'L', crossSection: 1.5, routeLane: 1 },
            { id: 'bad-N-sw', fromCompId: 'src', fromTermId: 'N', toCompId: 'sw1', toTermId: 'in', role: 'N', crossSection: 1.5 },
            { id: 'bad-sw-lamp', fromCompId: 'sw1', fromTermId: 'out', toCompId: 'lamp1', toTermId: 'N', role: 'N', crossSection: 1.5 },
          ]);
          if (comps.sw1) comps.sw1.isOn = false;
          soundFx.playSwitchClick(false);
          setToolMode('probe');
          pushEvent({
            severity: 'danger',
            title: 'Выключатель разорвал Ноль! Лампа погасла, но патрон под 230 В!',
            detail: 'Ткните «Пробником» в клемму L на лампе — неонка загорится! Вот почему рвать можно ТОЛЬКО Фазу.',
          });
          break;
        }
        case 'exp-restore-good': {
          setWires(lessonRef.current.solutionWires.map((w) => ({ ...w })));
          if (comps.sw1) comps.sw1.isOn = true;
          soundFx.playSwitchClick(true);
          pushEvent({
            severity: 'success',
            title: 'Правильная схема восстановлена',
            detail: 'Теперь выключатель разрывает Фазу (L). Когда свет выключен — патрон полностью безопасен.',
          });
          break;
        }
        case 'exp-chassis-fault': {
          if (comps.sock1) {
            comps.sock1.fault = 'chassis_fault';
            const snap = snapshotRef.current;
            const hasPE = !!snap?.terminals['sock1:PE']?.hasPE;
            if (!hasPE) {
              soundFx.playElectricZap();
              pushEvent({
                severity: 'danger',
                title: 'ОПАСНО! На корпусе стиральной машины 230 В!',
                detail: 'Провод PE не подключён — автомат C16 ничего не заметил! Подключите жёлто-зелёный PE от Шины PE к центру розетки.',
              });
              setToolMode('wire');
              setWireRole('PE');
            }
          }
          break;
        }
        case 'exp-clear-fault': {
          if (comps.sock1) comps.sock1.fault = 'none';
          if (comps.mcb1) {
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
          }
          soundFx.playBreakerClack(false);
          pushEvent({
            severity: 'info',
            title: 'Пробой устранён, автомат C16 включён',
            detail: 'Стиральная машина снова работает в штатном режиме.',
          });
          break;
        }
        case 'exp-overload-4400': {
          setXrayMode(true);
          setWires(lessonRef.current.solutionWires.map((w) => ({ ...w, crossSection: 2.5 })));
          if (comps.mcb1) {
            comps.mcb1.ratingAmps = 16;
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
            comps.mcb1.thermalLoad = 0.08;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'none';
            comps.sock1.appliance = 'combo_overload';
            comps.sock1.applianceOn = true;
          }
          soundFx.playSwitchClick(true);
          pushEvent({
            severity: 'warning',
            title: 'Включена перегрузка 4.4 кВт (19.1 А) на автомат C16!',
            detail: 'Смотрите внутрь автомата (Рентген): биметаллическая пластина разогревается, гнётся и через пару секунд отключит линию!',
          });
          break;
        }
        case 'exp-short-ln': {
          if (comps.mcb1) {
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'short_ln';
          }
          break;
        }
        case 'exp-c25-thin-wire': {
          setWires(lessonRef.current.solutionWires.map((w) => ({ ...w, crossSection: 1.5 })));
          if (comps.mcb1) {
            comps.mcb1.ratingAmps = 25;
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
            comps.mcb1.thermalLoad = 0;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'none';
            comps.sock1.appliance = 'combo_overload';
            comps.sock1.applianceOn = true;
          }
          soundFx.playSwitchClick(true);
          pushEvent({
            severity: 'danger',
            title: 'Опасная ошибка: автомат C25 на тонкий провод 1.5 мм²!',
            detail: 'Через кабель идёт 19 А (допустимо 15 А). Автомату C25 «всё равно», а провод раскаляется до дыма — так начинаются пожары!',
          });
          break;
        }
        case 'exp-normal-c16': {
          setWires(lessonRef.current.solutionWires.map((w) => ({ ...w, crossSection: 2.5 })));
          if (comps.mcb1) {
            comps.mcb1.ratingAmps = 16;
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
            comps.mcb1.thermalLoad = 0;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'none';
            comps.sock1.appliance = 'kettle';
            comps.sock1.applianceOn = true;
          }
          soundFx.playBreakerClack(false);
          pushEvent({
            severity: 'success',
            title: 'Правильное сочетание: C16 + медь 2.5 мм²',
            detail: 'Чайник 2.2 кВт (9.6 А) работает спокойно, провода холодные.',
          });
          break;
        }
        case 'exp-toggle-sw': {
          if (comps.sw1) {
            comps.sw1.isOn = !comps.sw1.isOn;
            soundFx.playSwitchClick(comps.sw1.isOn);
          }
          break;
        }
        case 'exp-rcd-leakage': {
          setXrayMode(true);
          if (comps.rcd1) {
            comps.rcd1.tripped = null;
            comps.rcd1.isOn = true;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'leakage_35ma';
          }
          break;
        }
        case 'exp-rcd-bypass-n': {
          // Rewire socket N directly to input source N (bypassing RCD!)
          const nextWires = lessonRef.current.solutionWires
            .filter((w) => w.id !== 's5-busN-sockN')
            .map((w) => ({ ...w }));
          nextWires.push({
            id: 'bad-bypass-N',
            fromCompId: 'src',
            fromTermId: 'N',
            toCompId: 'sock1',
            toTermId: 'N',
            role: 'N',
            crossSection: 2.5,
            routeLane: 2,
          });
          setWires(nextWires);
          if (comps.rcd1) {
            comps.rcd1.tripped = null;
            comps.rcd1.isOn = true;
          }
          if (comps.sock1) {
            comps.sock1.fault = 'none';
            comps.sock1.applianceOn = true;
          }
          break;
        }
        case 'exp-rcd-restore': {
          setWires(lessonRef.current.solutionWires.map((w) => ({ ...w })));
          if (comps.sock1) comps.sock1.fault = 'none';
          if (comps.mcb1) {
            comps.mcb1.tripped = null;
            comps.mcb1.isOn = true;
          }
          if (comps.rcd1) {
            comps.rcd1.tripped = null;
            comps.rcd1.isOn = true;
          }
          soundFx.playBreakerClack(false);
          pushEvent({
            severity: 'success',
            title: 'Схема УЗО восстановлена',
            detail: 'Фаза и Ноль проходят через тороид УЗО в балансе (I_L = I_N).',
          });
          break;
        }
        case 'exp-flip-door': {
          if (comps.swA) {
            comps.swA.position2Way = comps.swA.position2Way === 0 ? 1 : 0;
            soundFx.playSwitchClick(comps.swA.position2Way === 0);
          }
          break;
        }
        case 'exp-flip-bed': {
          if (comps.swB) {
            comps.swB.position2Way = comps.swB.position2Way === 0 ? 1 : 0;
            soundFx.playSwitchClick(comps.swB.position2Way === 0);
          }
          break;
        }
        case 'exp-panel-overvolt':
        case 'exp-sb-overvolt': {
          supplyVoltageRef.current = 278;
          break;
        }
        case 'exp-panel-leak': {
          if (comps.rcd1) {
            comps.rcd1.tripped = null;
            comps.rcd1.isOn = true;
          }
          if (comps.sockKitchen) comps.sockKitchen.fault = 'leakage_35ma';
          break;
        }
        case 'exp-panel-short-room': {
          if (comps.mcbRoom) {
            comps.mcbRoom.tripped = null;
            comps.mcbRoom.isOn = true;
          }
          if (comps.sockRoom) comps.sockRoom.fault = 'short_ln';
          break;
        }
        case 'exp-sb-leak': {
          if (comps.sock1) comps.sock1.fault = 'leakage_35ma';
          break;
        }
        case 'exp-sb-short': {
          if (comps.sock1) comps.sock1.fault = 'short_ln';
          break;
        }
        case 'exp-panel-reset':
        case 'exp-sb-reset': {
          supplyVoltageRef.current = 230;
          for (const k of Object.keys(comps)) {
            comps[k].tripped = null;
            comps[k].thermalLoad = 0;
            comps[k].fault = 'none';
            comps[k].isOn = true;
          }
          soundFx.playBreakerClack(false);
          pushEvent({
            severity: 'success',
            title: 'Сеть 230 В в норме, вся автоматика включена',
            detail: 'Все линии квартиры запитаны в штатном режиме.',
          });
          break;
        }
      }
    },
    [pushEvent]
  );

  // Auto-wire solution helper
  const handleAutoAssemble = useCallback(() => {
    setWires(lessonRef.current.solutionWires.map((w) => ({ ...w })));
    supplyVoltageRef.current = 230;
    for (const k of Object.keys(compStatesRef.current)) {
      const st = compStatesRef.current[k];
      st.tripped = null;
      st.fault = 'none';
      st.isOn = true;
    }
    soundFx.playWireConnect();
    pushEvent({
      severity: 'success',
      title: 'Схема собрана по ГОСТ / ПУЭ',
      detail: 'Все провода разведены правильными цветами и сечениями. Попробуйте пощёлкать выключателями и провести опыты!',
    });
  }, [pushEvent]);

  const handleResetLesson = useCallback(() => {
    loadLesson(lessonIdx);
  }, [lessonIdx, loadLesson]);

  // Identify primary socket in current lesson for quick appliance switcher
  const primarySocket = useMemo(
    () => lesson.components.find((c) => c.kind === 'socket'),
    [lesson]
  );
  const primarySocketState = primarySocket ? uiSnapshot?.components[primarySocket.id] : undefined;

  const supplyV = Math.round(uiSnapshot?.supplyVoltage ?? 230);
  const totalA = uiSnapshot?.totalCurrentAmps ?? 0;
  const totalKw = (uiSnapshot?.totalPowerW ?? 0) / 1000;
  const maxTemp = Math.round(uiSnapshot?.maxWireTempC ?? 22);

  const voltageStatus = supplyV > 253 || supplyV < 195 ? 'danger' : '';
  const tempStatus = maxTemp > 85 ? 'danger' : maxTemp > 58 ? 'warn' : '';

  const activeWarnings = uiSnapshot?.activeWarnings ?? [];

  return (
    <div className="app-shell">
      {/* FULL-VIEWPORT 3D STUDIO WORKBENCH */}
      <Workbench3D
        lesson={lesson}
        wires={wires}
        snapshotRef={snapshotRef}
        toolMode={toolMode}
        showFlow={showFlow}
        xrayMode={xrayMode}
        showGuides={showGuides}
        cameraResetTrigger={cameraResetTrigger}
        sparkQueueRef={sparkQueueRef}
        onToggleComponent={handleToggleComponent}
        onPressRcdTest={handlePressRcdTest}
        onToggleAppliance={handleToggleAppliance}
        onConnectTerminals={handleConnectTerminals}
        onRemoveWire={handleRemoveWire}
        onProbeTerminal={handleProbeTerminal}
      />

      {/* TOP INSTRUMENT BAR */}
      <header className="top-bar">
        <div className="top-left">
          <div className="brand-mark">
            <span className="brand-icon">
              <Zap size={16} strokeWidth={2.5} />
            </span>
            <span className="brand-text">SimElectric</span>
          </div>

          <div className="lesson-picker-wrap">
            <button
              type="button"
              className="lesson-picker-btn"
              onClick={() => setLessonMenuOpen((v) => !v)}
              aria-expanded={lessonMenuOpen}
            >
              <span className="lesson-badge-num">
                {lesson.id === 'sandbox' ? '∞' : `${lesson.number}/7`}
              </span>
              <span className="lesson-picker-label">{lesson.shortTitle}</span>
              <ChevronDown size={15} />
            </button>

            {lessonMenuOpen && (
              <div className="lesson-menu" role="menu">
                {LESSONS.map((l, idx) => {
                  const isDone = completedLessons.has(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      className={`lesson-menu-item ${idx === lessonIdx ? 'active' : ''} ${isDone ? 'done' : ''}`}
                      onClick={() => loadLesson(idx)}
                    >
                      <span className="lesson-menu-num">
                        {isDone ? <Check size={14} /> : l.id === 'sandbox' ? '∞' : l.number}
                      </span>
                      <div>
                        <div className="lesson-menu-title">{l.title}</div>
                        <div className="lesson-menu-sub">{l.gostTag}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* LIVE ELECTRICAL TELEMETRY METERS */}
        <div className="telemetry-strip" aria-label="Показания приборов">
          <div className={`meter-pill ${voltageStatus}`}>
            <span className="meter-val">{supplyV}</span>
            <span className="meter-unit">В</span>
          </div>
          <div className={`meter-pill ${totalA > 16 ? 'warn' : ''}`}>
            <span className="meter-val">{totalA.toFixed(1)}</span>
            <span className="meter-unit">А</span>
          </div>
          <div className="meter-pill hide-mobile">
            <span className="meter-val">{totalKw.toFixed(2)}</span>
            <span className="meter-unit">кВт</span>
          </div>
          <div className={`meter-pill hide-mobile ${tempStatus}`}>
            <span className="meter-val">{maxTemp}</span>
            <span className="meter-unit">°C</span>
          </div>
        </div>
      </header>

      {/* FLOATING TOOL DOCK (Left on PC / Bottom thumb bar on Android) */}
      <nav className="tool-dock" aria-label="Инструменты электрика">
        <div className="tool-group">
          <button
            type="button"
            className={`tool-btn ${toolMode === 'interact' ? 'active' : ''}`}
            onClick={() => setToolMode('interact')}
            title="Щёлкать выключатели и автоматы"
          >
            <Hand size={19} />
            <span>Рука</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${toolMode === 'wire' ? 'active' : ''}`}
            onClick={() => setToolMode('wire')}
            title="Протянуть провод между клеммами"
          >
            <Cable size={19} />
            <span>Провод</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${toolMode === 'probe' ? 'active' : ''}`}
            onClick={() => setToolMode('probe')}
            title="Индикаторная отвёртка (поиск Фазы 230 В)"
          >
            <Search size={19} />
            <span>Пробник</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${toolMode === 'cut' ? 'active' : ''}`}
            onClick={() => setToolMode('cut')}
            title="Снять выбранный провод"
          >
            <Scissors size={19} />
            <span>Снять</span>
          </button>
        </div>

        <div className="tool-group">
          <button
            type="button"
            className={`tool-btn ${showFlow ? 'toggle-on' : ''}`}
            onClick={() => setShowFlow((v) => !v)}
            title="Анимация движения тока по проводам"
          >
            <Sparkles size={18} />
            <span>Ток</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${xrayMode ? 'toggle-on' : ''}`}
            onClick={() => setXrayMode((v) => !v)}
            title="Рентген: заглянуть внутрь автомата, УЗО и выключателя"
          >
            <Eye size={18} />
            <span>Рентген</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${showSchematic ? 'toggle-on' : ''}`}
            onClick={() => setShowSchematic((v) => !v)}
            title="Показать живую 2D-схему по ГОСТ"
          >
            <Cpu size={18} />
            <span>Схема</span>
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Выключить звуки щелчков' : 'Включить звуки щелчков'}
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            <span>Звук</span>
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={() => setCameraResetTrigger((c) => c + 1)}
            title="Вернуть камеру в центр стенда"
          >
            <RotateCcw size={17} />
            <span>Вид</span>
          </button>
        </div>
      </nav>

      {/* WIRE COLOR & CROSS-SECTION PALETTE (Shown when Wire tool is active) */}
      {toolMode === 'wire' && (
        <div className="wire-palette">
          <div className="palette-heading">Цвет провода по ГОСТ 33542</div>
          <div className="wire-role-grid">
            {(['L', 'L_SW', 'N', 'PE'] as WireRole[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`wire-role-btn ${wireRole === r ? 'active' : ''}`}
                onClick={() => setWireRole(r)}
              >
                <span
                  className={`wire-swatch ${r === 'PE' ? 'swatch-pe' : ''}`}
                  style={r === 'PE' ? undefined : { background: WIRE_ROLE_META[r].uiHex }}
                />
                <span>{WIRE_ROLE_META[r].short}</span>
              </button>
            ))}
          </div>

          <div className="palette-heading">Сечение меди (ВВГнг-LS)</div>
          <div className="section-row">
            {([1.5, 2.5, 4.0, 6.0] as CrossSectionMm2[]).map((sec) => (
              <button
                key={sec}
                type="button"
                className={`section-btn ${crossSection === sec ? 'active' : ''}`}
                onClick={() => setCrossSection(sec)}
              >
                {sec}
              </button>
            ))}
          </div>
          <div className="section-hint">
            {CROSS_SECTION_META[crossSection].usage}
          </div>
        </div>
      )}

      {/* LIVE DIAGNOSTIC WARNINGS & RECENT EVENTS */}
      {(activeWarnings.length > 0 || events.length > 0) && (
        <div
          className={`diagnostic-stack ${showSchematic || toolMode === 'wire' ? 'shift-top' : ''}`}
          aria-live="polite"
        >
          {activeWarnings.slice(0, 1).map((warn, i) => (
            <div key={`w-${i}`} className="diag-card danger">
              <ShieldAlert size={18} className="diag-icon" />
              <div style={{ flex: 1 }}>
                <div className="diag-title">Внимание по ПУЭ / безопасности</div>
                <div className="diag-detail">{warn}</div>
              </div>
            </div>
          ))}

          {events.slice(0, 1).map((ev) => (
            <div key={ev.id} className={`diag-card ${ev.severity}`}>
              {ev.severity === 'danger' ? (
                <AlertTriangle size={18} className="diag-icon" />
              ) : ev.severity === 'success' ? (
                <CheckCircle2 size={18} className="diag-icon" />
              ) : (
                <Info size={18} className="diag-icon" />
              )}
              <div style={{ flex: 1 }}>
                <div className="diag-title">{ev.title}</div>
                <div className="diag-detail">{ev.detail}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEvents((prev) => prev.filter((x) => x.id !== ev.id))}
                aria-label="Скрыть уведомление"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* LIVE 2D GOST SCHEMATIC OVERLAY */}
      {showSchematic && (
        <Schematic2D
          lesson={lesson}
          wires={wires}
          snapshot={uiSnapshot}
          onClose={() => setShowSchematic(false)}
        />
      )}

      {/* RIGHT LESSON & EXPERIMENTS DRAWER (Bottom Sheet on Android) */}
      <aside className={`lesson-drawer ${drawerCollapsed ? 'collapsed' : ''}`}>
        <div
          className="drawer-handle-bar"
          onClick={() => setDrawerCollapsed((v) => !v)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') setDrawerCollapsed((v) => !v);
          }}
        >
          <div className="drawer-handle-title">
            <span className="drawer-title-text">{lesson.title}</span>
            <span className="drawer-gost-tag">{lesson.gostTag}</span>
          </div>
          <span className="icon-btn">
            {drawerCollapsed ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </span>
        </div>

        {!drawerCollapsed && (
          <>
            <div className="drawer-scroll">
              <p className="drawer-subtitle">{lesson.subtitle}</p>

              {/* Concise "no fluff" key facts */}
              <div className="section-block">
                <div className="block-label">Суть за 15 секунд</div>
                <div className="fact-list">
                  {lesson.keyFacts.map((f, idx) => (
                    <div key={idx} className="fact-row">
                      <span className="fact-badge">{f.badge}</span>
                      <span>{f.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Practical checkpoints */}
              {lesson.goals.length > 0 && (
                <div className="section-block">
                  <div className="block-label">
                    Практика ({goalStates.filter(Boolean).length}/{lesson.goals.length})
                  </div>
                  <div className="goal-list">
                    {lesson.goals.map((g, idx) => {
                      const done = goalStates[idx];
                      return (
                        <div key={g.id} className={`goal-item ${done ? 'done' : ''}`}>
                          <CheckCircle2 size={16} className="goal-check" />
                          <span>{g.text}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Load Selector if lesson has a socket */}
              {primarySocket && primarySocketState && (
                <div className="section-block">
                  <div className="block-label">Нагрузка в розетке ({primarySocket.label})</div>
                  <div className="appliance-grid">
                    {(['led', 'kettle', 'washer', 'combo_overload'] as AppliancePreset[]).map(
                      (ap) => (
                        <button
                          key={ap}
                          type="button"
                          className={`appliance-chip ${primarySocketState.appliance === ap && primarySocketState.applianceOn ? 'active' : ''}`}
                          onClick={() => handleSetAppliance(primarySocket.id, ap)}
                        >
                          {APPLIANCE_PRESETS[ap].name}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Interactive Experiments & Fault Drills */}
              {lesson.experiments.length > 0 && (
                <div className="section-block">
                  <div className="block-label">Опыты и проверка защит</div>
                  <div className="experiment-list">
                    {lesson.experiments.map((exp) => (
                      <button
                        key={exp.id}
                        type="button"
                        className={`exp-btn ${exp.variant}`}
                        onClick={() => handleRunExperiment(exp.id)}
                      >
                        <div className="exp-title">{exp.label}</div>
                        <div className="exp-desc">{exp.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="drawer-actions">
              <button
                type="button"
                className="action-btn"
                onClick={handleAutoAssemble}
                title="Собрать правильную схему автоматически"
              >
                <Wand2 size={15} />
                <span>Автосборка</span>
              </button>
              <button
                type="button"
                className="action-btn"
                onClick={() => setShowGuides((v) => !v)}
                title="Подсвечивать следующие клеммы для соединения"
              >
                <HelpCircle size={15} />
                <span>{showGuides ? 'Подсказки: вкл' : 'Подсказки: выкл'}</span>
              </button>
              <button type="button" className="action-btn" onClick={handleResetLesson}>
                <RotateCcw size={15} />
                <span>Сбросить</span>
              </button>
              {lessonIdx < LESSONS.length - 1 ? (
                <button
                  type="button"
                  className="action-btn primary"
                  onClick={() => loadLesson(lessonIdx + 1)}
                >
                  <span>Урок {lessonIdx + 2}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="action-btn primary"
                  onClick={() => loadLesson(0)}
                >
                  <span>В начало</span>
                </button>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
