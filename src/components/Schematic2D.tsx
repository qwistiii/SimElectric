import React from 'react';
import { X } from 'lucide-react';
import { getTerminalWorldPos, WIRE_ROLE_META } from '../sim/componentDefs';
import type { LessonDef, SimulationSnapshot, WireConnection } from '../sim/types';

interface Schematic2DProps {
  lesson: LessonDef;
  wires: WireConnection[];
  snapshot: SimulationSnapshot | null;
  onClose: () => void;
}

/**
 * Live-synchronized 2D Russian GOST 2.755 / IEC 60617 electrical schematic!
 * Maps exact 3D component coordinates into clean orthographic blueprint space so
 * beginners immediately see the 1-to-1 link between physical hardware and schematic symbols.
 */
export const Schematic2D: React.FC<Schematic2DProps> = ({
  lesson,
  wires,
  snapshot,
  onClose,
}) => {
  const [bw, bh] = lesson.boardSize;
  const pad = 6;
  const vbW = bw + pad * 2;
  const vbH = bh + pad * 2;

  // Convert board coords (x right, y up) to SVG coords (x right, y down)
  const toSvg = (x: number, y: number): [number, number] => [
    x + bw / 2 + pad,
    bh / 2 - y + pad,
  ];

  return (
    <div className="schematic-overlay" role="dialog" aria-label="2D схема по ГОСТ">
      <div className="schematic-header">
        <div>
          <span className="schematic-title">2D-схема (ГОСТ 2.755)</span>
          <span className="schematic-sub">Синхронизирована с 3D-стендом в реальном времени</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть схему">
          <X size={18} />
        </button>
      </div>

      <div className="schematic-canvas">
        <svg viewBox={`0 0 ${vbW} ${vbH}`} className="schematic-svg">
          <defs>
            <pattern id="bpGrid" width="4" height="4" patternUnits="userSpaceOnUse">
              <path
                d="M 4 0 L 0 0 0 4"
                fill="none"
                stroke="rgba(148, 163, 184, 0.1)"
                strokeWidth="0.14"
              />
            </pattern>
          </defs>

          <rect x={0} y={0} width={vbW} height={vbH} fill="#10151D" />
          <rect x={0} y={0} width={vbW} height={vbH} fill="url(#bpGrid)" />

          {/* Wires rendered cleanly in orthogonal/curved blueprint paths */}
          {wires.map((w) => {
            const cA = lesson.components.find((c) => c.id === w.fromCompId);
            const cB = lesson.components.find((c) => c.id === w.toCompId);
            if (!cA || !cB) return null;

            const pA = getTerminalWorldPos(cA, w.fromTermId);
            const pB = getTerminalWorldPos(cB, w.toTermId);
            const [x1, y1] = toSvg(pA[0], pA[1]);
            const [x2, y2] = toSvg(pB[0], pB[1]);

            const midY = (y1 + y2) * 0.5 + (w.role === 'N' ? 1.2 : w.role === 'PE' ? 2.4 : -0.6);
            const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${x1.toFixed(2)} ${midY.toFixed(2)}, ${x2.toFixed(2)} ${midY.toFixed(2)}, ${x2.toFixed(2)} ${y2.toFixed(2)}`;

            const ws = snapshot?.wires[w.id];
            const flowing = (ws?.currentAmps ?? 0) > 0.02;
            const shorted = !!ws?.isShorted;
            const color = shorted
              ? '#EF4444'
              : w.role === 'L'
                ? '#C87844'
                : w.role === 'L_SW'
                  ? '#E2DFD7'
                  : w.role === 'N'
                    ? '#3B82F6'
                    : '#84CC16';

            return (
              <g key={w.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={flowing ? 0.52 : 0.36}
                  strokeDasharray={w.role === 'PE' ? '1.2 0.7' : undefined}
                  opacity={flowing ? 1 : 0.75}
                />
                {flowing && (
                  <path
                    d={d}
                    fill="none"
                    stroke={ws?.hasPhase ? '#FDE047' : '#7DD3FC'}
                    strokeWidth={0.42}
                    strokeDasharray="1.1 1.6"
                    className={ws?.flowDir === -1 ? 'svg-flow-rev' : 'svg-flow-fwd'}
                  />
                )}
              </g>
            );
          })}

          {/* GOST Electrical Symbols */}
          {lesson.components.map((comp) => {
            const [cx, cy] = toSvg(comp.position[0], comp.position[1]);
            const st = snapshot?.components[comp.id];

            return (
              <g key={comp.id} transform={`translate(${cx.toFixed(2)}, ${cy.toFixed(2)})`}>
                {/* Source */}
                {comp.kind === 'source' && (
                  <g>
                    <rect
                      x={-3.2}
                      y={-2.1}
                      width={6.4}
                      height={4.2}
                      rx={0.5}
                      fill="#1B2432"
                      stroke="#F59E0B"
                      strokeWidth={0.28}
                    />
                    <text x={0} y={-0.3} textAnchor="middle" fill="#F8FAFC" fontSize="1.35" fontWeight="700">
                      ~{Math.round(snapshot?.supplyVoltage ?? 230)}В
                    </text>
                    <text x={0} y={1.25} textAnchor="middle" fill="#94A3B8" fontSize="0.95">
                      50 Гц {comp.hasPE ? 'L·N·PE' : 'L·N'}
                    </text>
                  </g>
                )}

                {/* MCB 1P / 2P */}
                {(comp.kind === 'mcb1p' || comp.kind === 'mcb2p') && (
                  <g>
                    <rect
                      x={comp.kind === 'mcb2p' ? -2.2 : -1.4}
                      y={-3.8}
                      width={comp.kind === 'mcb2p' ? 4.4 : 2.8}
                      height={7.6}
                      rx={0.35}
                      fill="#161D29"
                      stroke={st?.tripped ? '#EF4444' : st?.isOn ? '#22C55E' : '#64748B'}
                      strokeWidth={0.28}
                    />
                    {/* GOST QF switch contact blade */}
                    <line x1={0} y1={-3.5} x2={0} y2={-1.4} stroke="#E2E8F0" strokeWidth={0.26} />
                    <line
                      x1={0}
                      y1={1.4}
                      x2={st?.isOn && !st?.tripped ? 0 : -1.05}
                      y2={-1.3}
                      stroke={st?.isOn && !st?.tripped ? '#22C55E' : '#EF4444'}
                      strokeWidth={0.32}
                    />
                    <line x1={0} y1={1.4} x2={0} y2={3.5} stroke="#E2E8F0" strokeWidth={0.26} />
                    <text x={0} y={-4.4} textAnchor="middle" fill="#F8FAFC" fontSize="1.05" fontWeight="700">
                      C{st?.ratingAmps ?? comp.ratingAmps}
                    </text>
                  </g>
                )}

                {/* RCD (УЗО) */}
                {comp.kind === 'rcd' && (
                  <g>
                    <rect
                      x={-2.3}
                      y={-3.8}
                      width={4.6}
                      height={7.6}
                      rx={0.35}
                      fill="#161D29"
                      stroke={st?.tripped ? '#EF4444' : '#38BDF8'}
                      strokeWidth={0.28}
                    />
                    {/* Differential toroid symbol */}
                    <ellipse cx={0} cy={0.2} rx={1.55} ry={0.75} fill="none" stroke="#38BDF8" strokeWidth={0.22} />
                    <line x1={-1} y1={-3.5} x2={-1} y2={-1.2} stroke="#C87844" strokeWidth={0.25} />
                    <line x1={-1} y1={1.2} x2={st?.isOn && !st?.tripped ? -1 : -1.75} y2={-1.1} stroke="#C87844" strokeWidth={0.28} />
                    <line x1={-1} y1={1.2} x2={-1} y2={3.5} stroke="#C87844" strokeWidth={0.25} />
                    <line x1={1} y1={-3.5} x2={1} y2={-1.2} stroke="#3B82F6" strokeWidth={0.25} />
                    <line x1={1} y1={1.2} x2={st?.isOn && !st?.tripped ? 1 : 0.25} y2={-1.1} stroke="#3B82F6" strokeWidth={0.28} />
                    <line x1={1} y1={1.2} x2={1} y2={3.5} stroke="#3B82F6" strokeWidth={0.25} />
                    <text x={0} y={-4.4} textAnchor="middle" fill="#7DD3FC" fontSize="1.15" fontWeight="700">
                      УЗО {comp.leakageMa ?? 30}мА
                    </text>
                  </g>
                )}

                {/* RKN (РКН) */}
                {comp.kind === 'rkn' && (
                  <g>
                    <rect
                      x={-2.3}
                      y={-3.8}
                      width={4.6}
                      height={7.6}
                      rx={0.35}
                      fill="#161D29"
                      stroke={st?.tripped ? '#EF4444' : '#F59E0B'}
                      strokeWidth={0.28}
                    />
                    <text x={0} y={-0.3} textAnchor="middle" fill="#F59E0B" fontSize="1.25" fontWeight="700">
                      U&lt;&gt;
                    </text>
                    <text x={0} y={1.3} textAnchor="middle" fill={st?.tripped ? '#FCA5A5' : '#E2E8F0'} fontSize="1.1">
                      {Math.round(st?.measuredVoltage ?? 230)}В
                    </text>
                    <text x={0} y={-4.4} textAnchor="middle" fill="#FBBF24" fontSize="1.15" fontWeight="700">
                      РКН
                    </text>
                  </g>
                )}

                {/* Busbar N / PE */}
                {(comp.kind === 'busbarN' || comp.kind === 'busbarPE') && (
                  <g>
                    <rect
                      x={-3.2}
                      y={-1.1}
                      width={6.4}
                      height={2.2}
                      rx={0.35}
                      fill={comp.kind === 'busbarN' ? '#172A46' : '#193524'}
                      stroke={comp.kind === 'busbarN' ? '#3B82F6' : '#84CC16'}
                      strokeWidth={0.28}
                    />
                    <text x={0} y={0.45} textAnchor="middle" fill="#F8FAFC" fontSize="1.15" fontWeight="700">
                      {comp.label}
                    </text>
                  </g>
                )}

                {/* WAGO */}
                {comp.kind === 'wago' && (
                  <g>
                    <rect
                      x={-2.0}
                      y={-1.15}
                      width={4.0}
                      height={2.3}
                      rx={0.3}
                      fill="#291B12"
                      stroke="#F05A18"
                      strokeWidth={0.26}
                    />
                    <line x1={-1.2} y1={0} x2={1.2} y2={0} stroke="#FB923C" strokeWidth={0.32} />
                    <text x={0} y={-1.65} textAnchor="middle" fill="#FDBA74" fontSize="1.05" fontWeight="600">
                      {comp.label}
                    </text>
                  </g>
                )}

                {/* 1P Switch */}
                {comp.kind === 'switch1p' && (
                  <g>
                    <circle cx={0} cy={0} r={2.4} fill="#161D29" stroke="#94A3B8" strokeWidth={0.26} />
                    <circle cx={-1.1} cy={0.3} r={0.32} fill="#E2E8F0" />
                    <circle cx={1.1} cy={0.3} r={0.32} fill="#E2E8F0" />
                    <line
                      x1={-1.1}
                      y1={0.3}
                      x2={1.05}
                      y2={st?.isOn ? 0.3 : -1.1}
                      stroke={st?.isOn ? '#F59E0B' : '#94A3B8'}
                      strokeWidth={0.34}
                    />
                    <text x={0} y={3.8} textAnchor="middle" fill="#E2E8F0" fontSize="1.2" fontWeight="600">
                      SA {comp.label}
                    </text>
                  </g>
                )}

                {/* 2-Way Switch */}
                {comp.kind === 'switch2way' && (
                  <g>
                    <circle cx={0} cy={0} r={2.6} fill="#161D29" stroke="#38BDF8" strokeWidth={0.26} />
                    <circle cx={0} cy={-1.2} r={0.3} fill="#F59E0B" />
                    <circle cx={-1.2} cy={1.1} r={0.3} fill="#E2E8F0" />
                    <circle cx={1.2} cy={1.1} r={0.3} fill="#E2E8F0" />
                    <line
                      x1={0}
                      y1={-1.2}
                      x2={st?.position2Way === 0 ? -1.2 : 1.2}
                      y2={1.1}
                      stroke="#38BDF8"
                      strokeWidth={0.36}
                    />
                    <text x={0} y={4.2} textAnchor="middle" fill="#E2E8F0" fontSize="1.15" fontWeight="600">
                      {comp.label}
                    </text>
                  </g>
                )}

                {/* Lamp (EL — GOST circle with X) */}
                {comp.kind === 'lamp' && (
                  <g>
                    <circle
                      cx={0}
                      cy={0}
                      r={2.5}
                      fill={st?.isPowered ? 'rgba(250, 204, 21, 0.25)' : '#161D29'}
                      stroke={
                        st?.dangerousPhaseWhenOff
                          ? '#EF4444'
                          : st?.isPowered
                            ? '#FACC15'
                            : '#94A3B8'
                      }
                      strokeWidth={0.32}
                    />
                    <line x1={-1.75} y1={-1.75} x2={1.75} y2={1.75} stroke={st?.isPowered ? '#FDE047' : '#CBD5E1'} strokeWidth={0.28} />
                    <line x1={1.75} y1={-1.75} x2={-1.75} y2={1.75} stroke={st?.isPowered ? '#FDE047' : '#CBD5E1'} strokeWidth={0.28} />
                    <text x={0} y={-3.4} textAnchor="middle" fill="#F8FAFC" fontSize="1.2" fontWeight="700">
                      EL {comp.label}
                    </text>
                  </g>
                )}

                {/* Socket (XS — GOST Schuko symbol) */}
                {comp.kind === 'socket' && (
                  <g>
                    <rect
                      x={-2.8}
                      y={-2.5}
                      width={5.6}
                      height={5.0}
                      rx={0.5}
                      fill={st?.chassisLive ? 'rgba(239, 68, 68, 0.24)' : '#161D29'}
                      stroke={st?.chassisLive ? '#EF4444' : st?.isPowered ? '#22C55E' : '#94A3B8'}
                      strokeWidth={0.3}
                    />
                    {/* GOST semi-circle socket + PE bar */}
                    <path d="M -1.2 0.8 A 1.2 1.2 0 0 1 1.2 0.8" fill="none" stroke="#E2E8F0" strokeWidth={0.3} />
                    <line x1={0} y1={-0.4} x2={0} y2={-1.7} stroke="#84CC16" strokeWidth={0.28} />
                    <line x1={-1.0} y1={-1.7} x2={1.0} y2={-1.7} stroke="#84CC16" strokeWidth={0.28} />
                    <text x={0} y={4.0} textAnchor="middle" fill="#F8FAFC" fontSize="1.15" fontWeight="700">
                      XS {comp.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* GOST Wire Legend Footer */}
      <div className="schematic-legend">
        {(['L', 'L_SW', 'N', 'PE'] as const).map((r) => (
          <div key={r} className="legend-chip">
            <span
              className={`wire-swatch ${r === 'PE' ? 'swatch-pe' : ''}`}
              style={r === 'PE' ? undefined : { background: WIRE_ROLE_META[r].uiHex }}
            />
            <span>{WIRE_ROLE_META[r].name}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
