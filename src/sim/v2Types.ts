export type ElectricianTool =
  | 'hand'
  | 'knife'
  | 'stripper'
  | 'crimper'
  | 'driver'
  | 'multimeter';

export type CameraFocusId =
  | 'room'
  | 'panel'
  | 'panel_mcb'
  | 'socket'
  | 'switch'
  | 'junction'
  | 'appliances';

export type WallLayerMode = 'finished' | 'chases' | 'xray';

export interface PanelState {
  doorOpen: boolean;
  plastronScrewsOut: boolean;
  plastronRemoved: boolean;
  /** Devices snapped onto DIN rail */
  rknMounted: boolean;
  rcdMounted: boolean;
  groupMcbsMounted: boolean;
  pinCombMounted: boolean;
  /** Flexible ПУГВ 6mm² wire inside panel */
  pugvStripped: boolean;
  pugvCrimped: boolean;
  pugvConnected: boolean;
  panelScrewsTight: boolean;
  /** Live electrical toggles */
  mainC40On: boolean;
  rknClosed: boolean;
  rknTripped: null | 'overvoltage' | 'undervoltage';
  rcdOn: boolean;
  rcdTripped: null | 'leakage' | 'test';
  c10LightOn: boolean;
  c10Tripped: null | 'thermal' | 'magnetic';
  c16SocketOn: boolean;
  c16SocketTripped: null | 'thermal' | 'magnetic';
  c16WasherOn: boolean;
  c16WasherTripped: null | 'thermal' | 'magnetic';
  /** Meter counter (Меркурий 201) */
  meterKwh: number;
  meterPulsePhase: number;
  /** Thermal bimetal 0..1 on C16 sockets */
  c16ThermalLoad: number;
}

export interface SocketAssemblyState {
  jacketStripped: boolean; // Black ВВГнг-LS sheath cut with knife
  coresStripped: boolean; // L/N/PE stripped 12mm with stripper
  wiresInserted: boolean; // Inserted into rear brass clamps
  clampScrewsTight: boolean; // Tightened with dielectric screwdriver
  mechanismMounted: boolean; // Support pushed into blue Ø68 box + mounting screws
  frameInstalled: boolean; // White decorative frame + cover plate
  testedVoltage: boolean; // Checked with multimeter
}

export interface JunctionSwitchState {
  boxLidRemoved: boolean;
  cablesStripped11mm: boolean; // Stripped exactly 11mm for WAGO 221
  wagoInserted: boolean; // Wires inserted into 3 WAGO 221 blocks
  wagoLeversClosed: boolean; // Orange WAGO levers snapped shut
  switchWired: boolean; // Switch mechanism wired + mounted in Ø68 box
  switchAssembled: boolean; // Frame & rocker snapped on
  switchOn: boolean; // Live light toggle
}

export interface AppliancesState {
  kettlePlugged: boolean;
  kettleOn: boolean;
  kettleWaterTempC: number; // 22..100°C (steam at >88°C!)
  extraHeaterOn: boolean; // Overload drill (+2.2 kW -> 4.4 kW on C16!)
  washerPlugged: boolean;
  washerOn: boolean;
  washerSpinAngle: number;
  washerLeakageFault: boolean; // 35mA fault to chassis
  washerChassisDanger: boolean;
}

export interface ApartmentSimState {
  supplyVoltage: number; // 230V nominal, 278V on neutral break!
  wallLayer: WallLayerMode;
  explodedAmount: number; // 0..1 smooth cutaway / exploded detail slider
  panel: PanelState;
  socket: SocketAssemblyState;
  junction: JunctionSwitchState;
  appliances: AppliancesState;
  /** Tracking safety & checks */
  checkedDeadAtPanel: boolean;
  checkedSocketVoltageV: number | null;
  multimeterDisplay: {
    visible: boolean;
    valueText: string;
    label: string;
    isLive: boolean;
  };
  /** Derived live metrics */
  lampLit: boolean;
  socketHasPower: boolean;
  washerHasPower: boolean;
  currentLightA: number;
  currentSocketA: number;
  currentWasherA: number;
  totalCurrentA: number;
  totalPowerW: number;
  rcdDiffMa: number;
}

export interface MissionStep {
  id: string;
  title: string;
  why: string;
  requiredTool: ElectricianTool;
  targetHitId: string; // Matches userData.hitId in 3D scene!
  cameraFocus: CameraFocusId;
  recommendedWallLayer?: WallLayerMode;
  checkDone: (s: ApartmentSimState) => boolean;
}

export interface MissionDef {
  id: string;
  number: number; // 1..5, 6 = free mode
  shortTitle: string;
  title: string;
  summary: string;
  initialFocus: CameraFocusId;
  /** Creates exact clean starting hardware state for this mission */
  createInitialState: () => ApartmentSimState;
  steps: MissionStep[];
  /** Extra live fault-test buttons shown in Mission 5 & Free mode */
  allowFaultControls?: boolean;
}

export interface SimToast {
  id: number;
  severity: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  text: string;
}

export interface ToolAnimRequest {
  id: number;
  tool: ElectricianTool;
  position: [number, number, number];
  normal?: [number, number, number];
  duration: number;
}
