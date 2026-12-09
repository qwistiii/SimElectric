import {
  APPLIANCE_PRESETS,
  CROSS_SECTION_META,
  getComponentTerminals,
  getTerminalWorldPos,
} from './componentDefs';
import type {
  ComponentConfig,
  ComponentRuntimeState,
  LessonDef,
  SimEvent,
  SimulationSnapshot,
  SparkEvent,
  TerminalRuntimeState,
  WireConnection,
  WireRuntimeState,
} from './types';

interface GraphEdge {
  to: string;
  wireId?: string;
  compId?: string;
  /** Used to distinguish L vs N pole traversal inside 2-pole devices */
  pole?: 'L' | 'N' | 'internal';
  /** +1 if edge matches wire from->to, -1 if to->from */
  wireDir?: 1 | -1;
}

export function tKey(compId: string, termId: string): string {
  return `${compId}:${termId}`;
}

export function createInitialRuntime(
  lesson: LessonDef
): {
  components: Record<string, ComponentRuntimeState>;
  wireTemps: Record<string, number>;
} {
  const components: Record<string, ComponentRuntimeState> = {};
  for (const c of lesson.components) {
    components[c.id] = {
      id: c.id,
      isOn: c.initialOn ?? true,
      position2Way: 0,
      tripped: null,
      thermalLoad: 0,
      currentAmps: 0,
      currentL: 0,
      currentN: 0,
      diffMa: 0,
      isPowered: false,
      brightness: 0,
      powerDrawW: 0,
      appliance: c.appliance ?? 'none',
      applianceOn: c.appliance !== undefined && c.appliance !== 'none',
      fault: 'none',
      chassisLive: false,
      dangerousPhaseWhenOff: false,
      measuredVoltage: 230,
      ratingAmps: c.ratingAmps ?? 16,
    };
  }
  return { components, wireTemps: {} };
}

interface StepResult {
  snapshot: SimulationSnapshot;
  events: Omit<SimEvent, 'id' | 'timestamp'>[];
  sparks: Omit<SparkEvent, 'id'>[];
}

function buildAdjacency(
  configs: ComponentConfig[],
  states: Record<string, ComponentRuntimeState>,
  wires: WireConnection[],
  includeFaultShorts: boolean
): Map<string, GraphEdge[]> {
  const adj = new Map<string, GraphEdge[]>();
  const addEdge = (a: string, b: string, edgeA: Omit<GraphEdge, 'to'>, edgeB?: Omit<GraphEdge, 'to'>) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, ...edgeA });
    adj.get(b)!.push({ to: a, ...(edgeB ?? edgeA) });
  };

  for (const w of wires) {
    const a = tKey(w.fromCompId, w.fromTermId);
    const b = tKey(w.toCompId, w.toTermId);
    addEdge(a, b, { wireId: w.id, wireDir: 1 }, { wireId: w.id, wireDir: -1 });
  }

  for (const c of configs) {
    const st = states[c.id];
    if (!st) continue;
    switch (c.kind) {
      case 'mcb1p':
        if (st.isOn && !st.tripped) {
          addEdge(tKey(c.id, 'in'), tKey(c.id, 'out'), { compId: c.id, pole: 'L' });
        }
        break;
      case 'mcb2p':
        if (st.isOn && !st.tripped) {
          addEdge(tKey(c.id, 'L_in'), tKey(c.id, 'L_out'), { compId: c.id, pole: 'L' });
          addEdge(tKey(c.id, 'N_in'), tKey(c.id, 'N_out'), { compId: c.id, pole: 'N' });
        }
        break;
      case 'rkn':
        // Neutral passes continuously through RKN
        addEdge(tKey(c.id, 'N_in'), tKey(c.id, 'N_out'), { compId: c.id, pole: 'N' });
        if (st.isOn && !st.tripped) {
          addEdge(tKey(c.id, 'L_in'), tKey(c.id, 'L_out'), { compId: c.id, pole: 'L' });
        }
        break;
      case 'rcd':
        if (st.isOn && !st.tripped) {
          addEdge(tKey(c.id, 'L_in'), tKey(c.id, 'L_out'), { compId: c.id, pole: 'L' });
          addEdge(tKey(c.id, 'N_in'), tKey(c.id, 'N_out'), { compId: c.id, pole: 'N' });
        }
        break;
      case 'busbarN':
      case 'busbarPE': {
        const count = c.ports ?? 4;
        for (let i = 1; i < count; i++) {
          addEdge(tKey(c.id, `p${i}`), tKey(c.id, `p${i + 1}`), { compId: c.id, pole: 'internal' });
        }
        break;
      }
      case 'wago':
        addEdge(tKey(c.id, 'p1'), tKey(c.id, 'p2'), { compId: c.id, pole: 'internal' });
        addEdge(tKey(c.id, 'p2'), tKey(c.id, 'p3'), { compId: c.id, pole: 'internal' });
        break;
      case 'switch1p':
        if (st.isOn) {
          addEdge(tKey(c.id, 'in'), tKey(c.id, 'out'), { compId: c.id, pole: 'internal' });
        }
        break;
      case 'switch2way':
        if (st.position2Way === 0) {
          addEdge(tKey(c.id, 'com'), tKey(c.id, 't1'), { compId: c.id, pole: 'internal' });
        } else {
          addEdge(tKey(c.id, 'com'), tKey(c.id, 't2'), { compId: c.id, pole: 'internal' });
        }
        break;
      case 'socket':
        if (includeFaultShorts) {
          if (st.fault === 'short_ln') {
            addEdge(tKey(c.id, 'L'), tKey(c.id, 'N'), { compId: c.id, pole: 'internal' });
          } else if (st.fault === 'chassis_fault') {
            // Phase touches metal chassis -> directly connected to socket PE clips!
            addEdge(tKey(c.id, 'L'), tKey(c.id, 'PE'), { compId: c.id, pole: 'internal' });
          }
        }
        break;
      default:
        break;
    }
  }
  return adj;
}

function bfsReachable(adj: Map<string, GraphEdge[]>, start: string): Set<string> {
  const visited = new Set<string>();
  const q: string[] = [start];
  visited.add(start);
  while (q.length > 0) {
    const cur = q.shift()!;
    const edges = adj.get(cur);
    if (!edges) continue;
    for (const e of edges) {
      if (!visited.has(e.to)) {
        visited.add(e.to);
        q.push(e.to);
      }
    }
  }
  return visited;
}

function bfsPath(
  adj: Map<string, GraphEdge[]>,
  start: string,
  target: string
): GraphEdge[] | null {
  if (start === target) return [];
  const prev = new Map<string, { from: string; edge: GraphEdge }>();
  const visited = new Set<string>([start]);
  const q: string[] = [start];
  while (q.length > 0) {
    const cur = q.shift()!;
    const edges = adj.get(cur);
    if (!edges) continue;
    for (const e of edges) {
      if (visited.has(e.to)) continue;
      visited.add(e.to);
      prev.set(e.to, { from: cur, edge: e });
      if (e.to === target) {
        const path: GraphEdge[] = [];
        let node = target;
        while (node !== start) {
          const step = prev.get(node)!;
          path.push(step.edge);
          node = step.from;
        }
        path.reverse();
        return path;
      }
      q.push(e.to);
    }
  }
  return null;
}

export function stepSimulation(
  configs: ComponentConfig[],
  states: Record<string, ComponentRuntimeState>,
  wires: WireConnection[],
  wireTemps: Record<string, number>,
  supplyVoltage: number,
  dt: number
): StepResult {
  const events: Omit<SimEvent, 'id' | 'timestamp'>[] = [];
  const sparks: Omit<SparkEvent, 'id'>[] = [];
  const configMap = new Map<string, ComponentConfig>();
  for (const c of configs) configMap.set(c.id, c);

  const source = configs.find((c) => c.kind === 'source');
  const srcL = source ? tKey(source.id, 'L') : '';
  const srcN = source ? tKey(source.id, 'N') : '';
  const srcPE = source && source.hasPE ? tKey(source.id, 'PE') : '';

  // Reset per-tick instantaneous readings
  for (const c of configs) {
    const st = states[c.id];
    if (!st) continue;
    st.currentAmps = 0;
    st.currentL = 0;
    st.currentN = 0;
    st.diffMa = 0;
    st.isPowered = false;
    st.powerDrawW = 0;
    st.chassisLive = false;
    st.dangerousPhaseWhenOff = false;
  }

  // 1) Check Voltage Relays (РКН) first so overvoltage trips BEFORE loads burn
  if (source) {
    const preAdj = buildAdjacency(configs, states, wires, false);
    const preL = bfsReachable(preAdj, srcL);
    const preN = bfsReachable(preAdj, srcN);
    for (const c of configs) {
      if (c.kind !== 'rkn') continue;
      const st = states[c.id];
      const hasInputPower = preL.has(tKey(c.id, 'L_in')) && preN.has(tKey(c.id, 'N_in'));
      st.measuredVoltage = hasInputPower ? supplyVoltage : 0;
      if (hasInputPower) {
        if (supplyVoltage > 253) {
          if (st.tripped !== 'overvoltage') {
            st.tripped = 'overvoltage';
            st.isOn = false;
            events.push({
              severity: 'warning',
              title: `${c.label}: Защита от перенапряжения (${Math.round(supplyVoltage)} В)`,
              detail:
                'Напряжение превысило порог ГОСТ (253 В) — реле мгновенно отключило квартиру и спасло технику от сгорания!',
            });
          }
        } else if (supplyVoltage < 195) {
          if (st.tripped !== 'undervoltage') {
            st.tripped = 'undervoltage';
            st.isOn = false;
            events.push({
              severity: 'warning',
              title: `${c.label}: Просадка напряжения (${Math.round(supplyVoltage)} В)`,
              detail:
                'Ниже 195 В — реле отключило нагрузку, чтобы компрессоры холодильника и двигатели не перегрелись.',
            });
          }
        } else if (st.tripped === 'overvoltage' || st.tripped === 'undervoltage') {
          st.tripped = null;
          st.isOn = true;
          events.push({
            severity: 'success',
            title: `${c.label}: Напряжение в норме (${Math.round(supplyVoltage)} В)`,
            detail: 'Реле напряжения автоматически восстановило подачу питания.',
          });
        }
      }
    }
  }

  // 2) Build full conductive graph (including active faults) and check SHORT CIRCUITS!
  let adj = buildAdjacency(configs, states, wires, true);
  let shortCircuitActive = false;
  let shortCircuitCompId: string | null = null;
  const shortedWireIds = new Set<string>();

  if (source) {
    // Check L -> N short and L -> PE short
    const shortToN = bfsPath(adj, srcL, srcN);
    const shortToPE = srcPE ? bfsPath(adj, srcL, srcPE) : null;
    const faultPath = shortToN ?? shortToPE;
    const isGroundFault = !shortToN && !!shortToPE;

    if (faultPath) {
      // Find all MCBs along this fault path
      const mcbsOnPath: ComponentConfig[] = [];
      let faultSocket: ComponentConfig | undefined;
      for (const edge of faultPath) {
        if (edge.wireId) shortedWireIds.add(edge.wireId);
        if (edge.compId) {
          const cc = configMap.get(edge.compId);
          if (cc && (cc.kind === 'mcb1p' || cc.kind === 'mcb2p')) {
            if (!mcbsOnPath.some((m) => m.id === cc.id)) mcbsOnPath.push(cc);
          }
          if (cc && cc.kind === 'socket' && cc.id) {
            faultSocket = cc;
          }
        }
      }

      if (mcbsOnPath.length > 0) {
        // Selectivity: trip the breaker with the lowest rating on the fault path!
        const minRating = Math.min(...mcbsOnPath.map((m) => states[m.id].ratingAmps));
        const toTrip = mcbsOnPath.filter((m) => states[m.id].ratingAmps === minRating);

        for (const m of toTrip) {
          const st = states[m.id];
          st.isOn = false;
          st.tripped = 'magnetic';
          shortCircuitCompId = m.id;
        }

        // Clear transient socket short/chassis fault visual after trip so user understands why it tripped
        const sparkOrigin = faultSocket
          ? faultSocket.position
          : toTrip[0].position;
        sparks.push({
          position: [sparkOrigin[0], sparkOrigin[1], sparkOrigin[2] + 2.5],
          intensity: 1.0,
        });

        const names = toTrip.map((m) => m.label).join(', ');
        if (isGroundFault) {
          events.push({
            severity: 'success',
            title: `Заземление PE сработало! Автомат ${names} отключился`,
            detail:
              'Фаза пробила на металлический корпус → ток мгновенно ушёл в жёлто-зелёный провод PE → электромагнитный расцепитель вырубил автомат за 0.01 с. Корпус безопасен!',
          });
        } else {
          events.push({
            severity: 'danger',
            title: `Короткое замыкание! Сработал ${names}`,
            detail:
              'Фаза L напрямую замкнулась на ноль N (ток > 300 А). Электромагнитная катушка внутри автомата мгновенно разорвала цепь.',
          });
        }

        // Rebuild graph after breaker tripped!
        adj = buildAdjacency(configs, states, wires, true);
      } else {
        // No breaker in series -> active dangerous short!
        shortCircuitActive = true;
        sparks.push({
          position: [source.position[0], source.position[1] - 2.0, source.position[2] + 2.5],
          intensity: 1.0,
        });
      }
    }
  }

  // 3) Compute steady potentials (Phase L, Neutral N, Ground PE)
  const reachL = source ? bfsReachable(adj, srcL) : new Set<string>();
  const reachN = source ? bfsReachable(adj, srcN) : new Set<string>();
  const reachPE = source && srcPE ? bfsReachable(adj, srcPE) : new Set<string>();

  const terminals: Record<string, TerminalRuntimeState> = {};
  for (const c of configs) {
    for (const t of getComponentTerminals(c)) {
      const k = tKey(c.id, t.id);
      const hasPhase = reachL.has(k);
      const hasNeutral = reachN.has(k);
      const hasPE = reachPE.has(k);
      terminals[k] = {
        key: k,
        hasPhase,
        hasNeutral,
        hasPE,
        voltageToGround: hasPhase ? supplyVoltage : 0,
      };
    }
  }

  // 4) Prepare per-wire runtime metrics
  const wireStates: Record<string, WireRuntimeState> = {};
  for (const w of wires) {
    const a = tKey(w.fromCompId, w.fromTermId);
    const b = tKey(w.toCompId, w.toTermId);
    const hasPhase = reachL.has(a) || reachL.has(b);
    const hasNeutral = reachN.has(a) || reachN.has(b);
    const hasPE = reachPE.has(a) || reachPE.has(b);

    let colorWarning: string | undefined;
    if (hasPhase && w.role === 'N') {
      colorWarning = 'Нарушение ГОСТ: синий провод (N) находится под фазой 230 В!';
    } else if (hasPhase && w.role === 'PE') {
      colorWarning = 'ОПАСНО (ГОСТ): жёлто-зелёный провод PE нельзя использовать для фазы!';
    } else if (hasPE && w.role !== 'PE' && !hasPhase) {
      colorWarning = 'Совет ГОСТ: для заземления PE всегда берите жёлто-зелёный провод.';
    }

    wireStates[w.id] = {
      id: w.id,
      hasPhase,
      hasNeutral,
      hasPE,
      currentAmps: 0,
      flowDir: 0,
      temperatureC: wireTemps[w.id] ?? 22,
      isShorted: shortCircuitActive && shortedWireIds.has(w.id),
      isOverheated: false,
      colorWarning,
    };
  }

  // Helper to attribute current along a traced path
  const addCurrentAlongPath = (path: GraphEdge[], amps: number, isReturnNeutral: boolean) => {
    for (const edge of path) {
      if (edge.wireId && wireStates[edge.wireId]) {
        const ws = wireStates[edge.wireId];
        ws.currentAmps += amps;
        // Flow direction along the edge traversal
        ws.flowDir = edge.wireDir ?? 1;
      }
      if (edge.compId && states[edge.compId]) {
        const cst = states[edge.compId];
        const cfg = configMap.get(edge.compId);
        if (cfg?.kind === 'rcd') {
          if (edge.pole === 'L') {
            cst.currentL += amps;
          } else if (edge.pole === 'N') {
            cst.currentN += amps;
          }
          cst.currentAmps = Math.max(cst.currentL, cst.currentN);
        } else if (cfg?.kind === 'mcb2p' || cfg?.kind === 'rkn') {
          if (edge.pole === 'L') {
            cst.currentL += amps;
          } else if (edge.pole === 'N') {
            cst.currentN += amps;
          }
          cst.currentAmps = Math.max(cst.currentL, cst.currentN);
        } else if (!isReturnNeutral || cfg?.kind === 'mcb1p') {
          cst.currentAmps += amps;
        }
      }
    }
  };

  let totalCurrentAmps = 0;
  let totalPowerW = 0;

  // 5) Evaluate Loads (Lamps & Sockets)
  if (source && !shortCircuitActive) {
    const vScale = supplyVoltage / 230;

    for (const c of configs) {
      const st = states[c.id];
      if (!st) continue;

      if (c.kind === 'lamp') {
        const kL = tKey(c.id, 'L');
        const kN = tKey(c.id, 'N');
        const lHasPhase = reachL.has(kL);
        const nHasPhase = reachL.has(kN);
        const lHasNeutral = reachN.has(kL);
        const nHasNeutral = reachN.has(kN);

        let phaseTerm: string | null = null;
        let neutralTerm: string | null = null;
        if (lHasPhase && nHasNeutral) {
          phaseTerm = kL;
          neutralTerm = kN;
        } else if (nHasPhase && lHasNeutral) {
          phaseTerm = kN;
          neutralTerm = kL;
        }

        if (phaseTerm && neutralTerm) {
          const pNom = c.powerW ?? 100;
          const power = pNom * vScale * vScale;
          const amps = supplyVoltage > 1 ? power / supplyVoltage : 0;
          st.isPowered = true;
          st.powerDrawW = power;
          st.currentAmps = amps;
          st.brightness = Math.min(1.25, Math.max(0.2, vScale));
          totalPowerW += power;
          totalCurrentAmps += amps;

          const pPath = bfsPath(adj, srcL, phaseTerm);
          const nPath = bfsPath(adj, neutralTerm, srcN);
          if (pPath) addCurrentAlongPath(pPath, amps, false);
          if (nPath) addCurrentAlongPath(nPath, amps, true);
        } else {
          st.brightness = 0;
          // Crucial safety check: lamp is off, yet 230V phase is still sitting on the socket!
          if (lHasPhase || nHasPhase) {
            st.dangerousPhaseWhenOff = true;
          }
        }
      }

      if (c.kind === 'socket') {
        const kL = tKey(c.id, 'L');
        const kN = tKey(c.id, 'N');
        const kPE = tKey(c.id, 'PE');
        const lHasPhase = reachL.has(kL);
        const nHasPhase = reachL.has(kN);
        const lHasNeutral = reachN.has(kL);
        const nHasNeutral = reachN.has(kN);
        const peConnected = reachPE.has(kPE);

        // Dangerous ungrounded chassis fault!
        if (st.fault === 'chassis_fault' && (lHasPhase || nHasPhase) && !peConnected) {
          st.chassisLive = true;
        }

        // Leakage 35 mA to earth (human touch / damp heater element)
        if (st.fault === 'leakage_35ma' && (lHasPhase || nHasPhase)) {
          const phaseTerm = lHasPhase ? kL : kN;
          const leakAmps = 0.035; // 35 mA > 30 mA RCD threshold!
          const pPath = bfsPath(adj, srcL, phaseTerm);
          if (pPath) addCurrentAlongPath(pPath, leakAmps, false);
          totalCurrentAmps += leakAmps;
        }

        let phaseTerm: string | null = null;
        let neutralTerm: string | null = null;
        if (lHasPhase && nHasNeutral) {
          phaseTerm = kL;
          neutralTerm = kN;
        } else if (nHasPhase && lHasNeutral) {
          phaseTerm = kN;
          neutralTerm = kL;
        }

        if (phaseTerm && neutralTerm && st.appliance !== 'none' && st.applianceOn) {
          const preset = APPLIANCE_PRESETS[st.appliance];
          const power = preset.powerW * vScale * vScale;
          const amps = supplyVoltage > 1 ? power / supplyVoltage : 0;
          st.isPowered = true;
          st.powerDrawW = power;
          st.currentAmps = amps;
          totalPowerW += power;
          totalCurrentAmps += amps;

          const pPath = bfsPath(adj, srcL, phaseTerm);
          const nPath = bfsPath(adj, neutralTerm, srcN);
          if (pPath) addCurrentAlongPath(pPath, amps, false);
          if (nPath) addCurrentAlongPath(nPath, amps, true);
        }
      }
    }
  }

  // 6) Check RCD Differential Current Balance (ΔI = |I_L - I_N|)
  for (const c of configs) {
    if (c.kind !== 'rcd') continue;
    const st = states[c.id];
    if (!st.isOn || st.tripped) continue;
    const threshold = c.leakageMa ?? 30;
    st.diffMa = Math.abs(st.currentL - st.currentN) * 1000;
    if (st.diffMa >= threshold) {
      st.isOn = false;
      st.tripped = 'leakage';
      sparks.push({
        position: [c.position[0], c.position[1], c.position[2] + 3.0],
        intensity: 0.45,
      });
      if (st.diffMa > 200) {
        events.push({
          severity: 'warning',
          title: `${c.label} выбило: ноль N подключён в обход УЗО!`,
          detail: `По фазе через УЗО ушло ${st.currentL.toFixed(1)} А, а по нулю вернулось ${st.currentN.toFixed(1)} А (разница ${Math.round(st.diffMa)} мА). После УЗО у нагрузки должна быть своя шина N!`,
        });
      } else {
        events.push({
          severity: 'success',
          title: `${c.label} спасло от утечки! (ΔI = ${Math.round(st.diffMa)} мА)`,
          detail: `УЗО засекло утечку тока ${Math.round(st.diffMa)} мА (порог ${threshold} мА) и мгновенно обесточило линию за 0.02 с — человек в безопасности.`,
        });
      }
    }
  }

  // 7) Thermal Overload for MCBs + Realistic Wire Temperature Heating
  for (const c of configs) {
    if (c.kind !== 'mcb1p' && c.kind !== 'mcb2p') continue;
    const st = states[c.id];
    if (!st.isOn || st.tripped) {
      st.thermalLoad = Math.max(0, st.thermalLoad - dt * 0.25);
      continue;
    }
    const ratio = st.currentAmps / Math.max(1, st.ratingAmps);
    if (ratio >= 5.0) {
      st.isOn = false;
      st.tripped = 'magnetic';
      st.thermalLoad = 0;
      sparks.push({ position: [c.position[0], c.position[1], c.position[2] + 3.0], intensity: 0.9 });
      events.push({
        severity: 'danger',
        title: `${c.label}: Мгновенное отключение (сверхток ${st.currentAmps.toFixed(1)} А)`,
        detail: 'Ток превысил номинал в 5+ раз — сработал электромагнитный расцепитель.',
      });
    } else if (ratio > 1.13) {
      // Accelerated I²t thermal curve so user visibly watches the bimetal strip bend in ~3-6 sec
      const heatRate = 0.22 * (ratio * ratio - 1.05);
      st.thermalLoad = Math.min(1, st.thermalLoad + dt * heatRate);
      if (st.thermalLoad >= 1) {
        st.isOn = false;
        st.tripped = 'thermal';
        events.push({
          severity: 'warning',
          title: `${c.label}: Тепловое отключение от перегрузки!`,
          detail: `Ток ${st.currentAmps.toFixed(1)} А превысил номинал C${st.ratingAmps}. Биметаллическая пластина внутри нагрелась, изогнулась и выключила автомат, защитив кабель.`,
        });
      }
    } else {
      st.thermalLoad = Math.max(0, st.thermalLoad - dt * 0.2);
    }
  }

  let maxWireTempC = 22;
  const activeWarnings: string[] = [];
  let warnedOverheat = false;

  for (const w of wires) {
    const ws = wireStates[w.id];
    const meta = CROSS_SECTION_META[w.crossSection];
    const ratio = ws.currentAmps / meta.safeAmps;
    let targetTemp = 22;
    if (ws.isShorted) {
      targetTemp = 180;
    } else if (ratio <= 1.0) {
      targetTemp = 22 + 34 * ratio * ratio;
    } else {
      targetTemp = 56 + 125 * (ratio - 0.92);
    }
    targetTemp = Math.min(180, targetTemp);

    const prev = wireTemps[w.id] ?? 22;
    const rate = targetTemp > prev ? 0.55 : 0.4;
    const next = prev + (targetTemp - prev) * Math.min(1, dt * rate);
    wireTemps[w.id] = next;
    ws.temperatureC = next;
    if (next > maxWireTempC) maxWireTempC = next;

    if (next > 85) {
      ws.isOverheated = true;
      if (!warnedOverheat) {
        warnedOverheat = true;
        activeWarnings.push(
          `Перегрев кабеля ${meta.label} (${Math.round(next)} °C)! Ток ${ws.currentAmps.toFixed(1)} А выше допустимого (${meta.safeAmps} А) — нужен автомат ${meta.recommendedBreaker}.`
        );
      }
    }
    if (ws.colorWarning && !activeWarnings.includes(ws.colorWarning)) {
      activeWarnings.push(ws.colorWarning);
    }
  }

  // Check dangerous states across components for live warnings
  for (const c of configs) {
    const st = states[c.id];
    if (st.dangerousPhaseWhenOff) {
      activeWarnings.push(
        `Опасная схема: ${c.label} не горит, но на патроне осталась фаза 230 В! Выключатель должен разрывать Фазу (L), а не Ноль (N).`
      );
    }
    if (st.chassisLive) {
      activeWarnings.push(
        `ОПАСНОСТЬ ПОРАЖЕНИЯ ТОКОМ: на металлическом корпусе (${c.label}) фаза 230 В! Подключите жёлто-зелёный провод заземления PE.`
      );
    }
  }

  if (shortCircuitActive) {
    activeWarnings.push(
      'КОРОТКОЕ ЗАМЫКАНИЕ без автомата защиты! Фаза L соединена напрямую с нулём N — удалите лишний провод!'
    );
  }

  // Keep source component readout synced
  if (source && states[source.id]) {
    states[source.id].currentAmps = totalCurrentAmps;
    states[source.id].powerDrawW = totalPowerW;
    states[source.id].measuredVoltage = supplyVoltage;
  }

  return {
    snapshot: {
      supplyVoltage,
      totalCurrentAmps,
      totalPowerW,
      maxWireTempC,
      components: states,
      wires: wireStates,
      terminals,
      shortCircuitActive,
      shortCircuitCompId,
      activeWarnings,
    },
    events,
    sparks,
  };
}

export function getComponentWorldCenter(comp: ComponentConfig): [number, number, number] {
  return [...comp.position];
}

export function getTerminalPosition(
  configs: ComponentConfig[],
  compId: string,
  termId: string
): [number, number, number] | null {
  const c = configs.find((x) => x.id === compId);
  if (!c) return null;
  return getTerminalWorldPos(c, termId);
}
