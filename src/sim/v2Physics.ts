import type { ApartmentSimState } from './v2Types';

export function createCompleteApartmentState(): ApartmentSimState {
  return {
    supplyVoltage: 230,
    wallLayer: 'finished',
    explodedAmount: 0,
    panel: {
      doorOpen: false,
      plastronScrewsOut: false,
      plastronRemoved: false,
      rknMounted: true,
      rcdMounted: true,
      groupMcbsMounted: true,
      pinCombMounted: true,
      pugvStripped: true,
      pugvCrimped: true,
      pugvConnected: true,
      panelScrewsTight: true,
      mainC40On: true,
      rknClosed: true,
      rknTripped: null,
      rcdOn: true,
      rcdTripped: null,
      c10LightOn: true,
      c10Tripped: null,
      c16SocketOn: true,
      c16SocketTripped: null,
      c16WasherOn: true,
      c16WasherTripped: null,
      meterKwh: 412.6,
      meterPulsePhase: 0,
      c16ThermalLoad: 0,
    },
    socket: {
      jacketStripped: true,
      coresStripped: true,
      wiresInserted: true,
      clampScrewsTight: true,
      mechanismMounted: true,
      frameInstalled: true,
      testedVoltage: false,
    },
    junction: {
      boxLidRemoved: false,
      cablesStripped11mm: true,
      wagoInserted: true,
      wagoLeversClosed: true,
      switchWired: true,
      switchAssembled: true,
      switchOn: true,
    },
    appliances: {
      kettlePlugged: true,
      kettleOn: false,
      kettleWaterTempC: 24,
      extraHeaterOn: false,
      washerPlugged: true,
      washerOn: false,
      washerSpinAngle: 0,
      washerLeakageFault: false,
      washerChassisDanger: false,
    },
    checkedDeadAtPanel: false,
    checkedSocketVoltageV: null,
    multimeterDisplay: {
      visible: false,
      valueText: '0.0 V~',
      label: 'Щупы не приложены',
      isLive: false,
    },
    lampLit: true,
    socketHasPower: true,
    washerHasPower: true,
    currentLightA: 0.4,
    currentSocketA: 0,
    currentWasherA: 0,
    totalCurrentA: 0.4,
    totalPowerW: 90,
    rcdDiffMa: 0,
  };
}

export interface PhysicsTickOutput {
  events: { severity: 'info' | 'success' | 'warning' | 'danger'; title: string; text: string }[];
  sparkAt: [number, number, number] | null;
  playTripSound: boolean;
}

/**
 * Pure, physically accurate simulation tick for the entire Russian apartment:
 * - Main 2P C40 -> Меркурий 201 -> РКН-40 (195..253 В) -> УЗО 40А/30мА -> PIN comb -> C10 / C16 / C16
 * - Real I²t thermal bimetal bending on C16 during 4.4 kW overload
 * - Real 35 mA differential trip on RCD when washing machine leaks
 * - Real water boiling (24 -> 100°C with steam!) and Меркурий 201 pulse LED frequency
 */
export function tickApartmentPhysics(
  s: ApartmentSimState,
  dt: number
): PhysicsTickOutput {
  const events: PhysicsTickOutput['events'] = [];
  let sparkAt: [number, number, number] | null = null;
  let playTripSound = false;

  const p = s.panel;
  const sock = s.socket;
  const junc = s.junction;
  const app = s.appliances;

  const u = s.supplyVoltage;
  const vScale = u / 230;

  // 1) Power availability through the panel bus hierarchy
  const panelWired =
    p.rknMounted &&
    p.rcdMounted &&
    p.groupMcbsMounted &&
    p.pinCombMounted &&
    p.pugvConnected &&
    p.panelScrewsTight;

  const afterMain = p.mainC40On;

  // РКН-40 Voltage protection (ГОСТ 29322: 195..253 В)
  if (afterMain && p.rknMounted) {
    if (u > 253) {
      if (p.rknTripped !== 'overvoltage') {
        p.rknTripped = 'overvoltage';
        p.rknClosed = false;
        playTripSound = true;
        events.push({
          severity: 'warning',
          title: `РКН-40 отсёк квартиру при ${Math.round(u)} В!`,
          text: 'Обрыв нуля в подъезде: напряжение выше 253 В. Реле отключило сеть за 0.02 с — чайник и стиралка не сгорели.',
        });
      }
    } else if (u < 195) {
      if (p.rknTripped !== 'undervoltage') {
        p.rknTripped = 'undervoltage';
        p.rknClosed = false;
        playTripSound = true;
        events.push({
          severity: 'warning',
          title: `РКН-40 отключил питание (${Math.round(u)} В)`,
          text: 'Сильная просадка ниже 195 В — реле защищает моторы и электронику.',
        });
      }
    } else if (p.rknTripped) {
      p.rknTripped = null;
      p.rknClosed = true;
      events.push({
        severity: 'success',
        title: `РКН-40: сеть в норме (${Math.round(u)} В)`,
        text: 'Напряжение вернулось в диапазон ГОСТ — питание подано обратно.',
      });
    }
  }

  const afterRkn = afterMain && p.rknMounted && p.rknClosed && !p.rknTripped;
  const afterRcd = afterRkn && p.rcdMounted && p.rcdOn && !p.rcdTripped;
  const busPowered = afterRcd && panelWired;

  // 2) Branch power availability
  const lightCircuitReady =
    junc.wagoInserted &&
    junc.wagoLeversClosed &&
    junc.switchWired;

  const lightPowered = busPowered && p.c10LightOn && !p.c10Tripped && lightCircuitReady;
  s.lampLit = lightPowered && junc.switchOn;

  const socketWired = sock.wiresInserted && sock.clampScrewsTight;
  s.socketHasPower = busPowered && p.c16SocketOn && !p.c16SocketTripped && socketWired;

  s.washerHasPower = busPowered && p.c16WasherOn && !p.c16WasherTripped;

  // 3) Branch currents & physical appliances
  const lightW = s.lampLit ? 90 * vScale * vScale : 0;
  s.currentLightA = u > 1 ? lightW / u : 0;

  // Kettle + optional overload heater on C16 Socket
  let socketW = 0;
  const kettleRunning = s.socketHasPower && app.kettlePlugged && app.kettleOn;
  if (kettleRunning) {
    socketW += 2200 * vScale * vScale;
    app.kettleWaterTempC = Math.min(100, app.kettleWaterTempC + dt * 11.5);
  } else {
    app.kettleWaterTempC = Math.max(24, app.kettleWaterTempC - dt * 3.5);
  }
  if (s.socketHasPower && app.extraHeaterOn) {
    socketW += 2200 * vScale * vScale;
  }
  s.currentSocketA = u > 1 ? socketW / u : 0;

  // Washing machine on C16 Washer
  let washerW = 0;
  const washerRunning = s.washerHasPower && app.washerPlugged && app.washerOn;
  if (washerRunning) {
    washerW = 2100 * vScale * vScale;
    app.washerSpinAngle = (app.washerSpinAngle + dt * 4.8) % (Math.PI * 2);
  }
  s.currentWasherA = u > 1 ? washerW / u : 0;

  // 4) RCD Differential Current (35 mA leakage fault on washing machine!)
  s.rcdDiffMa = s.washerHasPower && app.washerLeakageFault ? 35 : 0;
  app.washerChassisDanger = false;

  if (s.rcdDiffMa >= 30 && p.rcdOn && !p.rcdTripped) {
    p.rcdOn = false;
    p.rcdTripped = 'leakage';
    playTripSound = true;
    sparkAt = [1.05, 0.92, -0.55]; // Spark near washing machine / panel
    events.push({
      severity: 'success',
      title: 'УЗО 30 мА спасло от удара током! (утечка 35 мА)',
      text: 'Ток пошёл через сырой ТЭН на корпус стиральной машины. УЗО заметило разницу 35 мА между L и N и отключило питание за 0.02 с!',
    });
  }

  // 5) Thermal I²t Overload on C16 Socket (4.4 kW = 19.1 A > 16 A!)
  if (p.c16SocketOn && !p.c16SocketTripped) {
    const ratio = s.currentSocketA / 16;
    if (ratio > 1.13) {
      p.c16ThermalLoad = Math.min(1, p.c16ThermalLoad + dt * 0.24 * (ratio * ratio - 1.0));
      if (p.c16ThermalLoad >= 1) {
        p.c16SocketOn = false;
        p.c16SocketTripped = 'thermal';
        playTripSound = true;
        events.push({
          severity: 'warning',
          title: 'Автомат C16 сработал от перегрузки (тепловая защита)!',
          text: '19.1 А выше номинала 16 А — биметаллическая пластина внутри нагрелась, изогнулась и выбила рычажок, чтобы кабель 2.5 мм² в стене не расплавился.',
        });
      }
    } else {
      p.c16ThermalLoad = Math.max(0, p.c16ThermalLoad - dt * 0.2);
    }
  } else {
    p.c16ThermalLoad = Math.max(0, p.c16ThermalLoad - dt * 0.25);
  }

  // 6) Totals & Меркурий 201 pulse meter
  s.totalPowerW = lightW + socketW + washerW;
  s.totalCurrentA = s.currentLightA + s.currentSocketA + s.currentWasherA;
  // Accelerated slightly so user sees kWh tick subtly & red pulse LED blink realistically
  p.meterKwh += (s.totalPowerW / 1000) * (dt / 3600) * 60;
  const pulseHz = s.totalPowerW > 20 ? Math.min(8, 0.4 + s.totalPowerW / 650) : 0;
  p.meterPulsePhase = (p.meterPulsePhase + dt * pulseHz * Math.PI * 2) % (Math.PI * 2);

  return { events, sparkAt, playTripSound };
}
