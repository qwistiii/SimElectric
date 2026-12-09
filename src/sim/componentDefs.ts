import type {
  AppliancePreset,
  ComponentConfig,
  CrossSectionMm2,
  TerminalDef,
  WireRole,
} from './types';

export const WIRE_ROLE_META: Record<
  WireRole,
  {
    name: string;
    short: string;
    gostDesc: string;
    hex: string;
    uiHex: string;
    striped?: boolean;
  }
> = {
  L: {
    name: 'Фаза (L)',
    short: 'L',
    gostDesc: 'Коричневый — под напряжением 230 В (ГОСТ 33542)',
    hex: '#6E3B1E',
    uiHex: '#B86638',
  },
  L_SW: {
    name: 'Коммутация (L*)',
    short: 'L*',
    gostDesc: 'Белый / серый — фаза после выключателя',
    hex: '#D4CFC4',
    uiHex: '#D8D4CA',
  },
  N: {
    name: 'Ноль (N)',
    short: 'N',
    gostDesc: 'Синий — рабочий ноль, возврат тока',
    hex: '#1964C8',
    uiHex: '#3B82F6',
  },
  PE: {
    name: 'Земля (PE)',
    short: 'PE',
    gostDesc: 'Жёлто-зелёный — защитное заземление',
    hex: '#D4B61A',
    uiHex: '#84CC16',
    striped: true,
  },
};

/** Safe continuous ampacity (copper ВВГнг-LS in wall/conduit, ПУЭ табл. 1.3.4) */
export const CROSS_SECTION_META: Record<
  CrossSectionMm2,
  {
    label: string;
    safeAmps: number;
    maxPowerKw: number;
    recommendedBreaker: string;
    radiusCm: number;
    usage: string;
  }
> = {
  1.5: {
    label: '1.5 мм²',
    safeAmps: 15,
    maxPowerKw: 3.3,
    recommendedBreaker: 'C10',
    radiusCm: 0.145,
    usage: 'Освещение (до 2.2 кВт, автомат C10)',
  },
  2.5: {
    label: '2.5 мм²',
    safeAmps: 21,
    maxPowerKw: 4.6,
    recommendedBreaker: 'C16',
    radiusCm: 0.185,
    usage: 'Розетки (до 3.5 кВт, автомат C16)',
  },
  4.0: {
    label: '4.0 мм²',
    safeAmps: 27,
    maxPowerKw: 5.9,
    recommendedBreaker: 'C25',
    radiusCm: 0.225,
    usage: 'Духовка / кондиционер (автомат C25)',
  },
  6.0: {
    label: '6.0 мм²',
    safeAmps: 34,
    maxPowerKw: 7.5,
    recommendedBreaker: 'C32',
    radiusCm: 0.26,
    usage: 'Электроплита / ввод (автомат C32–C40)',
  },
};

export const APPLIANCE_PRESETS: Record<
  AppliancePreset,
  { name: string; powerW: number; icon: string; desc: string }
> = {
  none: { name: 'Нет нагрузки', powerW: 0, icon: '—', desc: 'Розетка свободна' },
  led: { name: 'LED-светильник', powerW: 90, icon: '💡', desc: '90 Вт (0.4 А)' },
  kettle: { name: 'Электрочайник', powerW: 2200, icon: '🫖', desc: '2.2 кВт (9.6 А)' },
  washer: { name: 'Стиральная машина', powerW: 2100, icon: '🫧', desc: '2.1 кВт (9.1 А), металлический корпус' },
  heater: { name: 'Обогреватель', powerW: 2000, icon: '🔥', desc: '2.0 кВт (8.7 А)' },
  combo_overload: {
    name: 'Чайник + Обогреватель',
    powerW: 4400,
    icon: '⚡',
    desc: '4.4 кВт (19.1 А) — перегрузка для C16!',
  },
};

export function getComponentTerminals(comp: ComponentConfig): TerminalDef[] {
  switch (comp.kind) {
    case 'source':
      if (comp.hasPE) {
        return [
          { id: 'L', label: 'Ввод Фаза L (230 В)', shortLabel: 'L', expectedRole: 'L', localPos: [-2.0, -2.1, 1.8], exitDir: [0, -1, 0] },
          { id: 'N', label: 'Ввод Ноль N', shortLabel: 'N', expectedRole: 'N', localPos: [0, -2.1, 1.8], exitDir: [0, -1, 0] },
          { id: 'PE', label: 'Ввод Земля PE', shortLabel: 'PE', expectedRole: 'PE', localPos: [2.0, -2.1, 1.8], exitDir: [0, -1, 0] },
        ];
      }
      return [
        { id: 'L', label: 'Ввод Фаза L (230 В)', shortLabel: 'L', expectedRole: 'L', localPos: [-1.25, -2.1, 1.8], exitDir: [0, -1, 0] },
        { id: 'N', label: 'Ввод Ноль N', shortLabel: 'N', expectedRole: 'N', localPos: [1.25, -2.1, 1.8], exitDir: [0, -1, 0] },
      ];

    case 'mcb1p':
      return [
        { id: 'in', label: `${comp.label}: Вход (сверху)`, shortLabel: '1 (Вх)', expectedRole: 'L', localPos: [0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'out', label: `${comp.label}: Выход (снизу)`, shortLabel: '2 (Вых)', expectedRole: 'L', localPos: [0, -3.65, 2.5], exitDir: [0, -1, 0] },
      ];

    case 'mcb2p':
      return [
        { id: 'L_in', label: `${comp.label}: Вход L`, shortLabel: 'L вх', expectedRole: 'L', localPos: [-1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'N_in', label: `${comp.label}: Вход N`, shortLabel: 'N вх', expectedRole: 'N', localPos: [1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'L_out', label: `${comp.label}: Выход L`, shortLabel: 'L вых', expectedRole: 'L', localPos: [-1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
        { id: 'N_out', label: `${comp.label}: Выход N`, shortLabel: 'N вых', expectedRole: 'N', localPos: [1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
      ];

    case 'rkn':
      return [
        { id: 'L_in', label: `${comp.label}: Вход L`, shortLabel: 'L вх', expectedRole: 'L', localPos: [-1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'N_in', label: `${comp.label}: Ноль N (вход)`, shortLabel: 'N вх', expectedRole: 'N', localPos: [1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'L_out', label: `${comp.label}: Выход L (защищ.)`, shortLabel: 'L вых', expectedRole: 'L', localPos: [-1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
        { id: 'N_out', label: `${comp.label}: Ноль N (транзит)`, shortLabel: 'N вых', expectedRole: 'N', localPos: [1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
      ];

    case 'rcd':
      return [
        { id: 'L_in', label: `${comp.label}: Вход L (1)`, shortLabel: 'L вх', expectedRole: 'L', localPos: [-1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'N_in', label: `${comp.label}: Вход N`, shortLabel: 'N вх', expectedRole: 'N', localPos: [1.0, 3.65, 2.5], exitDir: [0, 1, 0] },
        { id: 'L_out', label: `${comp.label}: Выход L (2)`, shortLabel: 'L вых', expectedRole: 'L', localPos: [-1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
        { id: 'N_out', label: `${comp.label}: Выход N (на шину N)`, shortLabel: 'N вых', expectedRole: 'N', localPos: [1.0, -3.65, 2.5], exitDir: [0, -1, 0] },
      ];

    case 'busbarN':
    case 'busbarPE': {
      const count = comp.ports ?? 4;
      const role: WireRole = comp.kind === 'busbarN' ? 'N' : 'PE';
      const spacing = 1.65;
      const startX = -((count - 1) * spacing) / 2;
      const list: TerminalDef[] = [];
      for (let i = 0; i < count; i++) {
        list.push({
          id: `p${i + 1}`,
          label: `${comp.label} — клемма ${i + 1}`,
          shortLabel: `${role}${i + 1}`,
          expectedRole: role,
          localPos: [startX + i * spacing, 0.95, 1.75],
          exitDir: [0, 1, 0],
        });
      }
      return list;
    }

    case 'wago':
      return [
        { id: 'p1', label: `${comp.label}: Порт 1`, shortLabel: '1', localPos: [-1.15, -1.15, 1.1], exitDir: [0, -1, 0] },
        { id: 'p2', label: `${comp.label}: Порт 2`, shortLabel: '2', localPos: [0, -1.15, 1.1], exitDir: [0, -1, 0] },
        { id: 'p3', label: `${comp.label}: Порт 3`, shortLabel: '3', localPos: [1.15, -1.15, 1.1], exitDir: [0, -1, 0] },
      ];

    case 'switch1p':
      return [
        { id: 'in', label: `${comp.label}: Вход L`, shortLabel: 'L', expectedRole: 'L', localPos: [-1.45, 3.65, 1.45], exitDir: [0, 1, 0] },
        { id: 'out', label: `${comp.label}: Выход L*`, shortLabel: 'L*', expectedRole: 'L_SW', localPos: [1.45, 3.65, 1.45], exitDir: [0, 1, 0] },
      ];

    case 'switch2way':
      return [
        { id: 'com', label: `${comp.label}: Общий (COM)`, shortLabel: 'COM', expectedRole: 'L', localPos: [0, 3.65, 1.45], exitDir: [0, 1, 0] },
        { id: 't1', label: `${comp.label}: Контакт 1`, shortLabel: '1', expectedRole: 'L_SW', localPos: [-1.55, -3.65, 1.45], exitDir: [0, -1, 0] },
        { id: 't2', label: `${comp.label}: Контакт 2`, shortLabel: '2', expectedRole: 'L_SW', localPos: [1.55, -3.65, 1.45], exitDir: [0, -1, 0] },
      ];

    case 'lamp':
      if (comp.hasPE) {
        return [
          { id: 'L', label: `${comp.label}: Фаза L (центр патрона)`, shortLabel: 'L', expectedRole: 'L_SW', localPos: [-2.0, -3.35, 1.5], exitDir: [0, -1, 0] },
          { id: 'PE', label: `${comp.label}: Земля PE (корпус)`, shortLabel: 'PE', expectedRole: 'PE', localPos: [0, -3.35, 1.5], exitDir: [0, -1, 0] },
          { id: 'N', label: `${comp.label}: Ноль N (резьба)`, shortLabel: 'N', expectedRole: 'N', localPos: [2.0, -3.35, 1.5], exitDir: [0, -1, 0] },
        ];
      }
      return [
        { id: 'L', label: `${comp.label}: Фаза L (центр патрона)`, shortLabel: 'L', expectedRole: 'L_SW', localPos: [-1.6, -3.35, 1.5], exitDir: [0, -1, 0] },
        { id: 'N', label: `${comp.label}: Ноль N (резьба)`, shortLabel: 'N', expectedRole: 'N', localPos: [1.6, -3.35, 1.5], exitDir: [0, -1, 0] },
      ];

    case 'socket':
      return [
        { id: 'L', label: `${comp.label}: Фаза L`, shortLabel: 'L', expectedRole: 'L', localPos: [-2.15, 3.65, 1.55], exitDir: [0, 1, 0] },
        { id: 'PE', label: `${comp.label}: Земля PE (скобы)`, shortLabel: 'PE', expectedRole: 'PE', localPos: [0, 3.65, 1.55], exitDir: [0, 1, 0] },
        { id: 'N', label: `${comp.label}: Ноль N`, shortLabel: 'N', expectedRole: 'N', localPos: [2.15, 3.65, 1.55], exitDir: [0, 1, 0] },
      ];
  }
}

export function getTerminalWorldPos(
  comp: ComponentConfig,
  termId: string
): [number, number, number] {
  const defs = getComponentTerminals(comp);
  const t = defs.find((d) => d.id === termId);
  if (!t) return [...comp.position];
  return [
    comp.position[0] + t.localPos[0],
    comp.position[1] + t.localPos[1],
    comp.position[2] + t.localPos[2],
  ];
}

export function getTerminalExitDir(
  comp: ComponentConfig,
  termId: string
): [number, number, number] {
  const defs = getComponentTerminals(comp);
  const t = defs.find((d) => d.id === termId);
  return t ? [...t.exitDir] : [0, 1, 0];
}
