import { createCompleteApartmentState } from './v2Physics';
import type { MissionDef } from './v2Types';

export const MISSIONS: MissionDef[] = [
  // =========================================================================
  // ЗАДАНИЕ 1: Безопасность, щиток и устройство проводки в стене
  // =========================================================================
  {
    id: 'm1-safety',
    number: 1,
    shortTitle: '1. Щиток и стена',
    title: 'Задание 1. Как устроена проводка в квартире и как безопасно обесточить сеть',
    summary: 'Открой щиток, выруби вводной автомат, проверь отсутствие напряжения мультиметром и посмотри кабели в стене.',
    initialFocus: 'room',
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'chases';
      s.panel.doorOpen = false;
      s.panel.mainC40On = true;
      s.appliances.kettlePlugged = true;
      s.appliances.kettleOn = false;
      return s;
    },
    steps: [
      {
        id: 'm1-open-door',
        title: 'Открой дверцу квартирного щитка ЩРв-18',
        why: 'Все кабели квартиры начинаются здесь: ввод из подъезда → счётчик Меркурий → защита → линии в штробах.',
        requiredTool: 'hand',
        targetHitId: 'panel:door',
        cameraFocus: 'panel',
        recommendedWallLayer: 'chases',
        checkDone: (s) => s.panel.doorOpen,
      },
      {
        id: 'm1-off-main',
        title: 'Выключи вводной двухполюсный автомат 2P C40',
        why: 'Главное правило электрика: перед любой работой всегда рубим питание. 2P отключает сразу и Фазу, и Ноль.',
        requiredTool: 'hand',
        targetHitId: 'panel:mcbMain',
        cameraFocus: 'panel',
        checkDone: (s) => !s.panel.mainC40On,
      },
      {
        id: 'm1-check-dead',
        title: 'Проверь отсутствие напряжения мультиметром на клеммах',
        why: 'Никогда не верь положению рычажка на слово — всегда проверяй щупами, что на линии ровно 0.0 В.',
        requiredTool: 'multimeter',
        targetHitId: 'panel:testPoint',
        cameraFocus: 'panel',
        checkDone: (s) => s.checkedDeadAtPanel,
      },
      {
        id: 'm1-on-main',
        title: 'Включи вводной 2P C40 обратно — подай питание в квартиру',
        why: 'Теперь ты знаешь, как безопасно обесточивать квартиру. Посмотри, как засветилось табло РКН 230 В и лампа на потолке!',
        requiredTool: 'hand',
        targetHitId: 'panel:mcbMain',
        cameraFocus: 'room',
        checkDone: (s) => s.checkedDeadAtPanel && s.panel.mainC40On,
      },
    ],
  },

  // =========================================================================
  // ЗАДАНИЕ 2: Полный монтаж розетки Schuko в подрозетник Ø68 мм + Чайник!
  // =========================================================================
  {
    id: 'm2-socket',
    number: 2,
    shortTitle: '2. Розетка и чайник',
    title: 'Задание 2. Монтаж розетки Schuko в подрозетник с нуля',
    summary: 'Разделай кабель ВВГнг-LS 3×2.5 ножом, зачисти жилы стриппером, затяни винты отвёрткой, собери розетку и вскипяти чайник!',
    initialFocus: 'socket',
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'chases';
      s.panel.doorOpen = true;
      s.panel.c16SocketOn = false; // Safely de-energized before wiring!
      s.socket = {
        jacketStripped: false,
        coresStripped: false,
        wiresInserted: false,
        clampScrewsTight: false,
        mechanismMounted: false,
        frameInstalled: false,
        testedVoltage: false,
      };
      s.appliances.kettlePlugged = false;
      s.appliances.kettleOn = false;
      return s;
    },
    steps: [
      {
        id: 'm2-knife',
        title: 'Сними чёрную внешнюю оболочку кабеля ВВГнг-LS 3×2.5 ножом с пяткой',
        why: 'Пятка на конце лезвия скользит под оболочкой и не режет изоляцию трёх внутренних жил (L, N, PE).',
        requiredTool: 'knife',
        targetHitId: 'socket:cableJacket',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.jacketStripped,
      },
      {
        id: 'm2-strip',
        title: 'Зачисти концы трёх жил стриппером на 12 мм',
        why: 'Коричневая — Фаза (L), синяя — Ноль (N), жёлто-зелёная — Земля (PE). Зачищаем ровно под глубину клемм розетки.',
        requiredTool: 'stripper',
        targetHitId: 'socket:cableCores',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.coresStripped,
      },
      {
        id: 'm2-insert',
        title: 'Вставь жилы L, N и PE в задние латунные клеммы механизма розетки',
        why: 'Жёлто-зелёный PE всегда идёт строго по центру на боковые пружинные скобы корпуса розетки!',
        requiredTool: 'hand',
        targetHitId: 'socket:mechanism',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.wiresInserted,
      },
      {
        id: 'm2-screw-clamps',
        title: 'Затяни клеммные винты диэлектрической отвёрткой / шуруповёртом',
        why: 'Плохой контакт греется при включении чайника 2.2 кВт — латунный зажим должен намертво прижать медь.',
        requiredTool: 'driver',
        targetHitId: 'socket:clampScrews',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.clampScrewsTight,
      },
      {
        id: 'm2-mount-box',
        title: 'Вставь суппорт розетки в синий подрозетник Ø68 мм и закрути крепёж',
        why: 'Металлический суппорт крепится винтами к подрозетнику (и прижимается распорными лапками), чтобы розетка не выпадала с вилкой.',
        requiredTool: 'driver',
        targetHitId: 'socket:mountScrews',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.mechanismMounted,
      },
      {
        id: 'm2-frame',
        title: 'Надень белую декоративную рамку и центральную накладку',
        why: 'Накладка закрывает все токоведущие части и оставляет наружу только безопасные отверстия и скобы заземления.',
        requiredTool: 'hand',
        targetHitId: 'socket:frameSlot',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.frameInstalled,
      },
      {
        id: 'm2-power-on',
        title: 'Включи автомат C16 «Розетки» в щитке',
        why: 'Сборка завершена — теперь можно безопасно подать 230 В на линию розеток.',
        requiredTool: 'hand',
        targetHitId: 'panel:c16Socket',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.c16SocketOn && !s.panel.c16SocketTripped,
      },
      {
        id: 'm2-check-230',
        title: 'Замерь напряжение в новой розетке мультиметром',
        why: 'Убеждаемся, что между L и N стабильные ~230 В по ГОСТ 29322.',
        requiredTool: 'multimeter',
        targetHitId: 'socket:holes',
        cameraFocus: 'socket',
        checkDone: (s) => s.socket.testedVoltage,
      },
      {
        id: 'm2-plug-kettle',
        title: 'Воткни настоящую вилку Schuko от электрочайника в розетку',
        why: 'Обрати внимание: боковые скобы заземления PE касаются вилки раньше, чем штыри войдут в фазу 230 В!',
        requiredTool: 'hand',
        targetHitId: 'kettle:plug',
        cameraFocus: 'appliances',
        recommendedWallLayer: 'finished',
        checkDone: (s) => s.appliances.kettlePlugged,
      },
      {
        id: 'm2-boil',
        title: 'Включи электрочайник и посмотри на кипение и счётчик!',
        why: 'Чайник берёт 2.2 кВт (9.6 А) — вода закипает с паром, а красный светодиод счётчика в щитке начинает часто мигать.',
        requiredTool: 'hand',
        targetHitId: 'kettle:button',
        cameraFocus: 'appliances',
        checkDone: (s) => s.appliances.kettleOn && s.socketHasPower,
      },
    ],
  },

  // =========================================================================
  // ЗАДАНИЕ 3: Распредкоробка Ø85 мм, клеммы WAGO 221 и выключатель света
  // =========================================================================
  {
    id: 'm3-lighting',
    number: 3,
    shortTitle: '3. WAGO и свет',
    title: 'Задание 3. Распредкоробка с WAGO 221 и монтаж выключателя',
    summary: 'Зачисти кабели 1.5 мм² ровно на 11 мм, соедини освещение на WAGO 221 (выключатель в разрыве фазы!) и зажги LED-люстру.',
    initialFocus: 'junction',
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'chases';
      s.panel.doorOpen = true;
      s.panel.c10LightOn = false;
      s.junction = {
        boxLidRemoved: false,
        cablesStripped11mm: false,
        wagoInserted: false,
        wagoLeversClosed: false,
        switchWired: false,
        switchAssembled: false,
        switchOn: false,
      };
      return s;
    },
    steps: [
      {
        id: 'm3-open-box',
        title: 'Сними крышку с вмурованной распредкоробки Ø85 мм',
        why: 'В коробку под потолком сходятся 3 кабеля 1.5 мм²: питание от щитка C10, спуск на выключатель и выход на потолочную люстру.',
        requiredTool: 'hand',
        targetHitId: 'junction:lid',
        cameraFocus: 'junction',
        checkDone: (s) => s.junction.boxLidRemoved,
      },
      {
        id: 'm3-strip-11',
        title: 'Зачисти жилы кабелей ВВГнг-LS 3×1.5 стриппером ровно на 11 мм',
        why: 'На корпусе каждой клеммы WAGO 221 отлит шаблон «11 мм» — так медь полностью скрыта в корпусе и зажата пружиной.',
        requiredTool: 'stripper',
        targetHitId: 'junction:wires',
        cameraFocus: 'junction',
        checkDone: (s) => s.junction.cablesStripped11mm,
      },
      {
        id: 'm3-wago-insert',
        title: 'Вставь жилы в 3 клеммника WAGO 221 (Фаза L, Возврат L*, Ноль N)',
        why: 'Синий Ноль идёт сразу на люстру! А Фаза спускается на выключатель и возвращается на люстру отдельной жилой.',
        requiredTool: 'hand',
        targetHitId: 'junction:wagos',
        cameraFocus: 'junction',
        checkDone: (s) => s.junction.wagoInserted,
      },
      {
        id: 'm3-wago-close',
        title: 'Защёлкни оранжевые рычажки на всех клеммах WAGO 221',
        why: 'Пружинный зажим WAGO сам держит постоянное давление на медь — в отличие от скруток не ослабевает со временем.',
        requiredTool: 'hand',
        targetHitId: 'junction:levers',
        cameraFocus: 'junction',
        checkDone: (s) => s.junction.wagoLeversClosed,
      },
      {
        id: 'm3-switch-wire',
        title: 'Подключи и затяни контакты выключателя в подрозетнике',
        why: 'Выключатель всегда ставится в разрыв Фазы (L). Когда клавиша выключена, менять лампочку наверху полностью безопасно.',
        requiredTool: 'driver',
        targetHitId: 'switch:mechanism',
        cameraFocus: 'switch',
        checkDone: (s) => s.junction.switchWired,
      },
      {
        id: 'm3-switch-frame',
        title: 'Защёлкни рамку и белую клавишу выключателя',
        why: 'Механизм закреплён в подрозетнике — закрываем декоративной рамкой и клавишей.',
        requiredTool: 'hand',
        targetHitId: 'switch:rockerSlot',
        cameraFocus: 'switch',
        checkDone: (s) => s.junction.switchAssembled,
      },
      {
        id: 'm3-c10-on',
        title: 'Включи автомат C10 «Свет» в щитке',
        why: 'Для освещения на медном кабеле 1.5 мм² по ПУЭ ставится автомат C10 (до 2.2 кВт).',
        requiredTool: 'hand',
        targetHitId: 'panel:c10Light',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.c10LightOn && !s.panel.c10Tripped,
      },
      {
        id: 'm3-light-on',
        title: 'Щёлкни клавишей выключателя — зажги LED-светильник в комнате!',
        why: 'Свет загорелся! Попробуй переключить слайдер «Слой стены» — видно весь путь тока от C10 через WAGO и выключатель на потолок.',
        requiredTool: 'hand',
        targetHitId: 'switch:rocker',
        cameraFocus: 'room',
        recommendedWallLayer: 'finished',
        checkDone: (s) => s.lampLit,
      },
    ],
  },

  // =========================================================================
  // ЗАДАНИЕ 4: Сборка реального щитка ЩРв-18 (DIN-рейка, гребёнка PIN, НШВИ)
  // =========================================================================
  {
    id: 'm4-panel',
    number: 4,
    shortTitle: '4. Сборка щитка',
    title: 'Задание 4. Профессиональная сборка квартирного щитка ЩРв-18',
    summary: 'Сними пластрон шуруповёртом, защёлкни РКН, УЗО и автоматы, поставь PIN-гребёнку, обожми ПУГВ 6 мм² гильзой НШВИ и затяни клеммы!',
    initialFocus: 'panel',
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'chases';
      s.panel = {
        ...s.panel,
        doorOpen: true,
        plastronScrewsOut: false,
        plastronRemoved: false,
        rknMounted: false,
        rcdMounted: false,
        groupMcbsMounted: false,
        pinCombMounted: false,
        pugvStripped: false,
        pugvCrimped: false,
        pugvConnected: false,
        panelScrewsTight: false,
        mainC40On: false,
        rknClosed: true,
        rcdOn: true,
        c10LightOn: true,
        c16SocketOn: true,
        c16WasherOn: true,
      };
      return s;
    },
    steps: [
      {
        id: 'm4-unscrew-plastron',
        title: 'Открути винты защитного пластрона щитка шуруповёртом',
        why: 'Пластрон (внутренняя маска) прикрывает голые клеммы и шины, чтобы хозяин квартиры случайно не коснулся 230 В.',
        requiredTool: 'driver',
        targetHitId: 'panel:plastronScrews',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.plastronScrewsOut,
      },
      {
        id: 'm4-remove-plastron',
        title: 'Сними пластрон, чтобы открыть доступ к DIN-рейке и шинам',
        why: 'Внутри видна оцинкованная DIN-рейка 35 мм, счётчик Меркурий 201, вводной 2P C40 и шины N / PE.',
        requiredTool: 'hand',
        targetHitId: 'panel:plastron',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.plastronRemoved,
      },
      {
        id: 'm4-mount-devices',
        title: 'Защёлкни на DIN-рейку РКН-40, УЗО 30 мА и автоматы C10 / C16',
        why: 'Порядок в щите РФ: Ввод 2P C40 → Счётчик → Реле напряжения РКН → УЗО 30 мА → групповые автоматы.',
        requiredTool: 'hand',
        targetHitId: 'panel:dinRailSlot',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.rknMounted && s.panel.rcdMounted && s.panel.groupMcbsMounted,
      },
      {
        id: 'm4-mount-comb',
        title: 'Установи латунную соединительную гребёнку (PIN-шину) на группу автоматов',
        why: 'Гребёнка аккуратно и надёжно раздаёт фазу на C10 и C16 сразу — без пучка кривых перемычек!',
        requiredTool: 'hand',
        targetHitId: 'panel:combSlot',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.pinCombMounted,
      },
      {
        id: 'm4-strip-pugv',
        title: 'Зачисти гибкий провод ПУГВ 6 мм² стриппером на 12 мм под гильзу НШВИ',
        why: 'Внутри щитка разводку делают гибким медным ПУГВ 6 мм² — его удобно укладывать аккуратными жгутами.',
        requiredTool: 'stripper',
        targetHitId: 'panel:pugvEnds',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.pugvStripped,
      },
      {
        id: 'm4-crimp-nshvi',
        title: 'Надень и обожми наконечник НШВИ 6-12 пресс-клещами!',
        why: 'Голый многожильный провод под винтом автомата расплющивается и искрит — гильза НШВИ делает из него монолит.',
        requiredTool: 'crimper',
        targetHitId: 'panel:pugvEnds',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.pugvCrimped,
      },
      {
        id: 'm4-connect-tighten',
        title: 'Заведи перемычки с НШВИ в клеммы и затяни винты отвёрткой',
        why: 'Винты автоматов затягивают с усилием ~2 Н·м: контакт должен сидеть мёртво, без люфта.',
        requiredTool: 'driver',
        targetHitId: 'panel:terminalScrews',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.pugvConnected && s.panel.panelScrewsTight,
      },
      {
        id: 'm4-finish-panel',
        title: 'Верни пластрон на место и включи вводной автомат 2P C40!',
        why: 'Щиток собран по ГОСТ и ПУЭ: счётчик ожил, табло РКН показало 230 В, в комнате загорелся свет!',
        requiredTool: 'hand',
        targetHitId: 'panel:mcbMain',
        cameraFocus: 'panel',
        checkDone: (s) => !s.panel.plastronRemoved && s.panel.mainC40On,
      },
    ],
  },

  // =========================================================================
  // ЗАДАНИЕ 5: Испытания защит и послойная разборка (Биметалл, УЗО, РКН)
  // =========================================================================
  {
    id: 'm5-protections',
    number: 5,
    shortTitle: '5. Защита и аварии',
    title: 'Задание 5. Как автомат, УЗО и РКН спасают квартиру от пожара и удара током',
    summary: 'Переключись в разрез механизмов и проверь вживую 3 реальные аварии: перегрузку 4.4 кВт, утечку в стиралке и обрыв нуля 278 В!',
    initialFocus: 'panel',
    allowFaultControls: true,
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'xray';
      s.explodedAmount = 0.85;
      s.panel.doorOpen = true;
      s.panel.plastronRemoved = true;
      s.appliances.kettlePlugged = true;
      s.appliances.kettleOn = true;
      s.appliances.washerPlugged = true;
      s.appliances.washerOn = true;
      return s;
    },
    steps: [
      {
        id: 'm5-rcd-test',
        title: 'Нажми кнопку «ТЕСТ» прямо на 3D-корпусе УЗО 30 мА',
        why: 'Эта кнопка внутри пропускает тестовую утечку 35 мА мимо катушки. Её реально нужно нажимать дома раз в месяц!',
        requiredTool: 'hand',
        targetHitId: 'panel:rcdTest',
        cameraFocus: 'panel',
        recommendedWallLayer: 'xray',
        checkDone: (s) => s.panel.rcdTripped === 'test',
      },
      {
        id: 'm5-rcd-rearm',
        title: 'Взведи синий рычажок УЗО обратно вверх',
        why: 'Механика УЗО исправна — возвращаем питание и проверяем реальные аварии кнопками ниже!',
        requiredTool: 'hand',
        targetHitId: 'panel:rcdToggle',
        cameraFocus: 'panel',
        checkDone: (s) => s.panel.rcdOn && !s.panel.rcdTripped && s.panel.meterKwh > 412.6,
      },
    ],
  },

  // =========================================================================
  // РЕЖИМ 6: Свободный режим мастера (вся 3D-квартира открыта)
  // =========================================================================
  {
    id: 'm6-free',
    number: 6,
    shortTitle: 'Свободный режим',
    title: 'Свободный осмотр и испытания всей 3D-квартиры',
    summary: 'Вращай камеру, меняй слои стены, открывай щиток, кипяти чайник, запускай стиралку, меряй мультиметром и тестируй любые аварии.',
    initialFocus: 'room',
    allowFaultControls: true,
    createInitialState: () => {
      const s = createCompleteApartmentState();
      s.wallLayer = 'finished';
      s.appliances.kettlePlugged = true;
      s.appliances.kettleOn = true;
      s.appliances.washerPlugged = true;
      s.appliances.washerOn = true;
      return s;
    },
    steps: [],
  },
];
