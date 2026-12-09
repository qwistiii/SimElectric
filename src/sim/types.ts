export type WireRole = 'L' | 'N' | 'PE' | 'L_SW';

export type CrossSectionMm2 = 1.5 | 2.5 | 4.0 | 6.0;

export type ToolMode = 'interact' | 'wire' | 'probe' | 'cut';

export type ComponentKind =
  | 'source'
  | 'mcb1p'
  | 'mcb2p'
  | 'rkn'
  | 'rcd'
  | 'busbarN'
  | 'busbarPE'
  | 'wago'
  | 'switch1p'
  | 'switch2way'
  | 'lamp'
  | 'socket';

export type AppliancePreset =
  | 'none'
  | 'led'
  | 'kettle'
  | 'washer'
  | 'heater'
  | 'combo_overload';

export type FaultType =
  | 'none'
  | 'short_ln'
  | 'chassis_fault'
  | 'leakage_35ma';

export interface TerminalDef {
  id: string; // local terminal id e.g. 'in', 'out', 'L', 'N', 'PE'
  label: string; // Cyrillic/GOST human label
  shortLabel: string; // e.g. 'L', 'N', 'PE', '1', '2', 'COM'
  expectedRole?: WireRole;
  /** Local offset in cm relative to component origin */
  localPos: [number, number, number];
  /** Unit direction vector the wire leaves the terminal along */
  exitDir: [number, number, number];
}

export interface ComponentConfig {
  id: string;
  kind: ComponentKind;
  label: string;
  sublabel?: string;
  /** World position on mounting board (cm, Z=0 is board face) */
  position: [number, number, number];
  /** Initial toggle / breaker state */
  initialOn?: boolean;
  /** Rated current for MCB/RCD/RKN in Amps */
  ratingAmps?: number;
  /** RCD trip threshold in mA */
  leakageMa?: number;
  /** Whether component includes PE terminal (e.g. source/lamp) */
  hasPE?: boolean;
  /** Load preset for sockets or lamps */
  powerW?: number;
  appliance?: AppliancePreset;
  applianceLabel?: string;
  /** Number of busbar ports (default 4) */
  ports?: number;
  /** Whether mounted on DIN rail visually */
  dinMounted?: boolean;
  /** Optional grouping frame hint (e.g. junction box behind WAGOs) */
  groupTag?: string;
}

export interface WireConnection {
  id: string;
  fromCompId: string;
  fromTermId: string;
  toCompId: string;
  toTermId: string;
  role: WireRole;
  crossSection: CrossSectionMm2;
  /** Optional custom routing depth offset to prevent overlap */
  routeLane?: number;
}

export interface ComponentRuntimeState {
  id: string;
  isOn: boolean;
  /** For 2-way switch: 0 = t1, 1 = t2 */
  position2Way: 0 | 1;
  tripped: null | 'thermal' | 'magnetic' | 'leakage' | 'test' | 'overvoltage' | 'undervoltage';
  thermalLoad: number; // 0..1
  currentAmps: number;
  currentL: number;
  currentN: number;
  diffMa: number;
  isPowered: boolean;
  brightness: number; // 0..1 for lamp
  powerDrawW: number;
  appliance: AppliancePreset;
  applianceOn: boolean;
  fault: FaultType;
  chassisLive: boolean;
  /** True if lamp is OFF because Neutral was broken while Phase is still live on the lamp! */
  dangerousPhaseWhenOff: boolean;
  /** Measured voltage for RKN */
  measuredVoltage: number;
  /** Allow changing breaker rating in Lesson 3 experiment */
  ratingAmps: number;
}

export interface WireRuntimeState {
  id: string;
  hasPhase: boolean;
  hasNeutral: boolean;
  hasPE: boolean;
  currentAmps: number;
  /** Direction of flow for visual pulse: +1 from->to, -1 to->from, 0 none */
  flowDir: -1 | 0 | 1;
  temperatureC: number; // 22..180
  isShorted: boolean;
  isOverheated: boolean;
  colorWarning?: string;
}

export interface TerminalRuntimeState {
  key: string; // `${compId}:${termId}`
  hasPhase: boolean;
  hasNeutral: boolean;
  hasPE: boolean;
  voltageToGround: number; // 0 or ~230
}

export interface SimEvent {
  id: number;
  severity: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  detail: string;
  timestamp: number;
}

export interface SparkEvent {
  id: number;
  position: [number, number, number];
  intensity: number;
}

export interface LessonGoal {
  id: string;
  text: string;
  check: (ctx: LessonCheckContext) => boolean;
}

export interface LessonExperiment {
  id: string;
  label: string;
  description: string;
  variant: 'normal' | 'danger' | 'warning' | 'info';
}

export interface LessonCheckContext {
  components: Record<string, ComponentRuntimeState>;
  wires: WireConnection[];
  wireStates: Record<string, WireRuntimeState>;
  terminals: Record<string, TerminalRuntimeState>;
  supplyVoltage: number;
  probedLiveTerminal: boolean;
  triggeredExperimentIds: Set<string>;
}

export interface LessonDef {
  id: string;
  number: number; // 1..7, 0 for sandbox
  shortTitle: string;
  title: string;
  subtitle: string;
  gostTag: string;
  /** Concise beginner-friendly "no fluff" explanation (2-3 bullets) */
  keyFacts: { badge: string; text: string }[];
  /** Board size in cm [width, height] */
  boardSize: [number, number];
  /** DIN rails to render on the board: { x, y, length } */
  dinRails: { x: number; y: number; length: number }[];
  /** Optional junction boxes to render behind WAGO terminals */
  junctionBoxes?: { x: number; y: number; w: number; h: number; label: string }[];
  /** Optional panel enclosure frame */
  panelEnclosure?: { x: number; y: number; w: number; h: number; label: string };
  /** Camera preset for optimal framing */
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  components: ComponentConfig[];
  /** Initial wires already present when lesson starts */
  initialWires: WireConnection[];
  /** Complete correct solution wires (used by "Автосборка" and guided hints) */
  solutionWires: WireConnection[];
  /** Default cross-section for new wires in this lesson */
  defaultCrossSection: CrossSectionMm2;
  /** Lesson verification goals */
  goals: LessonGoal[];
  /** Hands-on experiments / fault injections */
  experiments: LessonExperiment[];
  /** Whether X-ray mode is especially highlighted in this lesson */
  supportsXray?: boolean;
}

export interface SimulationSnapshot {
  supplyVoltage: number;
  totalCurrentAmps: number;
  totalPowerW: number;
  maxWireTempC: number;
  components: Record<string, ComponentRuntimeState>;
  wires: Record<string, WireRuntimeState>;
  terminals: Record<string, TerminalRuntimeState>;
  shortCircuitActive: boolean;
  shortCircuitCompId: string | null;
  activeWarnings: string[];
}
