// Bilingual (EN / RU) pre-seeded workspace & interactive live scenarios for the OpenGhost website demo.
// Combines live interactive widgets (```widget) and drawings (```mermaid), real multi-model Chat variants,
// synthesized Fuse replies, attached editorial photos, pinned chats, folders, Routines, Calendar, Memory & Notes.

(() => {
'use strict';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function isoDate(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nextDaily(now, hh, mm) {
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= now + MIN) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function nextWeekday(now, weekday, hh, mm) {
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  const diff = (weekday - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + (diff === 0 && d.getTime() <= now + MIN ? 7 : diff));
  return d.getTime();
}

function noteItem(id, { html, text, at, edited, by = 'agent', pinned = false }) {
  return { id, text, html, done: false, at, edited: edited || at, by, reminded: 0, pinned };
}

function photoMsg({ text, at, name, url, size, width = 800, height = 597 }) {
  return {
    role: 'user',
    text,
    at,
    attachments: [{ name, size, image: true, width, height }],
    content: [
      { type: 'text', text: `Image ${name}` },
      { type: 'image_url', image_url: { url } },
      { type: 'text', text },
    ],
  };
}

function textMsg(text, at) {
  return { role: 'user', text, at, content: text };
}

function assistantMsg(content, at, extra = {}) {
  return { role: 'assistant', content, steps: [], at, ...extra };
}

const SLOTS_TRIO = [
  { id: 's1', model: 'anthropic:claude-opus-5-5', effort: 'high', speed: 'standard' },
  { id: 's2', model: 'openai:gpt-5.2', effort: 'medium', speed: 'standard' },
  { id: 's3', model: 'deepseek:deepseek-reasoner', effort: 'high', speed: 'standard' },
];

function slotResp({ slot, model, name, effort, content, at, dur, out }) {
  return {
    slot,
    model,
    name,
    effort,
    speed: 'standard',
    content,
    steps: [],
    at,
    doneAt: at + dur,
    status: 'done',
    error: '',
    errorCode: '',
    errorStatus: 0,
    finish: 'stop',
    compacted: 0,
    context: 4200 + out,
    usage: { input: 3100, cached: 2400, written: 0, output: out, requests: 1 },
  };
}

// -----------------------------------------------------------------------------
// Pre-seeded Workspace Builder (EN + RU)
// -----------------------------------------------------------------------------

function seed(lang = 'en', now = Date.now()) {
  const ru = lang === 'ru';
  const launchIso = isoDate(now + 14 * DAY);
  const fromIso = isoDate(now - 6 * DAY);
  const nextMorning = nextDaily(now, 8, 30);
  const nextFriday = nextWeekday(now, 5, 17, 30);

  const folderStudio = '~/Studio/desk-setup';
  const folderCode = '~/Code/kite-app';

  const index = {
    version: 1,
    home: { collapsed: false },
    folders: [
      { path: folderStudio, name: ru ? 'Студия' : 'Studio', collapsed: false, added: now - 12 * DAY },
      { path: folderCode, name: ru ? 'Код' : 'Code', collapsed: false, added: now - 9 * DAY },
    ],
    chats: [
      // ---- Ghost mode: Pinned (2; Lisbon arrives via the live opening composer animation!) ----
      {
        id: 'demo-ramen',
        title: ru ? 'Домашний рамен сёю' : 'Sunday shoyu ramen',
        folder: '',
        space: ru ? 'Домашний рамен сёю' : 'Sunday shoyu ramen',
        created: now - 4 * DAY,
        updated: now - 22 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Масштаб на 4 порции + таймер для яйца 6:30' : 'Scaled for 4 bowls + ready-to-run 6:30 egg timer',
          mine: false,
          photo: 'demo-photos/ramen.jpg',
        },
      },
      {
        id: 'demo-pitch',
        title: ru ? 'Прессинг 4-3-3' : '4-3-3 High Press',
        folder: '',
        space: ru ? 'Прессинг 4-3-3' : '4-3-3 High Press',
        created: now - 3 * DAY,
        updated: now - 48 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Живое поле: перетягивайте игроков и жмите Play' : 'Interactive pitch: drag players & step through the trap',
          mine: false,
        },
      },

      // ---- Ghost mode: Routines (2) ----
      {
        id: 'demo-rt-morning',
        title: ru ? 'Утренний брифинг' : 'Morning brief',
        folder: '',
        space: ru ? 'Утренний брифинг' : 'Morning brief',
        created: now - 18 * DAY,
        updated: now - 3 * HOUR,
        pinned: false,
        named: true,
        routine: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'auto',
        preview: {
          text: ru ? 'Сон 7ч 42м, фокус-окно до 12:30, BTC +3.1%' : 'Sleep 7h 42m, deep work until 12:30, BTC +3.1%',
          mine: false,
        },
      },
      {
        id: 'demo-rt-friday',
        title: ru ? 'Итоги недели' : 'Friday wrap-up',
        folder: '',
        space: ru ? 'Итоги недели' : 'Friday wrap-up',
        created: now - 25 * DAY,
        updated: now - 2 * DAY,
        pinned: false,
        named: true,
        routine: true,
        model: 'openai:gpt-5.2',
        effort: 'medium',
        speed: 'standard',
        mode: 'auto',
        preview: {
          text: ru ? 'Расходы в бюджете, осталось закрыть 2 хвоста' : 'Spending on track, 2 loose ends left before Monday',
          mine: false,
        },
      },

      // ---- Ghost mode: Loose chats with photos (1 + live Lisbon intro chat) ----
      {
        id: 'demo-coffee',
        title: ru ? 'Эфиопия в воронке V60' : 'Ethiopia V60 recipe',
        folder: '',
        space: ru ? 'Эфиопия в воронке V60' : 'Ethiopia V60 recipe',
        created: now - 6 * DAY,
        updated: now - 1 * DAY,
        pinned: false,
        named: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'low',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Убавьте на 2 клика крупнее и снизьте воду до 92 °C' : 'Go 2 clicks coarser and drop water to 92 °C',
          mine: false,
          photo: 'demo-photos/coffee.jpg',
        },
      },

      // ---- Ghost mode: Folder Studio (2) ----
      {
        id: 'demo-desk',
        title: ru ? 'Апгрейд рабочего стола' : 'Oak desk upgrade',
        folder: folderStudio,
        created: now - 7 * DAY,
        updated: now - 2 * HOUR,
        pinned: false,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Смета деталей и сравнение 3 ламп на монитор' : 'Parts list & side-by-side of 3 monitor light bars',
          mine: false,
          photo: 'demo-photos/desk.jpg',
        },
      },
      {
        id: 'demo-launch',
        title: ru ? 'Запуск приложения Kite' : 'Kite app launch',
        folder: folderStudio,
        created: now - 11 * DAY,
        updated: now - 26 * HOUR,
        pinned: false,
        named: true,
        model: 'openai:gpt-5.2',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Макет экрана, доска задач и отсчёт до релиза' : 'Mobile wireframe, kanban board & launch countdown',
          mine: false,
        },
      },

      // ---- Ghost mode: Folder Code (2) ----
      {
        id: 'demo-code',
        title: ru ? 'Разбор кода по шагам' : 'Loop & memory trace',
        folder: folderCode,
        created: now - 5 * DAY,
        updated: now - 4 * HOUR,
        pinned: false,
        named: true,
        model: 'deepseek:deepseek-reasoner',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Интерактивная трассировка с мини-вопросом внутри' : 'Interactive variable boxes with an inline mini-quiz',
          mine: false,
        },
      },
      {
        id: 'demo-invoice',
        title: ru ? 'Сверка счёта за октябрь' : 'October invoice check',
        folder: folderCode,
        created: now - 8 * DAY,
        updated: now - 3 * DAY,
        pinned: false,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Суммы проверены автоматически + конвертер валют' : 'Line sums auto-verified + live currency converter',
          mine: false,
        },
      },

      // ---- Chat mode: 3 rich showcase chats ----
      {
        id: 'demo-chat-multi',
        title: ru ? '3 модели: пет-проект' : '3 models: weekend app',
        folder: '',
        space: ru ? '3 модели: пет-проект' : '3 models: weekend app',
        kind: 'chat',
        created: now - 1 * DAY,
        updated: now - 9 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        models: SLOTS_TRIO,
        preview: {
          text: ru ? 'Claude, GPT и DeepSeek ответили рядом — выберите или соберите' : 'Claude, GPT & DeepSeek replied side by side — pick or fuse',
          mine: false,
        },
      },
      {
        id: 'demo-chat-fused',
        title: ru ? 'Вежливый отказ клиенту' : 'Polite decline email',
        folder: '',
        space: ru ? 'Вежливый отказ клиенту' : 'Polite decline email',
        kind: 'chat',
        created: now - 2 * DAY,
        updated: now - 36 * MIN,
        pinned: false,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        models: SLOTS_TRIO,
        preview: {
          text: ru ? 'Собрано из 3 моделей · карточка с переключением тона' : 'Fused from 3 models · interactive tone-shift card',
          mine: false,
        },
      },
      {
        id: 'demo-chat-compare',
        title: ru ? 'Mac mini или MacBook' : 'Mac mini vs MacBook',
        folder: '',
        space: ru ? 'Mac mini или MacBook' : 'Mac mini vs MacBook',
        kind: 'chat',
        created: now - 3 * DAY,
        updated: now - 3 * HOUR,
        pinned: false,
        named: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: ru ? 'Нажмите «Сравнить с…» под ответом, чтобы позвать вторую модель' : 'Click “Compare with…” below to ask a second model',
          mine: false,
        },
      },
    ],
  };

  // ---- Chat message histories ----
  const chats = {
    'demo-lisbon': {
      version: 1,
      tokens: 4820,
      messages: [
        photoMsg({
          name: 'alfama-tram-28.jpg',
          url: 'demo-photos/lisbon.jpg',
          size: 144935,
          at: now - 18 * MIN,
          text: ru
            ? 'Хочу спокойные 3 дня в Лиссабоне — без очередей и туристических ловушек. Помни, что я люблю гулять до 9 утра и пить светлый фильтр. Собери погоду, маршрут, прикинь бюджет на двоих и занеси всё в заметки.'
            : 'Plan a calm 3-day weekend in Lisbon — zero tourist traps or long lines. Remember I love walking before 9:00 and light-roast filter coffee. Show the forecast, route, rough budget for two, and save the plan to Notes.',
        }),
        {
          role: 'memory',
          text: ru
            ? '+ Любит утренние прогулки до 9:00 и светлый фильтр-кофе'
            : '+ Prefers morning walks before 9:00 and light-roast filter coffee',
        },
        {
          role: 'noted',
          note: 'n1',
          text: ru ? 'Лиссабон · план, таблица бюджета и чек-лист' : 'Lisbon · 3-day plan, budget table & packing list',
        },
        assistantMsg(ru ? [
          'Отличный кадр на изгибе Алфамы! Главный секрет трамвая **28E** — садиться на `Martim Moniz` в **07:15**: к 09:30 там уже часовая очередь, а рано утром город ещё тёплый и тихий.',
          '```widget\n{"kind":"weather","place":"Лиссабон","now":{"day":0,"hour":10},"days":[{"name":"Пятница","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Ясно","wind":"14 км/ч"},{"name":"Суббота","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Лёгкий бриз","wind":"19 км/ч"},{"name":"Воскресенье","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Солнечно","wind":"11 км/ч"}],"pills":[{"label":"Рассвет 07:12","tone":"day"},{"label":"Закат 19:46","tone":"sunset"},{"label":"Океан 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
          '```mermaid\nroute\n  title Спокойные 3 дня в Лиссабоне\n  День 1 · Алфама и Байша\n  Трамвай 28E (Martim Moniz) | 07:15 | Пустой вагон до смотровой Graça\n    пешком | 18 мин | тихие лестницы вниз\n  Fábrica Coffee Roasters | 09:10 | Кения V60 и тёплая паштел-де-ната\n    пешком | 22 мин | через площадь Шиаду\n  Miradouro da Senhora do Monte | 19:15 | Самый мягкий свет на закате\n  День 2 · Река и керамика\n  Copenhagen Coffee Lab | 08:30 | Утренний фильтр в саду Принсипи-Реал\n    трамвай 15E | 25 мин | вдоль Тежу\n  MAAT и набережная Белен | 11:00 | Прогулка у воды без музеев в час пик\n  День 3 · Океан и Синтра\n  Синтра (Quinta da Regaleira) | 08:40 | Первый поезд с Rossio, пока нет автобусов\n    поезд | 40 мин | 28 км\n  Praia da Ursa | 15:30 | Утёсы и закатный ветер\n```',
          'Ниже интерактивный бюджет — ползунки сразу пересчитывают сумму на двоих и на человека. Полную таблицу и чек-лист вещей я сохранил в **Заметках** (жёлтая кнопка слева вверху или капсула выше).',
          '```widget\n{"kind":"budget","title":"Бюджет на 3 дня","currency":"EUR","people":2,"items":[{"name":"Отель в Принсипи-Реал (2 ночи)","amount":290,"min":160,"max":520,"step":10},{"name":"Кофе, завтраки и ужины","amount":210,"min":120,"max":420,"step":10},{"name":"Поезда, трамвай и паром","amount":46,"min":20,"max":110,"step":2},{"name":"Билеты и керамика домой","amount":74,"min":20,"max":200,"step":5}]}\n```',
        ].join('\n\n') : [
          'Great shot of the Alfama curve! The quiet secret with **Tram 28E** is boarding at `Martim Moniz` at **07:15** — by 09:30 the queue wraps the block, while early morning still has empty cobblestones and warm light.',
          '```widget\n{"kind":"weather","place":"Lisbon","now":{"day":0,"hour":10},"days":[{"name":"Friday","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Sunny","wind":"14 km/h"},{"name":"Saturday","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Light breeze","wind":"19 km/h"},{"name":"Sunday","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Clear","wind":"11 km/h"}],"pills":[{"label":"Sunrise 07:12","tone":"day"},{"label":"Sunset 19:46","tone":"sunset"},{"label":"Ocean 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
          '```mermaid\nroute\n  title Three calm days in Lisbon\n  Day 1 · Alfama & Baixa\n  Tram 28E (Martim Moniz) | 07:15 | Empty car up to Miradouro da Graça\n    walk | 18 min | quiet tiled stairways\n  Fábrica Coffee Roasters | 09:10 | Washed Kenya V60 & warm pastel de nata\n    walk | 22 min | across Chiado\n  Senhora do Monte | 19:15 | Softest sunset view over the Tagus\n  Day 2 · River & ceramics\n  Copenhagen Coffee Lab | 08:30 | Garden filter pour in Príncipe Real\n    tram 15E | 25 min | along the river\n  MAAT & Belém riverfront | 11:00 | Breezy walk skipping midday queues\n  Day 3 · Cliffs & Sintra\n  Quinta da Regaleira | 08:40 | First train from Rossio ahead of tour buses\n    train | 40 min | 28 km\n  Praia da Ursa | 15:30 | Wild Atlantic overlook\n```',
          'Drag the sliders below to tweak the trip budget live. I also saved the compact schedule table and packing checklist straight into this chat’s **Notes** — click the pill above or the Notes button in the corner.',
          '```widget\n{"kind":"budget","title":"3-day Lisbon budget","currency":"EUR","people":2,"items":[{"name":"Boutique stay (2 nights)","amount":290,"min":160,"max":520,"step":10},{"name":"Filter coffee & dinners","amount":210,"min":120,"max":420,"step":10},{"name":"Trains, tram & ferry","amount":46,"min":20,"max":110,"step":2},{"name":"Tickets & azulejo tiles","amount":74,"min":20,"max":200,"step":5}]}\n```',
        ].join('\n\n'), now - 14 * MIN),
      ],
    },

    'demo-pitch': {
      version: 1,
      tokens: 3410,
      messages: [
        textMsg(ru
          ? 'Мы играем 4-3-3 по четвергам, но соперник постоянно выходит из-под прессинга через правого защитника. Покажи ловушку на поле и заодно сравни Педри с Витиньей на роль «восьмёрки».'
          : 'Our Thursday 4-3-3 keeps getting played around down their right-back side. Show me the pressing trap on a pitch, and compare Pedri vs Vitinha for the #8 role.', now - 52 * MIN),
        { role: 'noted', note: 'n1', text: ru ? 'Триггеры прессинга и роли на четверг' : 'Thursday pressing triggers & role table' },
        assistantMsg(ru ? [
          'Главная ошибка — вингер бежит прямо в центрального защитника и открывает фланг. Лучше **отдать пас на крайнего специально**, а в момент приёма захлопнуть бровку втроём. Игроков можно перетаскивать мышкой или нажать **Play**.',
          '```widget\n{"kind":"pitch","title":"Ловушка 4-3-3 на бровке","meta":"Против 4-2-3-1","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Ловушка","say":"Вынуждаем пас на правого защитника и перекрываем обратный коридор.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"ЦЗ переводит на правого защитника — левый вингер стартует по дуге.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"Форвард отсекает пас назад, «восьмёрка» накрывает опорника.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
          'Для такой роли **Витинья** чуть цепче в отборе и опаснее ударом со второй линии, а **Педри** лучше держит паузу и выводит из-под ответного прессинга:',
          '```widget\n{"kind":"players","title":"Сравнение «восьмёрок»","meta":"Сезон 2025/26","players":[{"name":"Педри","meta":"Барселона · ЦП","rating":89,"stats":{"Скорость":79,"Удар":73,"Пас":89,"Дриблинг":91,"Отбор":72,"Физика":74}},{"name":"Витинья","meta":"ПСЖ · ЦП","rating":88,"stats":{"Скорость":80,"Удар":79,"Пас":87,"Дриблинг":89,"Отбор":77,"Физика":73}}]}\n```',
        ].join('\n\n') : [
          'The usual leak happens when your winger sprints straight at the centre-back and opens the touchline. Instead, **invite the pass to their right-back**, then spring the trap as the ball travels. Drag any player or hit **Play** to step through.',
          '```widget\n{"kind":"pitch","title":"4-3-3 Touchline Trap","meta":"vs 4-2-3-1","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Trap","say":"Baits the switch to their right-back, then locks the sideline.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"RCB plays wide to RB; LW curves in to kill the line pass.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"ST arcs behind to cut off the keeper/RCB outlet.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
          'For the pressing #8 spot, **Vitinha** brings slightly sharper ball-winning and edge-of-box shooting, while **Pedri** buys an extra heartbeat under pressure:',
          '```widget\n{"kind":"players","title":"Midfield #8 profile","meta":"2025/26","players":[{"name":"Pedri","meta":"Barcelona · CM","rating":89,"stats":{"Pace":79,"Shooting":73,"Passing":89,"Dribbling":91,"Defending":72,"Physical":74}},{"name":"Vitinha","meta":"PSG · CM","rating":88,"stats":{"Pace":80,"Shooting":79,"Passing":87,"Dribbling":89,"Defending":77,"Physical":73}}]}\n```',
        ].join('\n\n'), now - 48 * MIN),
      ],
    },

    'demo-rt-morning': {
      version: 1,
      tokens: 2140,
      messages: [
        {
          role: 'routine',
          kind: 'set',
          routine: 'demo-r1',
          say: ru ? 'каждый день в 08:30' : 'every day at 08:30',
          text: ru ? 'Короткий утренний брифинг: фокус-окно, метрики и курс BTC' : 'Calm morning brief: deep-work window, energy metrics & BTC',
          at: now - 18 * DAY,
        },
        {
          role: 'routine',
          kind: 'ran',
          routine: 'demo-r1',
          text: ru ? 'Утренний брифинг' : 'Morning brief',
          at: now - 3 * HOUR,
        },
        assistantMsg(ru ? [
          'Доброе утро! День выглядит спокойно — **первая встреча только в 13:00**, так что у тебя 3.5 часа чистого фокуса. Чайник, V60 и можно начинать с макета Kite.',
          '```mermaid\nmetrics\n  title Сводка на утро\n  Сон | 7ч 42м | +28м good | 6.8, 7.1, 7.2, 7.7\n  Фокус-окно | 3.5 ч | до 13:00 | good\n  Непрочитанные | 4 письма | -11 good\n  Вода вчера | 2.1 л | of 2.4\n```',
          '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91400,91850,91620,92340,92900,92680,93550,94280],"1W":[86900,88100,89400,88800,91200,92700,94280]},"source":"Demo feed"}\n```',
        ].join('\n\n') : [
          'Good morning! Calm calendar today — your **first call isn’t until 13:00**, leaving a clean 3.5-hour deep-work block for the Kite launch screen.',
          '```mermaid\nmetrics\n  title Morning snapshot\n  Sleep | 7h 42m | +28m good | 6.8, 7.1, 7.2, 7.7\n  Focus block | 3.5 h | until 13:00 | good\n  Unread mail | 4 threads | -11 good\n  Hydration | 2.1 L | of 2.4\n```',
          '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91400,91850,91620,92340,92900,92680,93550,94280],"1W":[86900,88100,89400,88800,91200,92700,94280]},"source":"Demo feed"}\n```',
        ].join('\n\n'), now - 3 * HOUR),
      ],
    },

    'demo-rt-friday': {
      version: 1,
      tokens: 1890,
      messages: [
        {
          role: 'routine',
          kind: 'set',
          routine: 'demo-r2',
          say: ru ? 'по пятницам в 17:30' : 'Fridays at 17:30',
          text: ru ? 'Подвести итоги недели, траты и список хвостов до понедельника' : 'Weekly wrap-up, spending split & loose ends before Monday',
          at: now - 25 * DAY,
        },
        {
          role: 'routine',
          kind: 'ran',
          routine: 'demo-r2',
          text: ru ? 'Итоги недели' : 'Friday wrap-up',
          at: now - 2 * DAY,
        },
        assistantMsg(ru ? [
          'Неделя закрыта ровно: вы уложились в бюджет с запасом **€62**, а из мелких задач осталось отметить всего две.',
          '```widget\n{"kind":"spending","title":"Траты за неделю","meta":"Лимит €380","currency":"EUR","budget":380,"categories":[{"name":"Продукты и рынок","amount":128},{"name":"Кофейни и обеды","amount":74},{"name":"Транспорт","amount":38},{"name":"Дом и мелочи","amount":52},{"name":"Подписки","amount":26}]}\n```',
          '```widget\n{"kind":"checklist","title":"Закрыть до понедельника","items":[{"text":"Отправить октябрьский инвойс клиенту","done":true},{"text":"Разобрать входящие до нуля","done":true},{"text":"Заказать свежую пачку Эфиопии","done":false,"note":"250 г, светлая обжарка"},{"text":"Выгрузить скриншоты для Kite 1.0","done":false}]}\n```',
        ].join('\n\n') : [
          'Steady week — you finished **€62 under budget**, with only two small items left to tick off before closing the laptop.',
          '```widget\n{"kind":"spending","title":"Weekly spending","meta":"Target €380","currency":"EUR","budget":380,"categories":[{"name":"Groceries & market","amount":128},{"name":"Coffee & lunches","amount":74},{"name":"Transit","amount":38},{"name":"Home & bits","amount":52},{"name":"Subscriptions","amount":26}]}\n```',
          '```widget\n{"kind":"checklist","title":"Close before Monday","items":[{"text":"Send October client invoice","done":true},{"text":"Clear inbox to zero","done":true},{"text":"Order fresh Ethiopia V60 beans","done":false,"note":"250 g, light roast"},{"text":"Export Kite 1.0 release screens","done":false}]}\n```',
        ].join('\n\n'), now - 2 * DAY),
      ],
    },

    'demo-ramen': {
      version: 1,
      tokens: 2760,
      messages: [
        photoMsg({
          name: 'sunday-shoyu-ramen.jpg',
          url: 'demo-photos/ramen.jpg',
          size: 83240,
          at: now - 5 * HOUR - 4 * MIN,
          text: ru
            ? 'Вот мой воскресный рамен! Яйцо наконец-то получилось как надо. Пересчитай ингредиенты на 4 друзей, поставь таймер на яйцо 6:30 и прикинь КБЖУ одной порции.'
            : 'My Sunday shoyu ramen! Finally nailed the jammy yolk. Scale the recipe for 4 friends, drop a 6:30 egg timer I can reuse, and estimate macros per bowl.',
        }),
        { role: 'noted', note: 'n1', text: ru ? 'Пропорции тарэ и список в азиатский магазин' : 'Tare ratios & Asian market list' },
        assistantMsg(ru ? [
          'Желток и прозрачность бульона — прямо открытка! Чтобы вкус стал ещё глубже, прогрей каплю **чесночного ароматного масла** с кунжутом перед самой подачей. Порции в рецепте можно менять кнопками `− / +`.',
          '```widget\n{"kind":"recipe","title":"Рамен сёю (база + тарэ)","meta":"45 мин · прозрачный бульон","servings":4,"ingredients":[{"name":"Куриный бульон даси","amount":1400,"unit":"мл"},{"name":"Лапша для рамена свежая","amount":520,"unit":"г"},{"name":"Соевый соус сёю (тарэ)","amount":120,"unit":"мл"},{"name":"Мирин","amount":45,"unit":"мл"},{"name":"Свинина тясю слайсами","amount":320,"unit":"г"},{"name":"Яйца категории C1","amount":4,"unit":"шт"},{"name":"Зелёный лук и листы нори","amount":4,"unit":"порц."}]}\n```',
          '```widget\n{"kind":"timer","id":"demo-egg-timer","label":"Яйцо адзитама (в кипяток)","seconds":390,"started":' + now + ',"paused":' + now + '}\n```',
          '```widget\n{"kind":"nutrition","title":"Одна тарелка vs дневная норма","goal":2100,"protein":135,"fat":70,"carbs":230,"meals":[{"name":"Рамен сёю с тясю и яйцом","kcal":640,"protein":36,"fat":21,"carbs":74,"done":true},{"name":"Завтрак: тост с авокадо и фильтр","kcal":410,"protein":14,"fat":19,"carbs":44,"done":true}]}\n```',
        ].join('\n\n') : [
          'That jammy yolk and clear amber broth look straight out of a Tokyo counter! For an extra layer of depth, float a teaspoon of **scallion-garlic aroma oil** right before serving. Adjust servings with `− / +`.',
          '```widget\n{"kind":"recipe","title":"Shoyu ramen (broth & tare)","meta":"45 min · clear dashi","servings":4,"ingredients":[{"name":"Chicken-kombu dashi","amount":1400,"unit":"ml"},{"name":"Fresh wavy ramen noodles","amount":520,"unit":"g"},{"name":"Usukuchi / shoyu soy sauce","amount":120,"unit":"ml"},{"name":"Mirin","amount":45,"unit":"ml"},{"name":"Sliced pork chashu","amount":320,"unit":"g"},{"name":"Large cold eggs","amount":4,"unit":"pcs"},{"name":"Scallions & toasted nori","amount":4,"unit":"servings"}]}\n```',
          '```widget\n{"kind":"timer","id":"demo-egg-timer","label":"Ajitsuke egg (rolling boil)","seconds":390,"started":' + now + ',"paused":' + now + '}\n```',
          '```widget\n{"kind":"nutrition","title":"Bowl macros vs daily goal","goal":2100,"protein":135,"fat":70,"carbs":230,"meals":[{"name":"Shoyu ramen with chashu & egg","kcal":640,"protein":36,"fat":21,"carbs":74,"done":true},{"name":"Morning toast & V60 filter","kcal":410,"protein":14,"fat":19,"carbs":44,"done":true}]}\n```',
        ].join('\n\n'), now - 5 * HOUR),
      ],
    },

    'demo-coffee': {
      version: 1,
      tokens: 1980,
      messages: [
        photoMsg({
          name: 'morning-v60-ethiopia.jpg',
          url: 'demo-photos/coffee.jpg',
          size: 74483,
          at: now - 1 * DAY - 3 * MIN,
          text: ru
            ? 'Заварил мытую Эфиопию — в аромате жасмин и персик, но на послевкусии чуть суховато. Как поправить пролив?'
            : 'Brewed a washed Ethiopia this morning — lovely jasmine and peach aroma, slightly dry on the finish. How should I tweak the pour?',
        }),
        { role: 'memory', text: ru ? '+ Базовая воронка: 15 г / 250 мл, вода 92–93 °C' : '+ Usual V60 ratio: 15 g / 250 ml, 92–93 °C' },
        assistantMsg(ru ? [
          'Лёгкая сухость у мытой Эфиопии почти всегда из-за мелкой пыли в конце пролива. **Два шага:** сделай помол на **2 клика крупнее** и опусти воду с 94 до **92 °C** — сладость персика сразу выйдет вперёд.',
          '```widget\n{"kind":"recipe","title":"V60 · Мытая Эфиопия (1:16.6)","meta":"2:45 · 92 °C","servings":1,"ingredients":[{"name":"Зерно (средне-крупный помол)","amount":15,"unit":"г"},{"name":"Блуминг (0:00–0:40)","amount":45,"unit":"мл"},{"name":"Первый пролив (до 1:15)","amount":105,"unit":"мл"},{"name":"Финальный пролив (до 1:55)","amount":100,"unit":"мл"}]}\n```',
          '```mermaid\nxychart-beta\n  title График пролива V60 (граммы воды)\n  x-axis ["0:00", "0:30", "0:45", "1:15", "1:35", "2:00", "2:45"]\n  y-axis "Граммы" 0 --> 280\n  goal "Итого" 250\n  area "Вода в воронке" [0, 45, 45, 150, 150, 250, 250]\n  mark "Конец пролива" 2:00\n```',
        ].join('\n\n') : [
          'A slight dry finish on washed Ethiopia almost always comes from fines clogging the last 20 seconds. Go **2 clicks coarser** and drop the kettle from 94 °C to **92 °C** — the peach sweetness pops right back.',
          '```widget\n{"kind":"recipe","title":"V60 · Washed Ethiopia (1:16.6)","meta":"2:45 · 92 °C","servings":1,"ingredients":[{"name":"Coffee (medium-coarse)","amount":15,"unit":"g"},{"name":"Bloom pour (0:00–0:40)","amount":45,"unit":"ml"},{"name":"Main pour (to 1:15)","amount":105,"unit":"ml"},{"name":"Final gentle pour (to 1:55)","amount":100,"unit":"ml"}]}\n```',
          '```mermaid\nxychart-beta\n  title V60 pour curve (cumulative grams)\n  x-axis ["0:00", "0:30", "0:45", "1:15", "1:35", "2:00", "2:45"]\n  y-axis "Grams" 0 --> 280\n  goal "Target" 250\n  area "Water poured" [0, 45, 45, 150, 150, 250, 250]\n  mark "Drawdown" 2:00\n```',
        ].join('\n\n'), now - 1 * DAY),
      ],
    },

    'demo-desk': {
      version: 1,
      tokens: 2640,
      messages: [
        photoMsg({
          name: 'oak-desk-daylight.jpg',
          url: 'demo-photos/desk.jpg',
          size: 65995,
          at: now - 2 * HOUR - 5 * MIN,
          text: ru
            ? 'Хочу чуть разгрузить этот дубовый стол без всякой RGB-подсветки: кронштейн для монитора, подставки под колонки и тихую лампу сверху. Собери смету и сравни три лампы.'
            : 'Want to declutter this oak desk with zero RGB: a clean monitor arm, subtle speaker risers, and a warm monitor light bar. Make a parts list and compare 3 light bars.',
        }),
        { role: 'noted', note: 'n1', text: ru ? 'Размеры стола 160×75 см и план кабель-канала' : '160×75 cm desk measurements & cable checklist' },
        assistantMsg(ru ? [
          'Стол уже очень приятный по свету и фактуре — главное не испортить его чёрным пластиком. Под дуб и светлую штукатурку идеально сядут **анодированный алюминий** и матовый графит.',
          '```mermaid\nparts\n  title Апгрейд стола (без RGB)\n  Кронштейн | Ergotron LX Silver | Освободит 22 см под монитором | 139 € | good\n  Подставки | Kanto S2 Tilted | Направляют твитеры в уши (+16°) | 34 € | good\n  Кабель-лоток | Under-desk Felt Tray | Крепится без сверления | 38 € | good\n  Лампа | Выбрать из 3 ниже | Тёплый 3000K вечером | 79 € | warn\n  total\n```',
          '```widget\n{"kind":"compare","title":"Свет на монитор","meta":"2700K–6500K · без бликов","qty":1,"unit":"шт","budget":120,"currency":"EUR","pick":1,"items":[{"name":"Xiaomi Light Bar 1S","meta":"Беспроводная шайба · Ra95","price":49,"icon":"star"},{"name":"BenQ ScreenBar Halo","meta":"Тёплая задняя подсветка стены","price":159,"icon":"star"},{"name":"Quntis Pro+ Remote","meta":"Мягкий 3000K · укладывается в бюджет","price":79,"icon":"star"}]}\n```',
        ].join('\n\n') : [
          'Your natural window light and warm oak already carry the room — avoid glossy black plastic. Stick to **silver anodized aluminum** and muted felt.',
          '```mermaid\nparts\n  title Calm desk upgrade (zero RGB)\n  Monitor arm | Ergotron LX Silver | Reclaims 22 cm of desk depth | €139 | good\n  Speaker stands | Kanto S2 Tilted | Aims tweeters upward (+16°) | €34 | good\n  Cable tray | Felt Under-desk Tray | Clamp mount, no drilling | €38 | good\n  Light bar | Pick from 3 below | Warm 3000K for evenings | €79 | warn\n  total\n```',
          '```widget\n{"kind":"compare","title":"Monitor light bars","meta":"2700K–6500K · asymmetric beam","qty":1,"unit":"unit","budget":120,"currency":"EUR","pick":2,"items":[{"name":"Xiaomi Light Bar 1S","meta":"Wireless puck · Ra95","price":49,"icon":"star"},{"name":"BenQ ScreenBar Halo","meta":"Soft back bias glow on plaster","price":159,"icon":"star"},{"name":"Quntis Pro+ Remote","meta":"Warm 3000K · fits budget cleanly","price":79,"icon":"star"}]}\n```',
        ].join('\n\n'), now - 2 * HOUR),
      ],
    },

    'demo-launch': {
      version: 1,
      tokens: 2450,
      messages: [
        textMsg(ru
          ? 'Через 2 недели выпускаю своё маленькое приложение погоды Kite — без рекламы и паники. Набросай экран, доску на спринт и таймер обратного отсчёта.'
          : 'Launching my tiny calm weather app Kite in two weeks — zero ads, zero alarmist badges. Sketch the mobile screen, a sprint board, and a countdown.', now - 26 * HOUR - 4 * MIN),
        assistantMsg(ru ? [
          '```widget\n{"kind":"countdown","title":"Релиз Kite 1.0","meta":"App Store & TestFlight","from":"' + fromIso + '","to":"' + launchIso + '"}\n```',
          '```mermaid\nwireframe mobile\n  title Kite Weather\n  nav Лиссабон\n    links Поиск, Места\n  hero 22° · Мягкое солнце\n    text Лёгкий бриз с океана до 18:00, куртка понадобится только вечером\n    button На 7 дней\n  stats Сейчас\n    Ветер: 14 км/ч\n    Влажность: 58%\n    Закат: 19:46\n  cards Ближайшие часы\n    12:00: 24° ясно\n    15:00: 25° тепло\n    19:00: 20° мягкий свет\n```',
          '```mermaid\nplan\n  title Финальный спринт\n  Готово\n    График осадков | плавная кривая\n    Тёмная тема | матовый графит\n  В работе\n    Виджет на экран | 2 размера\n    Скриншоты стора | EN + RU\n  Перед релизом\n    Страница приватности | 1 абзац\n    Сборка TestFlight | прогон на iOS\n```',
        ].join('\n\n') : [
          '```widget\n{"kind":"countdown","title":"Kite 1.0 launch","meta":"App Store & TestFlight","from":"' + fromIso + '","to":"' + launchIso + '"}\n```',
          '```mermaid\nwireframe mobile\n  title Kite Weather\n  nav Lisbon\n    links Search, Places\n  hero 22° · Soft sun\n    text Light ocean breeze until 18:00; bring a thin layer after sunset\n    button 7-day view\n  stats Right now\n    Wind: 14 km/h\n    Humidity: 58%\n    Sunset: 19:46\n  cards Next hours\n    12:00: 24° clear\n    15:00: 25° warm\n    19:00: 20° golden hour\n```',
          '```mermaid\nplan\n  title Final sprint\n  Done\n    Rain curve | smooth stroke\n    Dark theme | matte graphite\n  In progress\n    Lock-screen widget | 2 sizes\n    Store screenshots | EN + RU\n  Before release\n    Privacy note | 1 plain paragraph\n    TestFlight RC | iOS smoke pass\n```',
        ].join('\n\n'), now - 26 * HOUR),
      ],
    },

    'demo-code': {
      version: 1,
      tokens: 2180,
      messages: [
        textMsg(ru
          ? 'Покажи визуально по шагам, как цикл for считает сумму в Python — так, чтобы было видно память и с коротким вопросом на проверку.'
          : 'Walk me through a Python running-sum loop step by step so I can actually see memory change, with a quick check question inside.', now - 4 * HOUR - 3 * MIN),
        assistantMsg(ru ? [
          'Листай шаги стрелками или жми **Play** — внизу сразу видно, какая ячейка списка читается и как обновляется `total`. На 6-м шаге ждёт быстрый вопрос:',
          '```widget\n{"kind":"code","lang":"python","title":"Сумма элементов списка","idea":"Держим одну коробку total и на каждом круге заменяем число внутри.","code":["nums = [4, 7, 3]","total = 0","for x in nums:","    total = total + x","print(total)"],"steps":[{"line":1,"read":"создаём список из 3 чисел","say":"Сохраняем [4, 7, 3] в памяти.","set":{"nums":[4,7,3]}},{"line":2,"read":"total получает 0","say":"Стартуем с нуля, чтобы было к чему прибавлять.","set":{"total":0}},{"line":3,"read":"берём первый элемент в x","say":"Индекс 0 — в x попадает 4.","set":{"x":4},"at":{"nums":0}},{"line":4,"read":"total = 0 + 4","calc":["total + x","0 + 4","4"],"say":"Старый 0 исчезает, в коробке лежит 4.","set":{"total":4}},{"line":3,"read":"берём следующий элемент","say":"Индекс 1 — в x попадает 7.","set":{"x":7},"at":{"nums":1}},{"line":4,"read":"total = 4 + 7","calc":["total + x","4 + 7","11"],"say":"Теперь total равен 11.","set":{"total":11},"ask":{"q":"Что окажется в total после этой строки?","options":[{"t":"7","ok":false,"why":"Цикл прибавляет x к total, а не затирает им."},{"t":"11","ok":true,"why":"Верно: 4 + 7 = 11 заменяет прежнее значение."}]}},{"line":3,"read":"последний элемент списка","say":"Индекс 2 — в x попадает 3.","set":{"x":3},"at":{"nums":2}},{"line":4,"read":"total = 11 + 3","calc":["total + x","11 + 3","14"],"say":"Итоговая сумма — 14.","set":{"total":14}},{"line":5,"read":"печатаем результат","say":"Выводим 14 на экран.","out":"14"}]}\n```',
          '```widget\n{"kind":"build","title":"kite-app · tests","branch":"main","steps":[{"name":"Lint & format","state":"ok","time":"1.4s"},{"name":"Unit tests (42/42)","state":"ok","time":"3.8s"},{"name":"Bundle check","state":"ok","time":"2.1s"}]}\n```',
        ].join('\n\n') : [
          'Step forward with the arrows or hit **Play** — watch the pointer walk `nums` while `total` updates in place. Step 6 has a quick sanity check:',
          '```widget\n{"kind":"code","lang":"python","title":"Running sum","idea":"Keep one box called total and replace its value on each pass.","code":["nums = [4, 7, 3]","total = 0","for x in nums:","    total = total + x","print(total)"],"steps":[{"line":1,"read":"nums stores 3 integers","say":"Put the list [4, 7, 3] in memory.","set":{"nums":[4,7,3]}},{"line":2,"read":"total gets 0","say":"Start the accumulator at zero.","set":{"total":0}},{"line":3,"read":"load first item into x","say":"Index 0 — x holds 4.","set":{"x":4},"at":{"nums":0}},{"line":4,"read":"total = 0 + 4","calc":["total + x","0 + 4","4"],"say":"Old 0 drops out; 4 takes its place.","set":{"total":4}},{"line":3,"read":"load next item into x","say":"Index 1 — x holds 7.","set":{"x":7},"at":{"nums":1}},{"line":4,"read":"total = 4 + 7","calc":["total + x","4 + 7","11"],"say":"total becomes 11.","set":{"total":11},"ask":{"q":"What will total hold after this line?","options":[{"t":"7","ok":false,"why":"It adds x to total rather than replacing with x."},{"t":"11","ok":true,"why":"Spot on: 4 + 7 = 11 replaces the previous 4."}]}},{"line":3,"read":"load final item into x","say":"Index 2 — x holds 3.","set":{"x":3},"at":{"nums":2}},{"line":4,"read":"total = 11 + 3","calc":["total + x","11 + 3","14"],"say":"Final sum is 14.","set":{"total":14}},{"line":5,"read":"print total","say":"Write 14 to output.","out":"14"}]}\n```',
          '```widget\n{"kind":"build","title":"kite-app · checks","branch":"main","steps":[{"name":"Lint & format","state":"ok","time":"1.4s"},{"name":"Unit tests (42/42)","state":"ok","time":"3.8s"},{"name":"Bundle check","state":"ok","time":"2.1s"}]}\n```',
        ].join('\n\n'), now - 4 * HOUR),
      ],
    },

    'demo-invoice': {
      version: 1,
      tokens: 1840,
      messages: [
        textMsg(ru
          ? 'Проверь суммы в октябрьском счёте для студии Nord и дай быстрый конвертер EUR → USD / GBP.'
          : 'Double-check the sums on my October invoice for Studio Nord, plus a quick EUR → USD / GBP converter.', now - 3 * DAY - 2 * MIN),
        assistantMsg(ru ? [
          'OpenGhost сам пересчитывает строки, налог и итог — здесь всё сходится до цента:',
          '```mermaid\ninvoice\n  title Счёт за октябрь\n  currency EUR\n  locale en-US\n  number INV-2026-104 | 2026-10-31\n  from Atelier Kite | EU 408192\n  to Studio Nord GmbH | DE 29844102\n  period 10/2026\n  due 2026-11-15\n  status paid\n  Дизайн системы экранов | 18 | 95 | 1710\n  Интерактивный прототип | 12 | 95 | 1140\n  Ревью вёрстки и анимаций | 6 | 95 | 570\n  tax VAT 19% | 649.80\n  total 4069.80\n  payable 4069.80\n```',
          '```widget\n{"kind":"currency","title":"Конвертер суммы счёта","base":"EUR","amount":4069.8,"rates":{"EUR":1,"USD":1.085,"GBP":0.842,"CHF":0.941},"names":{"EUR":"Евро","USD":"Доллар США","GBP":"Фунт","CHF":"Франк"}}\n```',
        ].join('\n\n') : [
          'OpenGhost verifies every line item, tax, and total automatically — every cent checks out here:',
          '```mermaid\ninvoice\n  title October invoice\n  currency EUR\n  locale en-US\n  number INV-2026-104 | 2026-10-31\n  from Atelier Kite | EU 408192\n  to Studio Nord GmbH | DE 29844102\n  period 10/2026\n  due 2026-11-15\n  status paid\n  Design system screens | 18 | 95 | 1710\n  Interactive prototype | 12 | 95 | 1140\n  Motion & UI review | 6 | 95 | 570\n  tax VAT 19% | 649.80\n  total 4069.80\n  payable 4069.80\n```',
          '```widget\n{"kind":"currency","title":"Invoice converter","base":"EUR","amount":4069.8,"rates":{"EUR":1,"USD":1.085,"GBP":0.842,"CHF":0.941},"names":{"EUR":"Euro","USD":"US Dollar","GBP":"Pound","CHF":"Swiss Franc"}}\n```',
        ].join('\n\n'), now - 3 * DAY),
      ],
    },

    // ---- Chat Mode: 3 models live unpicked comparison (Choose / Highlight / Fuse!) ----
    'demo-chat-multi': {
      version: 1,
      tokens: 3920,
      messages: [
        textMsg(ru
          ? 'Предложи один маленький, по-настоящему классный пет-проект, который реально доделать за выходные — без ИИ-хайпа и сложного бэкенда.'
          : 'Pitch me one tiny, genuinely joyful app I can actually finish this weekend — zero AI hype and zero heavy backend.', now - 10 * MIN),
        {
          role: 'multi',
          turn: 't-demo-1',
          at: now - 9 * MIN,
          picked: '',
          second: false,
          responses: [
            slotResp({
              slot: 's1',
              model: 'anthropic:claude-opus-5-5',
              name: 'Claude Opus 5.5',
              effort: 'high',
              at: now - 9 * MIN,
              dur: 4600,
              out: 195,
              content: ru
                ? '**«Вкусовой дневник чашек»** — карманный офлайн-журнал для кофе, чая или вина.\n\n- **1 экран на запись:** фото пачки, 3 тега вкуса (*персик, жасмин, карамель*), ползунок кислотность/сладость и одна строка «повторю ли?».\n- **Фишка:** карточка выглядит как бумажная бирка обжарщика и экспортируется в красивую картинку для друзей.\n- **Почему успеешь:** один `IndexedDB`, 4 компонента, ноль аккаунтов и ноль серверов.'
                : '**“Pocket Cup Log”** — a tactile offline tasting card app for filter coffee, tea, or natural wine.\n\n- **One screen per pour:** bag photo, 3 flavor tags (*peach, jasmine, honey*), an acidity/body dot, and a single *"buy again?"* toggle.\n- **The charm:** each entry renders like a letterpress roaster card you can export as a clean image.\n- **Why it ships Sunday:** local `IndexedDB`, 4 views, zero accounts, zero servers.',
            }),
            slotResp({
              slot: 's2',
              model: 'openai:gpt-5.2',
              name: 'GPT-5.2',
              effort: 'medium',
              at: now - 9 * MIN,
              dur: 3100,
              out: 170,
              content: ru
                ? '**«Тихие лавочки района»** — личная карта мест, где хорошо читать или гулять утром.\n\n- **Быстрый пин в 1 тап:** солнце/тень, уровень шума, есть ли рядом кофе и лучшее время дня.\n- **Генератор петли:** нажимаешь «25 минут» — приложение подбирает спокойный круг от дома до ближайшей точки и обратно.\n- **Стек на субботу:** Leaflet + OpenStreetMap + экспорт коллекции в `.json` ссылкой.'
                : '**“Quiet Bench Map”** — a personal map of sunlit benches, calm overlooks, and morning walking loops in your neighborhood.\n\n- **One-tap pin:** sun/shade, noise level, nearest coffee, and best hour of day.\n- **Loop picker:** tap *“25 min walk”* and it links two quiet spots into a calm circle back home.\n- **Weekend stack:** Leaflet + OpenStreetMap + shareable `.json` collections.',
            }),
            slotResp({
              slot: 's3',
              model: 'deepseek:deepseek-reasoner',
              name: 'DeepSeek Reasoner',
              effort: 'high',
              at: now - 9 * MIN,
              dur: 5200,
              out: 188,
              content: ru
                ? '**«Честный счётчик подписок»** — локальная страница, которая переводит регулярные траты в реальную цену года и часы работы.\n\n- **Шок-метрика:** вместо «€9.99/мес» показывает *«€120/год · 2 дня в Лиссабоне»*.\n- **Правило 1 клика:** напоминание за 3 дня до продления прямо в `.ics` для календаря — без пуш-сервера!\n- **Почему не забросишь:** экономит деньги уже в первый вечер запуска.'
                : '**“Honest Subscription Ledger”** — a local-only page that translates sneaky monthly charges into yearly cost and hours worked.\n\n- **Real framing:** instead of *“€9.99/mo”*, it shows *“€120/yr · 2 nights of tapas in Lisbon.”*\n- **Zero push server:** exports a 3-day-before-renewal `.ics` reminder straight into your calendar.\n- **Why you’ll keep using it:** pays for itself the very evening you finish coding it.',
            }),
          ],
        },
      ],
    },

    // ---- Chat Mode: Completed Fused reply (also armed with 3 slots for instant live multi-model prompts!) ----
    'demo-chat-fused': {
      version: 1,
      tokens: 2860,
      messages: [
        textMsg(ru
          ? 'Напиши вежливый, но твёрдый отказ на правки вне договора — хочется сохранить тёплые отношения и предложить оценить их отдельно.'
          : 'Write a warm yet firm reply declining out-of-scope edits — keep the relationship friendly and offer to quote them separately.', now - 40 * MIN),
        assistantMsg(ru ? [
          'Объединил мягкий тон **Claude**, чёткую рамку **GPT** и аккуратную вилку следующего шага от **DeepSeek**. Переключай варианты внизу карточки — текст плавно перепишется:',
          '```widget\n{"kind":"text","title":"Ответ клиенту","meta":"Собрано из 3 моделей","text":"Привет, Марина!\\n\\nИдея с новым разделом классная — он действительно усилит запуск. В текущий этап эти экраны не входят, поэтому, чтобы не сдвигать пятничный релиз, предлагаю сейчас закрыть основной объём, а доработку оценить и сделать отдельным спринтом на следующей неделе.\\n\\nПрислать короткую смету завтра утром?","variants":[{"label":"Естественнее","text":"Привет, Марина!\\n\\nИдея с новым разделом мне нравится — он хорошо дополнит релиз. Эти экраны выходят за рамки текущего этапа: чтобы не двигать пятницу, давай сначала спокойно сдадим основу, а новый блок я оценю отдельно на следующую неделю.\\n\\nСкинуть расчёт завтра утром?"},{"label":"Короче","text":"Привет, Марина! Классная идея. Эти экраны вне текущего договора — чтобы уложиться в пятницу, предлагаю вынести их в отдельный мини-спринт. Прислать оценку завтра?"},{"label":"Теплее","text":"Привет, Марина!\\n\\nСпасибо, что прислала — дополнительный раздел и правда здорово усилит запуск. Очень хочу, чтобы мы спокойно вышли в пятницу без спешки, поэтому предлагаю сначала красиво закрыть основной этап, а этот блок оценить отдельно и взяться за него сразу после релиза.\\n\\nУдобно, если пришлю смету завтра утром?"}]}\n```',
        ].join('\n\n') : [
          'Blended **Claude’s** warmth, **GPT’s** crisp boundary, and **DeepSeek’s** clean next step. Switch tones below to watch it smoothly rewrite:',
          '```widget\n{"kind":"text","title":"Client reply","meta":"Fused from 3 models","text":"Hi Maya,\\n\\nLove the idea for the extra section — it would genuinely strengthen the launch. Since those screens sit outside our current scope, let’s keep Friday’s release on track first and quote the addition as a focused mini-sprint next week.\\n\\nWant me to send a quick estimate tomorrow morning?","variants":[{"label":"More natural","text":"Hi Maya,\\n\\nI really like the idea for that extra section — it’ll add a lot. It sits outside our current phase, so to protect Friday’s launch let’s wrap the core screens first and handle this as a separate follow-up next week.\\n\\nShould I send over a quick quote tomorrow morning?"},{"label":"Shorter","text":"Hi Maya — great idea. Those screens are outside the current scope, so to hit Friday let’s quote them as a quick mini-sprint next week. Send an estimate tomorrow?"},{"label":"Warmer","text":"Hi Maya,\\n\\nThanks for sharing this — the extra section would be such a nice touch for launch. I want to make sure Friday goes out calm and unhurried, so let’s finish our agreed scope first and then I’d be glad to price this out as a focused sprint right after.\\n\\nWould tomorrow morning work for a quick estimate?"}]}\n```',
        ].join('\n\n'), now - 36 * MIN, {
          turn: 't-fused-1',
          model: 'anthropic:claude-opus-5-5',
          modelName: 'Claude Opus 5.5',
          effort: 'high',
          speed: 'standard',
          chosen: true,
          fused: true,
          context: 4120,
          usage: { input: 3100, cached: 2400, written: 0, output: 240, requests: 1 },
          extraUsage: [
            { model: 'openai:gpt-5.2', usage: { input: 3100, cached: 2400, written: 0, output: 190, requests: 1 } },
            { model: 'deepseek:deepseek-reasoner', usage: { input: 3100, cached: 2400, written: 0, output: 210, requests: 1 } },
          ],
        }),
      ],
    },

    // ---- Chat Mode: Single-model ready for "Compare with…" ----
    'demo-chat-compare': {
      version: 1,
      tokens: 2120,
      messages: [
        textMsg(ru
          ? 'Для тихого домашнего стола и редких поездок — лучше взять Mac mini M4 или MacBook Air 15″?'
          : 'For a quiet home desk with occasional trips — Mac mini M4 or MacBook Air 15″?', now - 3 * HOUR - 2 * MIN),
        assistantMsg(ru ? [
          'Если **85%+ времени** ты работаешь за своим дубовым столом с внешним монитором, **Mac mini M4** выигрывает по цене за гигабайт памяти, портам и тишине. **MacBook Air** побеждает только тогда, когда поездка или кофейня случаются каждую неделю.',
          '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Тишина, Порты, Цена/RAM, Мобильность, Стол\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
          'Компромисс, который часто оказывается самым приятным: **Mac mini** дома + **iPad** в дорогу (на пару дней с лёгкой клавиатурой его хватает с головой).',
          '*Попробуйте нажать **«Сравнить с…»** под этим ответом, чтобы услышать контр-аргумент другой модели!*',
        ].join('\n\n') : [
          'If **85%+ of your week** is spent at that oak desk with an external monitor, **Mac mini M4** wins on RAM per dollar, ports, and zero battery wear. **MacBook Air 15″** only pulls ahead if café mornings or travel happen every week.',
          '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Silence, Ports, Value/RAM, Mobility, Desk\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
          'A pairing many people love: **Mac mini** anchored at home + an **iPad** for light weekend trips.',
          '*Try clicking **“Compare with…”** below this message to invite a second model for a counter-take!*',
        ].join('\n\n'), now - 3 * HOUR, {
          model: 'anthropic:claude-sonnet-5-5',
          modelName: 'Claude Sonnet 5.5',
          effort: 'medium',
          speed: 'standard',
        }),
      ],
    },
  };

  // ---- Rich Per-Chat Notes (EVERY SINGLE seeded chat has Notes with aligned tables & checklists!) ----
  const notes = {
    'demo-lisbon': {
      version: 1,
      next: 3,
      items: [
        noteItem('n1', {
          at: now - 14 * MIN,
          by: 'agent',
          pinned: true,
          text: ru ? 'Лиссабон · 3 дня (таблица и вещи)' : 'Lisbon · 3-day table & packing list',
          html: ru
            ? `<h1>Лиссабон · 3 дня</h1><p>Маршрут собран под <mark data-tone="blue">ранние прогулки до 9:00</mark> и <mark data-tone="orange">светлый фильтр-кофе</mark>.</p><h2>План и бюджет</h2><pre>День │ Район         │ Точка               │  €\n─────┼───────────────┼─────────────────────┼─────\nПт   │ Алфама        │ Трамвай 28E (07:15) │   6\nПт   │ Шиаду         │ Fábrica V60         │  14\nСб   │ Принсипи-Реал │ Copenhagen Coffee   │  18\nСб   │ Белен         │ MAAT и набережная   │  24\nВс   │ Синтра        │ Regaleira (08:40)   │  42\n─────┴───────────────┴─────────────────────┴─────</pre><h2>С собой</h2><ul class="notepad-checks"><li data-done="true">Билеты на утренний поезд в Синтру</li><li data-done="true">Удобные кроссовки для брусчатки</li><li>Тонкая ветровка к океану (после 18:00)</li><li>Карта Navegante на трамвай и паром</li></ul>`
            : `<h1>Lisbon · 3 calm days</h1><p>Tailored for <mark data-tone="blue">walks before 9:00</mark> and <mark data-tone="orange">light-roast filter</mark>.</p><h2>Schedule &amp; stops</h2><pre>Day │ Area          │ Stop                │   €\n────┼───────────────┼─────────────────────┼─────\nFri │ Alfama        │ Tram 28E (07:15)    │   6\nFri │ Chiado        │ Fábrica V60         │  14\nSat │ Príncipe Real │ Copenhagen Coffee   │  18\nSat │ Belém         │ MAAT riverfront     │  24\nSun │ Sintra        │ Regaleira (08:40)   │  42\n────┴───────────────┴─────────────────────┴─────</pre><h2>Packing &amp; bookings</h2><ul class="notepad-checks"><li data-done="true">Early Rossio → Sintra train ticket</li><li data-done="true">Grippy sneakers for steep cobbles</li><li>Light windbreaker for sunset breeze</li><li>Top up Navegante transit card</li></ul>`,
        }),
        noteItem('n2', {
          at: now - 12 * MIN,
          by: 'agent',
          text: ru ? 'Запомненные адреса кофеен' : 'Saved specialty coffee spots',
          html: ru
            ? `<h1>Кофейни без толп</h1><blockquote>Приходить до 09:30 — в это время свежий батч и свободные столики у окна.</blockquote><ul><li><b>Fábrica</b> — мытая Кения, тёплые паштейш</li><li><b>Comoba</b> — утренний свет, тихий зал</li><li><b>Hello, Kristof</b> — журналы и фильтр</li></ul>`
            : `<h1>Quiet coffee list</h1><blockquote>Arrive before 09:30 for fresh batch pours and sunlit window seats.</blockquote><ul><li><b>Fábrica</b> — washed Kenya, warm nata</li><li><b>Comoba</b> — soft light, calm tables</li><li><b>Hello, Kristof</b> — print magazines &amp; V60</li></ul>`,
        }),
      ],
    },

    'demo-pitch': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 48 * MIN,
          by: 'agent',
          pinned: true,
          text: ru ? 'Триггеры прессинга 4-3-3' : '4-3-3 pressing triggers',
          html: ru
            ? `<h1>Ловушка на бровке</h1><p>Сигнал старта: <mark data-tone="green">передача ЦЗ → правый защитник</mark>.</p><h2>Роли</h2><pre>Игрок │ Сигнал         │ Кого закрывает\n──────┼────────────────┼─────────────────\nLW    │ Мяч в пути     │ Пас по бровке\nST    │ Приём RB       │ Возврат на ЦЗ\nLCM   │ Поворот RB     │ Опорника в центре\nCM    │ Смещение вверх │ Диагональ на 10-ку</pre><ul class="notepad-checks"><li data-done="true">Разобрать дугу забегания LW</li><li>Взять 2 манишки разных цветов на четверг</li></ul>`
            : `<h1>Touchline trap</h1><p>Trigger: <mark data-tone="green">RCB square pass to RB</mark>.</p><h2>Assignments</h2><pre>Role │ Trigger        │ Cuts off\n─────┼────────────────┼───────────────────\nLW   │ Ball traveling │ Down-the-line pass\nST   │ RB first touch │ Back pass to RCB\nLCM  │ RB hip turn    │ Near-side pivot\nCM   │ Line steps up  │ Switch to their #10</pre><ul class="notepad-checks"><li data-done="true">Walk through LW curved press angle</li><li>Bring spare bibs for Thursday session</li></ul>`,
        }),
      ],
    },

    'demo-rt-morning': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 3 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Формат утреннего брифинга' : 'Morning brief format',
          html: ru
            ? `<h1>Правила брифинга</h1><p>Коротко, спокойно, <mark data-tone="lilac">без новостного шума</mark>.</p><pre>Блок      │ Когда      │ Источник\n──────────┼────────────┼──────────────\nКалендарь │ Ежедневно  │ OpenGhost Cal\nСон/вода  │ Ежедневно  │ Лог заметок\nBTC/USD   │ Пн–Пт      │ 1D / 1W график</pre><ul class="notepad-checks"><li data-done="true">Пропускать курс в выходные</li><li data-done="true">Показывать первое фокус-окно</li></ul>`
            : `<h1>Brief template</h1><p>Short, grounded, <mark data-tone="lilac">zero breaking-news noise</mark>.</p><pre>Section   │ Cadence    │ Source\n──────────┼────────────┼──────────────\nCalendar  │ Daily      │ OpenGhost Cal\nSleep/H2O │ Daily      │ Saved notes\nBTC/USD   │ Mon–Fri    │ 1D / 1W curve</pre><ul class="notepad-checks"><li data-done="true">Skip market charts on weekends</li><li data-done="true">Highlight first deep-work block</li></ul>`,
        }),
      ],
    },

    'demo-rt-friday': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 2 * DAY,
          by: 'agent',
          pinned: true,
          text: ru ? 'Часы фокуса · план vs факт' : 'Focus hours · target vs actual',
          html: ru
            ? `<h1>Недельный баланс</h1><pre>Направление │ План │ Факт │ Статус\n────────────┼──────┼──────┼───────\nKite app    │ 18 ч │ 20 ч │  +2 ч\nКлиент Nord │ 12 ч │ 12 ч │  ровно\nСпорт       │  3 ч │  3 ч │  ровно\nСозвоны     │ &lt;6 ч │  4 ч │  супер</pre><ul class="notepad-checks"><li data-done="true">Недельная смета в норме (€318 / €380)</li><li>Заказать зерно до субботы</li></ul>`
            : `<h1>Weekly balance</h1><pre>Area        │ Goal │ Done │ Delta\n────────────┼──────┼──────┼──────\nKite app    │ 18 h │ 20 h │ +2 h\nStudio Nord │ 12 h │ 12 h │ exact\nTraining    │  3 h │  3 h │ exact\nMeetings    │ &lt;6 h │  4 h │ calm</pre><ul class="notepad-checks"><li data-done="true">Under budget (€318 / €380)</li><li>Reorder light-roast beans</li></ul>`,
        }),
      ],
    },

    'demo-ramen': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 5 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Пропорции тарэ и бульона' : 'Tare & broth ratio table',
          html: ru
            ? `<h1>База на 1 тарелку</h1><pre>Компонент    │ Объём  │ Темп / время\n─────────────┼────────┼──────────────\nТарэ сёю     │  30 мл │ на дно миски\nАрома-масло  │  10 мл │ чеснок + лук\nБульон даси  │ 350 мл │ 90 °C\nЯйцо         │   1 шт │ 6:30 + лёд</pre><h2>Купить к воскресенью</h2><ul class="notepad-checks"><li data-done="true">Водоросли комбу и нори</li><li>Свежая лапша 520 г</li><li>Пучок зелёного лука</li></ul>`
            : `<h1>Single-bowl ratio</h1><pre>Component    │ Amount │ Note\n─────────────┼────────┼──────────────\nShoyu tare   │  30 ml │ warm bowl\nAroma oil    │  10 ml │ garlic/scall.\nDashi broth  │ 350 ml │ 90 °C\nEgg          │   1 pc │ 6:30 + ice</pre><h2>Market checklist</h2><ul class="notepad-checks"><li data-done="true">Kombu &amp; toasted nori</li><li>520 g fresh wavy noodles</li><li>Bunch of crisp scallions</li></ul>`,
        }),
      ],
    },

    'demo-coffee': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 1 * DAY,
          by: 'agent',
          pinned: true,
          text: ru ? 'Журнал обжарок (4 пачки)' : 'Bean tasting log (4 bags)',
          html: ru
            ? `<h1>Журнал V60</h1><p>Агент сохраняет <mark data-tone="orange">удачный помол</mark> для каждой пачки:</p><pre>Лот             │ Клики │ °C │ Оценка\n────────────────┼───────┼────┼───────\nЭфиопия Гуджи   │  24   │ 92 │ 9.4 ★\nКения Ньери     │  23   │ 93 │ 9.1 ★\nКолумбия Розовый│  25   │ 91 │ 8.8\nКоста-Рика Мёд  │  26   │ 90 │ 8.5</pre><ul class="notepad-checks"><li data-done="true">Промывать фильтр горячей водой</li><li>Попробовать 24 клика завтра утром</li></ul>`
            : `<h1>V60 tasting log</h1><p>Saved <mark data-tone="orange">dialed-in grind</mark> across recent bags:</p><pre>Origin          │ Click │ °C │ Score\n────────────────┼───────┼────┼──────\nEthiopia Guji   │  24   │ 92 │ 9.4 ★\nKenya Nyeri     │  23   │ 93 │ 9.1 ★\nColombia Pink B │  25   │ 91 │ 8.8\nCosta Rica Honey│  26   │ 90 │ 8.5</pre><ul class="notepad-checks"><li data-done="true">Rinse paper filter thoroughly</li><li>Test 24 clicks tomorrow at 92 °C</li></ul>`,
        }),
      ],
    },

    'demo-desk': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 2 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Замеры стола и кабели' : 'Desk measurements & cables',
          html: ru
            ? `<h1>Дубовый стол · замеры</h1><pre>Параметр       │ Размер  │ Примечание\n───────────────┼─────────┼───────────────\nСтолешница     │ 160×75  │ толщина 3.2 см\nДо окна слева  │  18 см  │ штора лён\nМежду колонками│ 102 см  │ разворот 16°\nКронштейн макс │  11 кг  │ монитор 6.4 кг</pre><ul class="notepad-checks"><li data-done="true">Спрятать блок питания в лоток</li><li>Добавить мягкую лампу 3000K</li><li>Стянуть провод клавиатуры в оплётку</li></ul>`
            : `<h1>Oak desk measurements</h1><pre>Spec           │ Value   │ Note\n───────────────┼─────────┼──────────────\nDesktop        │ 160×75  │ 3.2 cm solid\nWindow gap     │  18 cm  │ linen drape\nSpeaker span   │ 102 cm  │ 16° toe-in\nArm capacity   │  11 kg  │ display 6.4kg</pre><ul class="notepad-checks"><li data-done="true">Hide power brick inside felt tray</li><li>Pick warm 3000K light bar</li><li>Bundle monitor cable down arm</li></ul>`,
        }),
      ],
    },

    'demo-launch': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 26 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Этапы релиза Kite 1.0' : 'Kite 1.0 release milestones',
          html: ru
            ? `<h1>Kite 1.0 · чекпоинты</h1><pre>Этап          │ Срок   │ Статус\n──────────────┼────────┼─────────\nЯдро прогноза │ Готово │ ✓ Done\nТёмная тема   │ Готово │ ✓ Done\nВиджет iOS    │ Ср     │ В работе\nСборка RC     │ Пн     │ Ожидает</pre><ul class="notepad-checks"><li data-done="true">Иконка 1024×1024 без глянца</li><li>Текст описания на EN и RU</li><li>Короткий пост в GitHub Releases</li></ul>`
            : `<h1>Kite 1.0 · milestones</h1><pre>Milestone     │ Target │ Status\n──────────────┼────────┼───────────\nForecast core │ Ready  │ ✓ Done\nDark theme    │ Ready  │ ✓ Done\niOS widget    │ Wed    │ In progress\nTestFlight RC │ Mon    │ Queued</pre><ul class="notepad-checks"><li data-done="true">Matte 1024×1024 app icon</li><li>Store copy in EN &amp; RU</li><li>Short release post draft</li></ul>`,
        }),
      ],
    },

    'demo-code': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 4 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Шпаргалка по сложности' : 'Complexity cheat-sheet',
          html: ru
            ? `<h1>Частые паттерны</h1><pre>Паттерн       │ Время    │ Память\n──────────────┼──────────┼───────\nОдин цикл     │ O(n)     │ O(1)\nДва указателя │ O(n)     │ O(1)\nСловарь/Hash  │ O(n)     │ O(n)\nБинпоиск      │ O(log n) │ O(1)</pre><ul class="notepad-checks"><li data-done="true">Пройти мини-тест на шаге 6</li><li>Разобрать два указателя следующим</li></ul>`
            : `<h1>Core patterns</h1><pre>Pattern       │ Time     │ Space\n──────────────┼──────────┼──────\nSingle loop   │ O(n)     │ O(1)\nTwo pointers  │ O(n)     │ O(1)\nHash lookup   │ O(n)     │ O(n)\nBinary search │ O(log n) │ O(1)</pre><ul class="notepad-checks"><li data-done="true">Finish step-6 inline quiz</li><li>Trace two-pointers next</li></ul>`,
        }),
      ],
    },

    'demo-invoice': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 3 * DAY,
          by: 'agent',
          pinned: true,
          text: ru ? 'Реестр счетов Q4' : 'Q4 billing ledger',
          html: ru
            ? `<h1>Счета · Q4 2026</h1><pre>Номер  │ Клиент      │    Сумма │ Статус\n───────┼─────────────┼──────────┼────────\n#102   │ Luma Press  │ 2 450 €  │ Оплачен\n#103   │ Moss Audio  │ 1 820 €  │ Оплачен\n#104   │ Studio Nord │ 4 069 €  │ Оплачен</pre><ul class="notepad-checks"><li data-done="true">Сверить НДС 19% (€649.80)</li><li>Отложить налоговый резерв 25%</li></ul>`
            : `<h1>Invoices · Q4 2026</h1><pre>No.    │ Client      │   Amount │ Status\n───────┼─────────────┼──────────┼───────\n#102   │ Luma Press  │  €2,450  │ Paid\n#103   │ Moss Audio  │  €1,820  │ Paid\n#104   │ Studio Nord │  €4,069  │ Paid</pre><ul class="notepad-checks"><li data-done="true">Verify 19% VAT (€649.80)</li><li>Move 25% into tax reserve</li></ul>`,
        }),
      ],
    },

    'demo-chat-multi': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 8 * MIN,
          by: 'agent',
          pinned: true,
          text: ru ? 'Оценка 3 идей моделей' : '3-model idea scorecard',
          html: ru
            ? `<h1>Сравнение идей</h1><pre>Критерий │ Claude │ GPT  │ DeepSeek\n─────────┼────────┼──────┼─────────\nУют      │  ★★★★★ │ ★★★★ │ ★★★\nПольза   │  ★★★★  │ ★★★★ │ ★★★★★\nЗа 2 дня │  Да    │ Да   │ Да</pre><p>Совет: выдели любимые строчки в любой карточке и нажми <mark data-tone="blue">Собрать лучшее</mark>.</p>`
            : `<h1>Quick scorecard</h1><pre>Criteria │ Claude │ GPT  │ DeepSeek\n─────────┼────────┼──────┼─────────\nCharm    │  ★★★★★ │ ★★★★ │ ★★★\nUtility  │  ★★★★  │ ★★★★ │ ★★★★★\n2-day fit│  Yes   │ Yes  │ Yes</pre><p>Tip: highlight your favorite lines inside any card and click <mark data-tone="blue">Fuse the best</mark>.</p>`,
        }),
      ],
    },

    'demo-chat-fused': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 35 * MIN,
          by: 'agent',
          pinned: true,
          text: ru ? 'Матрица тона в письмах' : 'Email tone guidelines',
          html: ru
            ? `<h1>Тон переписки</h1><pre>Ситуация      │ Тон        │ Финал письма\n──────────────┼────────────┼─────────────────\nДоп. правки   │ Тёплый     │ Вилка + смета\nПеренос срока │ Спокойный  │ Новая точная дата\nНовый клиент  │ Короткий   │ 2 слота на звонок</pre><ul class="notepad-checks"><li data-done="true">Без извинений за границы договора</li><li data-done="true">Всегда предлагать понятный следующий шаг</li></ul>`
            : `<h1>Tone guidelines</h1><pre>Situation     │ Tone       │ Ending CTA\n──────────────┼────────────┼─────────────────\nScope creep   │ Warm/firm  │ Separate quote\nSlipping date │ Calm/clear │ Exact new date\nNew inquiry   │ Concise    │ 2 call slots</pre><ul class="notepad-checks"><li data-done="true">Never apologize for agreed boundaries</li><li data-done="true">Always close with one clear next step</li></ul>`,
        }),
      ],
    },

    'demo-chat-compare': {
      version: 1,
      next: 2,
      items: [
        noteItem('n1', {
          at: now - 3 * HOUR,
          by: 'agent',
          pinned: true,
          text: ru ? 'Сравнение конфигов M4' : 'M4 spec comparison',
          html: ru
            ? `<h1>Mac mini vs Air 15″</h1><pre>Параметр │ mini M4   │ Air 15″ M4\n─────────┼───────────┼───────────\nПамять   │ 24 ГБ     │ 24 ГБ\nЭкран    │ внешний   │ 15.3″\nПорты    │ 5×USB-C+  │ 2×USB-C\nБюджет   │ ~899 €    │ ~1 699 €</pre><ul class="notepad-checks"><li>Нажать «Сравнить с…» для мнения GPT-5.2</li></ul>`
            : `<h1>Mac mini vs Air 15″</h1><pre>Spec     │ mini M4   │ Air 15″ M4\n─────────┼───────────┼───────────\nMemory   │ 24 GB     │ 24 GB\nDisplay  │ external  │ 15.3″\nPorts    │ 5×USB-C+  │ 2×USB-C\nPrice    │ ~€899     │ ~€1,699</pre><ul class="notepad-checks"><li>Click “Compare with…” for GPT-5.2’s take</li></ul>`,
        }),
      ],
    },
  };

  // ---- Long-term Memory ----
  const memory = {
    version: 1,
    on: true,
    next: 7,
    items: ru ? [
      { id: 'm1', text: 'Любит утренние прогулки до 9:00 и тихие места без очередей', at: now - 14 * MIN, by: 'agent' },
      { id: 'm2', text: 'Заваривает светлую обжарку в воронке V60 (база 15 г / 250 мл, 92 °C)', at: now - 1 * DAY, by: 'agent' },
      { id: 'm3', text: 'Рабочий стол из дуба 160×75 см, без RGB-подсветки, спокойная палитра', at: now - 2 * HOUR, by: 'agent' },
      { id: 'm4', text: 'По четвергам играет в футбол в схеме 4-3-3 в центре поля', at: now - 3 * DAY, by: 'agent' },
      { id: 'm5', text: 'Предпочитает короткие практичные ответы с живыми виджетами вместо длинных простыней', at: now - 10 * DAY, by: 'user' },
      { id: 'm6', text: 'Готовит релиз независимого погодного приложения Kite 1.0', at: now - 11 * DAY, by: 'agent' },
    ] : [
      { id: 'm1', text: 'Prefers calm morning walks before 9:00 and skipping tourist queues', at: now - 14 * MIN, by: 'agent' },
      { id: 'm2', text: 'Brews light-roast filter coffee in a V60 (baseline 15 g / 250 ml, 92 °C)', at: now - 1 * DAY, by: 'agent' },
      { id: 'm3', text: 'Works at a 160×75 cm pale oak desk; zero RGB, calm natural materials', at: now - 2 * HOUR, by: 'agent' },
      { id: 'm4', text: 'Plays Thursday football in a 4-3-3 midfield #8 role', at: now - 3 * DAY, by: 'agent' },
      { id: 'm5', text: 'Likes concise practical answers with interactive widgets over walls of text', at: now - 10 * DAY, by: 'user' },
      { id: 'm6', text: 'Preparing v1.0 launch of indie weather app Kite', at: now - 11 * DAY, by: 'agent' },
    ],
  };

  // ---- Active Routines ----
  const routines = [
    {
      id: 'demo-r1',
      text: ru ? 'Короткий утренний брифинг: фокус-окно, метрики сна и курс BTC' : 'Calm morning brief: deep-work window, sleep metrics & BTC',
      chat: 'demo-rt-morning',
      own: true,
      effort: 'medium',
      rule: { kind: 'daily', time: '08:30' },
      paused: false,
      by: 'user',
      created: now - 18 * DAY,
      next: nextMorning,
      last: now - 3 * HOUR,
      runs: 14,
    },
    {
      id: 'demo-r2',
      text: ru ? 'Итоги недели: траты по категориям и 3 хвоста до понедельника' : 'Weekly wrap-up: category spending & loose ends before Monday',
      chat: 'demo-rt-friday',
      own: true,
      effort: 'medium',
      rule: { kind: 'weekly', days: [5], time: '17:30' },
      paused: false,
      by: 'agent',
      created: now - 25 * DAY,
      next: nextFriday,
      last: now - 2 * DAY,
      runs: 4,
    },
  ];

  // ---- Calendar events & tasks ----
  const calendar = {
    zone: 'local',
    feeds: [],
    tags: [
      { id: 't-studio', name: ru ? 'Студия' : 'Studio', tone: 'blue' },
      { id: 't-trip', name: ru ? 'Поездки' : 'Travel', tone: 'orange' },
      { id: 't-life', name: ru ? 'Жизнь' : 'Personal', tone: 'green' },
    ],
    items: [
      {
        id: 'cal-1', kind: 'event',
        title: ru ? 'Фокус-окно: виджет Kite' : 'Deep work: Kite iOS widget',
        note: ru ? 'До первого звонка в 13:00' : 'Clean block before 13:00 call',
        place: '', date: isoDate(now), time: '09:30', dur: 150, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 15,
        tag: 't-studio', priority: 2, by: 'agent', chat: 'demo-launch', created: now - 2 * DAY, updated: now - 2 * DAY,
      },
      {
        id: 'cal-2', kind: 'event',
        title: ru ? 'Футбол 4-3-3' : 'Thursday football (4-3-3)',
        note: ru ? 'Проверить ловушку на бровке' : 'Test touchline pressing trap',
        place: ru ? 'Поле у парка' : 'Park pitch',
        date: isoDate(now + 1 * DAY), time: '19:30', dur: 90, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 30,
        tag: 't-life', priority: 1, by: 'user', chat: 'demo-pitch', created: now - 4 * DAY, updated: now - 4 * DAY,
      },
      {
        id: 'cal-3', kind: 'event',
        title: ru ? 'Выходные в Лиссабоне' : 'Lisbon weekend trip',
        note: ru ? 'Трамвай 28E в 07:15, Fábrica V60' : 'Tram 28E at 07:15, Fábrica V60',
        place: 'Lisbon', date: isoDate(now + 3 * DAY), time: '07:15', dur: null, days: 3, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 60,
        tag: 't-trip', priority: 2, by: 'agent', chat: 'demo-lisbon', created: now - 1 * DAY, updated: now - 1 * DAY,
      },
      {
        id: 'cal-4', kind: 'task',
        title: ru ? 'Заказать Эфиопию Гуджи 250 г' : 'Reorder Ethiopia Guji 250 g',
        note: ru ? 'Светлая обжарка под фильтр' : 'Light filter roast',
        place: '', date: isoDate(now + 1 * DAY), time: null, dur: null, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: null,
        tag: 't-life', priority: 0, by: 'agent', chat: 'demo-coffee', created: now - 1 * DAY, updated: now - 1 * DAY,
      },
      {
        id: 'cal-5', kind: 'task',
        title: ru ? 'Сборка TestFlight Kite 1.0' : 'Upload Kite 1.0 TestFlight RC',
        note: '', place: '', date: isoDate(now + 5 * DAY), time: '11:00', dur: 60, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 30,
        tag: 't-studio', priority: 3, by: 'user', chat: 'demo-launch', created: now - 3 * DAY, updated: now - 3 * DAY,
      },
    ],
  };

  return { index, chats, notes, memory, routines, calendar };
}

// -----------------------------------------------------------------------------
// Live Streaming Scenarios (EN + RU, with multi-model `variants` & `fuse`)
// -----------------------------------------------------------------------------

const SCENARIOS = [
  // 0. Flagship Lisbon tram 28E (live opening animation with attached photo + per-file note!)
  {
    match: /lisbon|alfama|tram|sintra|лиссабон|алфам|трамва|синтр/i,
    en: {
      title: 'Weekend in Lisbon',
      thinking: 'Spotted the Alfama Tram 28E curve and your note about catching empty morning light — checking sunrise, building a 3-day route and budget.',
      reply: [
        'Got your note on the photo — to catch **that exact empty morning light on Tram 28E**, board at `Martim Moniz` at **07:15** (by 09:30 the queue wraps the block). Here is the forecast, a 3-day route and a live budget for two:',
        '```widget\n{"kind":"weather","place":"Lisbon","now":{"day":0,"hour":10},"days":[{"name":"Friday","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Sunny","wind":"14 km/h"},{"name":"Saturday","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Light breeze","wind":"19 km/h"},{"name":"Sunday","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Clear","wind":"11 km/h"}],"pills":[{"label":"Sunrise 07:12","tone":"day"},{"label":"Sunset 19:46","tone":"sunset"},{"label":"Ocean 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
        '```mermaid\nroute\n  title Three calm days in Lisbon\n  Day 1 · Alfama & Baixa\n  Tram 28E (Martim Moniz) | 07:15 | Empty car up to Miradouro da Graça\n    walk | 18 min | quiet tiled stairways\n  Fábrica Coffee Roasters | 09:10 | Washed Kenya V60 & warm pastel de nata\n    walk | 22 min | across Chiado\n  Senhora do Monte | 19:15 | Softest sunset view over the Tagus\n  Day 2 · River & ceramics\n  Copenhagen Coffee Lab | 08:30 | Garden filter pour in Príncipe Real\n    tram 15E | 25 min | along the river\n  MAAT & Belém riverfront | 11:00 | Breezy walk skipping midday queues\n  Day 3 · Cliffs & Sintra\n  Quinta da Regaleira | 08:40 | First train from Rossio ahead of tour buses\n    train | 40 min | 28 km\n  Praia da Ursa | 15:30 | Wild Atlantic overlook\n```',
        '```widget\n{"kind":"budget","title":"3-day Lisbon budget","currency":"EUR","people":2,"items":[{"name":"Boutique stay (2 nights)","amount":290,"min":160,"max":520,"step":10},{"name":"Filter coffee & dinners","amount":210,"min":120,"max":420,"step":10},{"name":"Trains, tram & ferry","amount":46,"min":20,"max":110,"step":2},{"name":"Tickets & azulejo tiles","amount":74,"min":20,"max":200,"step":5}]}\n```',
      ],
    },
    ru: {
      title: 'Выходные в Лиссабоне',
      thinking: 'Вижу кадр с трамваем 28E в Алфаме и вашу подпись к фото про утренний свет без толп — собираю погоду, маршрут на 3 дня и бюджет.',
      reply: [
        'Учёл вашу подпись к фото — чтобы поймать **точно такой же мягкий свет без толп у трамвая 28E**, садитесь на `Martim Moniz` в **07:15** (к 09:30 там уже часовая очередь). Ниже погода, маршрут на 3 дня и бюджет на двоих:',
        '```widget\n{"kind":"weather","place":"Лиссабон","now":{"day":0,"hour":10},"days":[{"name":"Пятница","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Ясно","wind":"14 км/ч"},{"name":"Суббота","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Лёгкий бриз","wind":"19 км/ч"},{"name":"Воскресенье","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Солнечно","wind":"11 км/ч"}],"pills":[{"label":"Рассвет 07:12","tone":"day"},{"label":"Закат 19:46","tone":"sunset"},{"label":"Океан 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
        '```mermaid\nroute\n  title Спокойные 3 дня в Лиссабоне\n  День 1 · Алфама и Байша\n  Трамвай 28E (Martim Moniz) | 07:15 | Пустой вагон до смотровой Graça\n    пешком | 18 мин | тихие лестницы вниз\n  Fábrica Coffee Roasters | 09:10 | Кения V60 и тёплая паштел-де-ната\n    пешком | 22 мин | через площадь Шиаду\n  Miradouro da Senhora do Monte | 19:15 | Самый мягкий свет на закате\n  День 2 · Река и керамика\n  Copenhagen Coffee Lab | 08:30 | Утренний фильтр в саду Принсипи-Реал\n    трамвай 15E | 25 мин | вдоль Тежу\n  MAAT и набережная Белен | 11:00 | Прогулка у воды без очередей\n  День 3 · Океан и Синтра\n  Синтра (Quinta da Regaleira) | 08:40 | Первый поезд с Rossio, пока нет автобусов\n    поезд | 40 мин | 28 км\n  Praia da Ursa | 15:30 | Утёсы и закатный ветер\n```',
        '```widget\n{"kind":"budget","title":"Бюджет на 3 дня","currency":"EUR","people":2,"items":[{"name":"Отель в Принсипи-Реал (2 ночи)","amount":290,"min":160,"max":520,"step":10},{"name":"Кофе, завтраки и ужины","amount":210,"min":120,"max":420,"step":10},{"name":"Поезда, трамвай и паром","amount":46,"min":20,"max":110,"step":2},{"name":"Билеты и керамика домой","amount":74,"min":20,"max":200,"step":5}]}\n```',
      ],
    },
  },

  // 1. Weekend indie project (flagship 3-model live Chat showcase!)
  {
    match: /weekend|pet.?project|indie|app.?idea|brainstorm|стартап|пет.?проект|иде.*приложен|выходн.*проект|мозгов/i,
    en: {
      title: 'Weekend app idea',
      thinking: 'Thinking of something small, tactile, and actually finishable between Saturday coffee and Sunday evening.',
      reply: [
        'Build **“Pocket Cup Log”** — a calm offline tasting card app for filter coffee, tea, or natural wine. One screen, zero accounts, instant charm.',
        '```mermaid\nwireframe mobile\n  title Pocket Cup Log\n  nav My shelf\n    links Beans, Cards\n  hero Ethiopia Guji · 9.4 ★\n    text Washed · 24 clicks · 92 °C · peach, jasmine, clean finish\n    button Log a pour\n  cards Flavor tags\n    Stone fruit: peach, apricot\n    Floral: jasmine\n    Sweetness: light honey\n```',
      ],
      variants: {
        claude: {
          thinking: 'Optimizing for tactile craft and joy of opening it every morning.',
          reply: ['**“Pocket Cup Log”** — offline tasting cards styled like letterpress roaster tags.\n\n- Snap the bag, pick 3 flavor notes, mark grind clicks + water temp.\n- One-tap export as a crisp 4:5 card to share with friends.\n- Pure `IndexedDB`, zero login wall, ships Sunday afternoon.'],
        },
        gpt: {
          thinking: 'Focusing on a tiny scope with an addictive everyday loop.',
          reply: ['**“25-Minute Walk Loop”** — pin sunlit benches, quiet alleys, and good coffee near home.\n\n- Tap a duration (`15 / 25 / 45 min`) and get a calm loop back to your door.\n- Filters for *shade*, *quiet*, and *open bakery*.\n- Leaflet + OpenStreetMap + shareable JSON list.'],
        },
        deepseek: {
          thinking: 'Looking for an idea with immediate measurable usefulness.',
          reply: ['**“Honest Subscription Ledger”** — shows monthly plans as yearly euros and *real experiences*.\n\n- `€12/mo` turns into *“€144/yr · weekend train to the coast.”*\n- Exports renewal reminders straight to `.ics` — no push server needed.\n- Pays for itself the night you ship it.'],
        },
      },
      fuse: {
        thinking: 'Combining Claude’s tactile card aesthetic, GPT’s everyday loop, and DeepSeek’s zero-server simplicity into one crisp blueprint.',
        reply: [
          'The winning weekend build combines **local-first calm** with a tiny daily ritual: **“Pocket Shelf”** — a paper-textured journal for your favorite neighborhood walks *and* the coffee cups along them.',
          '- **Craft (from Claude):** letterpress-style tasting cards with 3 flavor notes, grind clicks, and 1-tap image export.\n- **Loop (from GPT):** optional map pin + *“best hour / sun or shade”* tag for each café or quiet bench.\n- **Pragmatism (from DeepSeek):** 100% local `IndexedDB`, zero backend, and `.json` backup export.',
          '```widget\n{"kind":"checklist","title":"Weekend build plan","items":[{"text":"Saturday AM: single-card composer & local storage","done":false},{"text":"Saturday PM: paper card styling & flavor pills","done":false},{"text":"Sunday AM: quiet-spot map pin & PNG export","done":false},{"text":"Sunday PM: ship to GitHub Pages","done":false}]}\n```',
        ],
      },
    },
    ru: {
      title: 'Идея пет-проекта',
      thinking: 'Ищу компактную и уютную идею, которую приятно довести до релиза за два выходных.',
      reply: [
        'Сделай **«Карманный журнал чашек»** — тихое офлайн-приложение для кофе, чая или вина. Один экран, без регистрации и серверов.',
        '```mermaid\nwireframe mobile\n  title Pocket Cup Log\n  nav Полка\n    links Зерно, Карточки\n  hero Эфиопия Гуджи · 9.4 ★\n    text Мытая · 24 клика · 92 °C · персик, жасмин, чистое послевкусие\n    button Новая чашка\n  cards Дескрипторы\n    Фрукты: персик, абрикос\n    Цветы: жасмин\n    Сладость: светлый мёд\n```',
      ],
      variants: {
        claude: {
          thinking: 'Делаю ставку на тактильность и удовольствие от ежедневного ритуала.',
          reply: ['**«Журнал чашек»** — офлайн-карточки, похожие на бумажные бирки обжарщиков.\n\n- Фото пачки, 3 тега вкуса, клики кофемолки и температура воды.\n- Экспорт в аккуратную картинку для друзей в один клик.\n- Чистый `IndexedDB`, без аккаунтов — готово к вечеру воскресенья.'],
        },
        gpt: {
          thinking: 'Выбираю идею с коротким понятным сценарием каждый день.',
          reply: ['**«Прогулка на 25 минут»** — личная карта тихих лавочек, тенистых дворов и кофеен рядом.\n\n- Выбираешь `15 / 25 / 45 мин` — получаешь спокойный круг от дома и обратно.\n- Фильтры: *солнце/тень*, *тихо*, *есть выпечка*.\n- Leaflet + OpenStreetMap + экспорт подборки в JSON.'],
        },
        deepseek: {
          thinking: 'Ищу вариант с мгновенной практической отдачей и нулевой поддержкой.',
          reply: ['**«Честный счётчик подписок»** — переводит мелкие списания в год и реальные впечатления.\n\n- `€12/мес` превращается в *«€144/год · уикенд у моря»*.\n- Напоминания за 3 дня выгружаются в `.ics` для календаря — пуш-сервер не нужен.\n- Окупается в первый же вечер после запуска.'],
        },
      },
      fuse: {
        thinking: 'Беру бумажную эстетику Claude, ежедневную прогулку GPT и полную автономность от DeepSeek.',
        reply: [
          'Лучшая комбинация на выходные — **«Карманная полка»**: тихий офлайн-дневник любимых чашек *и* спокойных мест, где вы их пили.',
          '- **Эстетика (от Claude):** карточки как бумажные бирки обжарщика — 3 вкусовых тега, помол, температура и экспорт в PNG.\n- **Сценарий (от GPT):** опциональная точка на карте с пометкой *«солнце / тень / тихо»*.\n- **Простота (от DeepSeek):** 100% локально в `IndexedDB`, без бэкенда и подписок, экспорт в `.json`.',
          '```widget\n{"kind":"checklist","title":"План на выходные","items":[{"text":"Сб утро: экран новой записи и сохранение локально","done":false},{"text":"Сб вечер: карточка в стиле бумажной бирки","done":false},{"text":"Вс утро: метка кофейни и экспорт в PNG","done":false},{"text":"Вс вечер: выложить на GitHub Pages","done":false}]}\n```',
        ],
      },
    },
  },

  // 2. Mac mini vs MacBook Air (great for Compare with…!)
  {
    match: /mac\s?mini|macbook|laptop|desktop|мак\s?мини|макбук|ноутбук|комп/i,
    en: {
      title: 'Mac mini vs MacBook',
      thinking: 'Weighing desk comfort, RAM per dollar, and actual weekly travel days.',
      reply: [
        'For a desk-first routine, **Mac mini M4** gives you more RAM, ports, and silence for nearly half the price.',
        '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Silence, Ports, Value/RAM, Mobility, Desk\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
      ],
      variants: {
        gpt: {
          thinking: 'Playing devil’s advocate for the MacBook Air — single-cable flexibility matters more than specs.',
          reply: ['**Counter-take for MacBook Air 15″:** specs look close on paper, until the first sunny morning you want to work on the balcony, from a café, or during a power outage.\n\n- Built-in **UPS battery** (15+ hours) saves work instantly.\n- **One Thunderbolt cable** turns it into a full desktop in 2 seconds — plus a handy second screen beside your monitor.\n- Zero syncing headaches between “home Mac” and “travel device.”\n\n*Rule of thumb:* if you leave your desk even **twice a month** for real work, the Air removes constant tiny friction.'],
        },
        deepseek: {
          thinking: 'Comparing 4-year total cost including monitor, keyboard, trackpad, and webcam.',
          reply: ['**Total cost check:** people forget Mac mini only looks €800 cheaper if you *already own* good peripherals.\n\n- Quality 4K/5K display, mechanical keyboard, mouse, webcam & mic easily add **€650–1,000**.\n- Since you **already have** the oak desk monitor + keyboard + speakers, Mac mini M4 24 GB really *does* save ~€750.\n- Put half of that into a larger SSD or a quiet Thunderbolt dock.'],
        },
      },
      fuse: {
        thinking: 'Synthesizing desk economics with mobility reality into one clear decision rule.',
        reply: [
          'Because you **already own a monitor, keyboard, and speakers**, the choice comes down to one honest number: **how many times a month you do real work away from your desk.**',
          '- **≤ 1× a month → Mac mini M4 (24 GB):** saves ~€750, cooler under sustained loads, full ports, zero battery aging. Pair with an iPad for rare trips.\n- **≥ 2× a month → MacBook Air 15″ (24 GB):** one USB-C cable docks it at home, adds a built-in second display, gives 15 h battery buffer, and eliminates keeping two devices in sync.',
        ],
      },
    },
    ru: {
      title: 'Mac mini или MacBook',
      thinking: 'Сравниваю реальную цену владения, тишину и частоту поездок.',
      reply: [
        'Если работа почти всегда за столом, **Mac mini M4** даёт больше памяти и портов почти вдвое дешевле.',
        '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Тишина, Порты, Цена/RAM, Мобильность, Стол\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
      ],
      variants: {
        gpt: {
          thinking: 'Проверяю сильный аргумент в пользу MacBook Air — свобода уйти со стола в любой момент.',
          reply: ['**Контраргумент за MacBook Air 15″:** на бумаге mini выгоднее ровно до первого солнечного утра, когда захочется поработать в кофейне, на балконе или при отключении света.\n\n- Встроенный **«бесперебойник» на 15 часов** — работа не пропадёт.\n- **Один кабель USB-C** превращает его в стационарник за 2 секунды, а экран ноутбука становится вторым дисплеем.\n- Всё всегда в одном месте — не нужно синхронизировать два устройства.\n\n*Простое правило:* если работаешь вне стола хотя бы **2 раза в месяц**, Air экономит кучу мелкого трения.'],
        },
        deepseek: {
          thinking: 'Считаю полную стоимость комплекта с учётом периферии.',
          reply: ['**Проверка по деньгам:** Mac mini кажется дешевле на €800 только если периферия *уже есть*.\n\n- Хороший монитор, клавиатура, мышь, камера и микрофон легко добавляют **€650–1 000**.\n- Но у тебя **уже стоит** готовый дубовый стол с монитором и колонками — значит mini M4 на 24 ГБ реально экономит ~€750.\n- Часть разницы разумно пустить в SSD или тихий хаб.'],
        },
      },
      fuse: {
        thinking: 'Соединяю экономику готового стола и правило частоты поездок.',
        reply: [
          'Поскольку **монитор, клавиатура и колонки у тебя уже есть**, выбор упирается в один честный вопрос — **как часто ты работаешь не дома:**',
          '- **≤ 1 раза в месяц → Mac mini M4 (24 ГБ):** экономит ~€750, полно портов, батарея не деградирует. Для редких поездок хватит iPad.\n- **≥ 2 раз в месяц → MacBook Air 15″ (24 ГБ):** один кабель дома + второй экран, 15 часов автономии и единое рабочее окружение без синхронизации.',
        ],
      },
    },
  },

  // 3. Football tactics pitch + player radar
  {
    match: /4-3-3|press|tactic|pitch|football|soccer|basketball|hockey|футбол|прессинг|тактик|баскет|хоккей|педри|игрок/i,
    en: {
      title: 'Interactive match tactics',
      thinking: 'Setting up a draggable 4-3-3 pressing trap with animated passing steps.',
      reply: [
        'Drag any player on the pitch to test angles, or press **Play** to watch the touchline trap close:',
        '```widget\n{"kind":"pitch","title":"4-3-3 High Press Trap","meta":"Draggable · 2 steps","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Trap","say":"Force the square ball to their right-back, then snap shut.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"RCB switches wide; LW jumps the touchline lane.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"ST bends the run to kill the pass back to RCB.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
        '```widget\n{"kind":"players","title":"Engine-room comparison","meta":"0–100 rating web","players":[{"name":"Pedri","meta":"Barcelona · CM","rating":89,"stats":{"Pace":79,"Shooting":73,"Passing":89,"Dribbling":91,"Defending":72,"Physical":74}},{"name":"Vitinha","meta":"PSG · CM","rating":88,"stats":{"Pace":80,"Shooting":79,"Passing":87,"Dribbling":89,"Defending":77,"Physical":73}}]}\n```',
      ],
    },
    ru: {
      title: 'Интерактивная тактика',
      thinking: 'Рисую живое поле 4-3-3 с перетаскиваемыми игроками и шагами прессинга.',
      reply: [
        'Игроков можно перетаскивать прямо по полю, а кнопка **Play** пошагово покажет, как закрывается фланг:',
        '```widget\n{"kind":"pitch","title":"Прессинг 4-3-3 на бровке","meta":"Можно двигать игроков","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Ловушка","say":"Отдаём перевод на правого защитника и захлопываем фланг.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"ЦЗ играет во фланг; вингер перекрывает линию.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"Форвард дугой отрезает возврат мяча в центр.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
        '```widget\n{"kind":"players","title":"Сравнение полузащитников","meta":"Радар навыков","players":[{"name":"Педри","meta":"Барселона · ЦП","rating":89,"stats":{"Скорость":79,"Удар":73,"Пас":89,"Дриблинг":91,"Отбор":72,"Физика":74}},{"name":"Витинья","meta":"ПСЖ · ЦП","rating":88,"stats":{"Скорость":80,"Удар":79,"Пас":87,"Дриблинг":89,"Отбор":77,"Физика":73}}]}\n```',
      ],
    },
  },

  // 4. Interactive step-by-step code tracer
  {
    match: /code|python|loop|pointer|trace|binary|algorithm|rust|код|цикл|шаг|память|питон|алгоритм|трассир/i,
    en: {
      title: 'Interactive code trace',
      thinking: 'Building a small Python tracer with live memory boxes and an inline quiz.',
      reply: [
        'Click through each line (or press **Play**) to watch variables update right beside the code:',
        '```widget\n{"kind":"code","lang":"python","title":"Find the highest peak","idea":"Hold the best number seen so far and swap only when a bigger one arrives.","code":["peaks = [12, 29, 18, 34]","best = peaks[0]","for h in peaks[1:]:","    if h > best:","        best = h","print(best)"],"steps":[{"line":1,"read":"store 4 heights","say":"Keep the list in memory.","set":{"peaks":[12,29,18,34]}},{"line":2,"read":"best starts at 12","say":"Seed best with the first item.","set":{"best":12},"at":{"peaks":0}},{"line":3,"read":"check h = 29","say":"Compare the next peak.","set":{"h":29},"at":{"peaks":1}},{"line":4,"read":"is 29 > 12?","calc":["29 > 12","True"],"say":"Yes — update best!"},{"line":5,"read":"best becomes 29","say":"12 drops out, 29 stays.","set":{"best":29}},{"line":3,"read":"check h = 18","say":"Move to index 2.","set":{"h":18},"at":{"peaks":2}},{"line":4,"read":"is 18 > 29?","calc":["18 > 29","False"],"say":"No — skip the assignment.","ask":{"q":"What happens to best on h = 18?","options":[{"t":"Changes to 18","ok":false,"why":"18 is smaller than 29, so the if-branch does not run."},{"t":"Stays 29","ok":true,"why":"Exactly — we only overwrite when h is strictly larger."}]}},{"line":3,"read":"check h = 34","say":"Final element.","set":{"h":34},"at":{"peaks":3}},{"line":5,"read":"best becomes 34","calc":["34 > 29","True"],"say":"New highest peak found!","set":{"best":34}},{"line":6,"read":"print best","say":"Output 34.","out":"34"}]}\n```',
      ],
    },
    ru: {
      title: 'Трассировка кода',
      thinking: 'Собираю короткий разбор поиска максимума с ячейками памяти и мини-вопросом.',
      reply: [
        'Кликай по шагам или жми **Play** — видно каждую переменную, проверку условия и мини-вопрос внутри:',
        '```widget\n{"kind":"code","lang":"python","title":"Поиск максимума","idea":"Держим лучший результат и обновляем его только когда находим больше.","code":["peaks = [12, 29, 18, 34]","best = peaks[0]","for h in peaks[1:]:","    if h > best:","        best = h","print(best)"],"steps":[{"line":1,"read":"сохраняем 4 высоты","say":"Список лежит в памяти.","set":{"peaks":[12,29,18,34]}},{"line":2,"read":"best начинается с 12","say":"Берём первый элемент за стартовый рекорд.","set":{"best":12},"at":{"peaks":0}},{"line":3,"read":"берём h = 29","say":"Смотрим следующий элемент.","set":{"h":29},"at":{"peaks":1}},{"line":4,"read":"29 > 12?","calc":["29 > 12","True"],"say":"Да — рекорд побит!"},{"line":5,"read":"best становится 29","say":"12 уходит, сохраняем 29.","set":{"best":29}},{"line":3,"read":"берём h = 18","say":"Двигаемся к индексу 2.","set":{"h":18},"at":{"peaks":2}},{"line":4,"read":"18 > 29?","calc":["18 > 29","False"],"say":"Нет — пропускаем присваивание.","ask":{"q":"Что станет с best при h = 18?","options":[{"t":"Заменится на 18","ok":false,"why":"18 меньше 29, условие if ложно."},{"t":"Останется 29","ok":true,"why":"Точно! Перезаписываем только строго большим числом."}]}},{"line":3,"read":"берём h = 34","say":"Последний элемент.","set":{"h":34},"at":{"peaks":3}},{"line":5,"read":"best становится 34","calc":["34 > 29","True"],"say":"Новый максимум найден!","set":{"best":34}},{"line":6,"read":"печатаем best","say":"Выводим 34.","out":"34"}]}\n```',
      ],
    },
  },

  // 5. Animated email / message rewrite widget
  {
    match: /email|mail|rewrite|decline|polite|letter|reply|tone|письм|отказ|перепиш|вежлив|сообщен|тон|текст/i,
    en: {
      title: 'Message rewrite card',
      thinking: 'Drafting a crisp default version plus three distinct tones for the live rewrite widget.',
      reply: [
        'Switch the tone buttons underneath — the card rewrites word by word and copies in one click:',
        '```widget\n{"kind":"text","title":"Reschedule coffee politely","meta":"3 live tones","text":"Hi Alex,\\n\\nSomething urgent landed on my desk this morning — could we move our coffee from today to Thursday at 10:00? First round of V60 is on me.","variants":[{"label":"More natural","text":"Hi Alex,\\n\\nMy morning just blew up a bit — any chance we could shift coffee to Thursday at 10:00? First V60 is on me!"},{"label":"Shorter","text":"Hi Alex — crazy morning here. Can we move coffee to Thursday at 10:00? My treat."},{"label":"Warmer","text":"Hi Alex,\\n\\nI was really looking forward to catching up today, but an urgent task just popped up. Would Thursday at 10:00 still work for you? I’d love to treat you to the first pour-over to make up for it!"}]}\n```',
      ],
    },
    ru: {
      title: 'Переписать сообщение',
      thinking: 'Пишу живой вариант и три оттенка тона для анимированной карточки.',
      reply: [
        'Попробуй переключить кнопки тона под текстом — карточка красиво перепишет фразы и скопирует готовый вариант:',
        '```widget\n{"kind":"text","title":"Перенести встречу за кофе","meta":"3 оттенка тона","text":"Привет, Саш!\\n\\nУтром прилетела срочная задача — давай перенесём наш кофе с сегодняшнего дня на четверг в 10:00? Первый фильтр с меня.","variants":[{"label":"Естественнее","text":"Привет, Саш!\\n\\nУ меня утро немного поехало из-за срочной штуки — реально сдвинуть кофе на четверг в 10:00? Первый V60 с меня!"},{"label":"Короче","text":"Привет, Саш! Срочный завал утром — перенесём кофе на четверг в 10:00? Угощаю."},{"label":"Теплее","text":"Привет, Саш!\\n\\nОчень хотел сегодня спокойно увидеться, но неожиданно прилетела срочная задача. Получится перенести кофе на четверг в 10:00? С удовольствием угощу тебя первой воронкой в качестве компенсации!"}]}\n```',
      ],
    },
  },

  // 6. Weather + World clocks
  {
    match: /weather|forecast|tokyo|kyoto|london|time.?zone|clock|погод|прогноз|токио|киото|лондон|часов|пояс/i,
    en: {
      title: 'Kyoto weather & clocks',
      thinking: 'Putting together a scrubbable hourly forecast alongside a time-zone slider.',
      reply: [
        'Scrub across the temperature bars for any hour, and drag the clock slider below to pick a humane call time:',
        '```widget\n{"kind":"weather","place":"Kyoto","now":{"day":0,"hour":13},"days":[{"name":"Today","hours":[11,10,10,9,9,10,11,13,15,17,19,20,21,22,22,21,20,18,16,15,14,13,12,11],"cond":"Crisp sun","wind":"9 km/h"},{"name":"Tomorrow","hours":[10,10,9,9,9,9,11,12,14,16,17,18,18,19,18,17,16,15,14,13,12,12,11,11],"cond":"Soft rain","wind":"12 km/h"}],"pills":[{"label":"Sunrise 06:18","tone":"day"},{"label":"Sunset 17:42","tone":"sunset"},{"label":"Light shower Fri","tone":"rain"}],"source":"Open-Meteo.com"}\n```',
        '```widget\n{"kind":"clocks","title":"Team overlap (±12 h slider)","cities":[{"name":"Lisbon","tz":"Europe/Lisbon"},{"name":"Berlin","tz":"Europe/Berlin"},{"name":"New York","tz":"America/New_York"},{"name":"Kyoto","tz":"Asia/Tokyo"}]}\n```',
      ],
    },
    ru: {
      title: 'Погода в Киото и пояса',
      thinking: 'Собираю почасовой прогноз и слайдер мирового времени.',
      reply: [
        'Проведи по столбикам прогноза и подвигай бегунок часов — сразу видно, где у команды нормальное утро:',
        '```widget\n{"kind":"weather","place":"Киото","now":{"day":0,"hour":13},"days":[{"name":"Сегодня","hours":[11,10,10,9,9,10,11,13,15,17,19,20,21,22,22,21,20,18,16,15,14,13,12,11],"cond":"Ясно","wind":"9 км/ч"},{"name":"Завтра","hours":[10,10,9,9,9,9,11,12,14,16,17,18,18,19,18,17,16,15,14,13,12,12,11,11],"cond":"Тихий дождь","wind":"12 км/ч"}],"pills":[{"label":"Рассвет 06:18","tone":"day"},{"label":"Закат 17:42","tone":"sunset"},{"label":"Дождик завтра","tone":"rain"}],"source":"Open-Meteo.com"}\n```',
        '```widget\n{"kind":"clocks","title":"Сравнить время (±12 ч)","cities":[{"name":"Лиссабон","tz":"Europe/Lisbon"},{"name":"Берлин","tz":"Europe/Berlin"},{"name":"Нью-Йорк","tz":"America/New_York"},{"name":"Киото","tz":"Asia/Tokyo"}]}\n```',
      ],
    },
  },

  // 7. Split dinner bill + fun poll
  {
    match: /split|bill|tip|dinner|friday|movie|pizza|poll|vote|раздел.*сч|сч[её]т.*ужин|чаев|ужин|пицц|опрос|голос|кино/i,
    en: {
      title: 'Split dinner & vote',
      thinking: 'Adding a live bill splitter and a quick vote for dessert or movie night.',
      reply: [
        'No mental math at the table — adjust people or tip %, then cast a vote for what comes next:',
        '```widget\n{"kind":"split","title":"Friday pizza & wine","total":148,"currency":"EUR","people":5,"tip":12,"tips":[0,10,12,15,20]}\n```',
        '```widget\n{"kind":"poll","question":"What are we watching after dinner?","options":[{"text":"Past Lives","note":"calm, gorgeous shots","votes":3},{"text":"Knives Out","note":"cozy whodunit energy","votes":4},{"text":"Studio Ghibli classic","note":"Porco Rosso or Kiki","votes":2}]}\n```',
      ],
    },
    ru: {
      title: 'Разделить счёт и выбор кино',
      thinking: 'Добавляю калькулятор счёта с чаевыми и быстрый опрос на вечер.',
      reply: [
        'Без устного счёта в конце ужина — покрути людей и чаевые, а заодно проголосуйте за фильм:',
        '```widget\n{"kind":"split","title":"Пятничная пицца и вино","total":148,"currency":"EUR","people":5,"tip":12,"tips":[0,10,12,15,20]}\n```',
        '```widget\n{"kind":"poll","question":"Что смотрим после ужина?","options":[{"text":"Достать ножи","note":"уютный детектив","votes":4},{"text":"Прошлые жизни","note":"тихое красивое кино","votes":3},{"text":"Классика Ghibli","note":"Порко Россо или Кики","votes":2}]}\n```',
      ],
    },
  },

  // 8. Timer + Coffee / Pasta recipe
  {
    match: /timer|coffee|espresso|v60|pasta|egg|brew|cook|ramen|recipe|таймер|кофе|эспрессо|воронк|паст|яйц|рецепт|завар|рамен/i,
    en: {
      title: 'Timer & recipe',
      thinking: 'Dropping a live countdown timer paired with a scalable recipe card.',
      reply: [
        'Hit **Start** — the timer keeps ticking even if you switch chats or fold the window:',
        '```widget\n{"kind":"timer","label":"Cacio e pepe (al dente)","seconds":480}\n```',
        '```widget\n{"kind":"recipe","title":"Creamy Cacio e Pepe","meta":"15 min · zero cream","servings":2,"ingredients":[{"name":"Tonnarelli or spaghetti","amount":220,"unit":"g"},{"name":"Finely grated Pecorino Romano","amount":85,"unit":"g"},{"name":"Toasted black peppercorns","amount":2,"unit":"tsp"},{"name":"Starchy pasta water","amount":140,"unit":"ml"}]}\n```',
      ],
    },
    ru: {
      title: 'Таймер и рецепт',
      thinking: 'Ставлю живой таймер и масштабируемый рецепт.',
      reply: [
        'Нажми **Старт** — таймер тикает в фоне, даже если переключиться в другой чат:',
        '```widget\n{"kind":"timer","label":"Качо-э-пепе (аль денте)","seconds":480}\n```',
        '```widget\n{"kind":"recipe","title":"Качо-э-пепе без сливок","meta":"15 мин · 3 ингредиента","servings":2,"ingredients":[{"name":"Спагетти или тоннарелли","amount":220,"unit":"г"},{"name":"Пекорино Романо мелко","amount":85,"unit":"г"},{"name":"Свежемолотый чёрный перец","amount":2,"unit":"ч. л."},{"name":"Крахмалистая вода от пасты","amount":140,"unit":"мл"}]}\n```',
      ],
    },
  },

  // 9. Candlestick + Market sparkline
  {
    match: /bitcoin|btc|candle|stock|market|crypto|price|биткоин|свеч|рынок|крипт|акци|курс|график/i,
    en: {
      title: 'Bitcoin · candles & trend',
      thinking: 'Drawing a candlestick series with a 7-day moving average plus an interactive sparkline.',
      reply: [
        'Hover any candle for exact OHLC & volume, or switch timeframes on the market card:',
        '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91200,91680,91420,92250,92940,92600,93480,94280],"1W":[86400,87900,89100,88600,90900,92400,94280],"1M":[78200,80400,79900,83500,85800,88900,91200,94280]},"source":"Demo series"}\n```',
        '```mermaid\ncandlestick\n  title BTC/USD · Daily candles\n  ma 5\n  2026-11-24, 86400, 88200, 85900, 87900, 1420\n  2026-11-25, 87900, 89500, 87200, 89100, 1680\n  2026-11-26, 89100, 89800, 87800, 88600, 1190\n  2026-11-27, 88600, 91300, 88400, 90900, 1890\n  2026-11-28, 90900, 91900, 89900, 90400, 1340\n  2026-11-29, 90400, 92600, 90100, 92400, 1760\n  2026-11-30, 92400, 93100, 91200, 91800, 1280\n  2026-12-01, 91800, 93900, 91600, 93500, 1940\n  2026-12-02, 93500, 94700, 92900, 94280, 2110\n```',
      ],
    },
    ru: {
      title: 'Биткоин · свечи и тренд',
      thinking: 'Строю свечной график со скользящей средней и интерактивную карточку курса.',
      reply: [
        'Наведи на любую свечу, чтобы увидеть OHLC и объём, а на карточке переключай `1D / 1W / 1M`:',
        '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91200,91680,91420,92250,92940,92600,93480,94280],"1W":[86400,87900,89100,88600,90900,92400,94280],"1M":[78200,80400,79900,83500,85800,88900,91200,94280]},"source":"Демо-данные"}\n```',
        '```mermaid\ncandlestick\n  title BTC/USD · Дневные свечи\n  ma 5\n  2026-11-24, 86400, 88200, 85900, 87900, 1420\n  2026-11-25, 87900, 89500, 87200, 89100, 1680\n  2026-11-26, 89100, 89800, 87800, 88600, 1190\n  2026-11-27, 88600, 91300, 88400, 90900, 1890\n  2026-11-28, 90900, 91900, 89900, 90400, 1340\n  2026-11-29, 90400, 92600, 90100, 92400, 1760\n  2026-11-30, 92400, 93100, 91200, 91800, 1280\n  2026-12-01, 91800, 93900, 91600, 93500, 1940\n  2026-12-02, 93500, 94700, 92900, 94280, 2110\n```',
      ],
    },
  },

  // 10. Mortgage / Loan calculator
  {
    match: /mortgage|loan|credit|interest|ипотек|кредит|ставк|плат[её]ж/i,
    en: {
      title: 'Loan calculator',
      thinking: 'Wiring a live loan slider so you can test rate and term changes instantaneously.',
      reply: [
        'Drag **rate**, **years**, or **amount** — trimming even 5 years off the term slashes total interest dramatically:',
        '```widget\n{"kind":"loan","title":"Apartment mortgage","currency":"EUR","amount":240000,"years":20,"rate":3.8,"min":80000,"max":600000,"step":5000,"maxYears":30,"maxRate":10}\n```',
      ],
    },
    ru: {
      title: 'Калькулятор ипотеки',
      thinking: 'Делаю живой калькулятор с ползунками суммы, срока и ставки.',
      reply: [
        'Подвигай **срок** и **ставку** — сокращение срока всего на 5 лет ощутимо режет итоговую переплату:',
        '```widget\n{"kind":"loan","title":"Ипотека · расчёт","currency":"EUR","amount":240000,"years":20,"rate":3.8,"min":80000,"max":600000,"step":5000,"maxYears":30,"maxRate":12}\n```',
      ],
    },
  },

  // 11. Sankey money flow + Spending
  {
    match: /sankey|money.?flow|budget|spend|salary|waterfall|расход|бюджет|зарплат|деньг|поток|санки/i,
    en: {
      title: 'Where a month goes',
      thinking: 'Mapping income into calm buckets with a Sankey flow.',
      reply: [
        'Seeing money as rivers makes leaks jump off the page way faster than a spreadsheet:',
        '```mermaid\nsankey-beta\nSalary,Essentials,2100\nSalary,Savings,1250\nSalary,Joy & travel,850\nSide app,Savings,480\nSide app,Joy & travel,220\nEssentials,Rent,1280\nEssentials,Groceries,540\nEssentials,Bills,280\nSavings,Index ETF,1200\nSavings,Cash buffer,530\nJoy & travel,Trips,620\nJoy & travel,Coffee & dining,450\n```',
      ],
    },
    ru: {
      title: 'Куда уходит месяц',
      thinking: 'Рисую поток доходов и расходов диаграммой Sankey.',
      reply: [
        'Когда деньги видны как потоки, лишние траты заметны с первого взгляда — быстрее любой таблицы:',
        '```mermaid\nsankey-beta\nЗарплата,База,2100\nЗарплата,Сбережения,1250\nЗарплата,Радости,850\nПет-проект,Сбережения,480\nПет-проект,Радости,220\nБаза,Аренда,1280\nБаза,Еда,540\nБаза,Счета,280\nСбережения,Индекс ETF,1200\nСбережения,Подушка,530\nРадости,Поездки,620\nРадости,Кофе и ужины,450\n```',
      ],
    },
  },

  // 12. Flight tracker
  {
    match: /flight|plane|airport|gate|board|рейс|самол[её]т|вылет|аэропорт|пол[её]т/i,
    en: {
      title: 'Flight TP 571 status',
      thinking: 'Building a live boarding-pass style flight card.',
      reply: [
        'Right on schedule — descending over northern Spain shortly, gentle 22 °C waiting in Lisbon:',
        '```widget\n{"kind":"flight","airline":"TAP Air Portugal","number":"TP 571","from":{"code":"FRA","city":"Frankfurt","time":"09:15"},"to":{"code":"LIS","city":"Lisbon","time":"11:25"},"status":"In the air · on time","state":"air","progress":0.64,"gate":"A24","terminal":"T1","baggage":"Belt 7","note":"Smooth cruising altitude, 1 h 08 m left"}\n```',
      ],
    },
    ru: {
      title: 'Статус рейса TP 571',
      thinking: 'Оформляю карточку полёта с прогрессом и выходом.',
      reply: [
        'Рейс идёт точно по расписанию — в Лиссабоне ждут мягкие +22 °C и солнце:',
        '```widget\n{"kind":"flight","airline":"TAP Air Portugal","number":"TP 571","from":{"code":"FRA","city":"Франкфурт","time":"09:15"},"to":{"code":"LIS","city":"Лиссабон","time":"11:25"},"status":"В воздухе · вовремя","state":"air","progress":0.64,"gate":"A24","terminal":"T1","baggage":"Лента 7","note":"До посадки 1 ч 08 мин, без турбулентности"}\n```',
      ],
    },
  },

  // 13. Workout + rest timer
  {
    match: /workout|gym|exercise|train|push|squat|тренировк|зал|подход|отжиман|присед|спорт/i,
    en: {
      title: '35-min kettlebell session',
      thinking: 'Building a tickable workout card with built-in rest timer.',
      reply: [
        'Tick off each set as you go — tapping a ring automatically starts your **75-second rest timer**:',
        '```widget\n{"kind":"workout","title":"Calm strength · 35 min","rest":75,"exercises":[{"name":"Goblet squat","sets":3,"reps":"10","weight":"16 kg"},{"name":"Ring / incline row","sets":3,"reps":"12","weight":"BW"},{"name":"Overhead press","sets":3,"reps":"8 / side","weight":"12 kg"},{"name":"Dead hang","sets":2,"reps":"45 s","weight":"BW"}]}\n```',
      ],
    },
    ru: {
      title: 'Тренировка на 35 минут',
      thinking: 'Делаю интерактивную карточку с кружками подходов и таймером отдыха.',
      reply: [
        'Отмечай кружки после каждого подхода — **таймер отдыха на 75 секунд** запустится сам:',
        '```widget\n{"kind":"workout","title":"Спокойная силовая · 35 мин","rest":75,"exercises":[{"name":"Присед с гирей у груди","sets":3,"reps":"10","weight":"16 кг"},{"name":"Тяга в наклоне / кольцах","sets":3,"reps":"12","weight":"свой вес"},{"name":"Жим гири вверх","sets":3,"reps":"8 / рука","weight":"12 кг"},{"name":"Вис на турнике","sets":2,"reps":"45 с","weight":"свой вес"}]}\n```',
      ],
    },
  },

  // 14. Project folder drawing + build widget
  {
    match: /folder|files|repo|tree|directory|папк|файл|структур|репозитор|диск/i,
    en: {
      title: 'Project folder',
      thinking: 'Showing the project tree as a clean files diagram instead of ASCII art.',
      reply: [
        'Every file is clickable to copy its path — no ugly ASCII trees:',
        '```mermaid\nfiles\n  title kite-app\n  path ~/Code/kite-app\n  src/ | 9 items | today 11:20\n    forecast.ts | 14.2 KB | today 11:20\n    rain-curve.tsx | 9.8 KB | today 10:42\n    palette.css | 4.1 KB | yesterday\n  assets/ | 18 items | 2 days ago\n    icon-1024.png | 412 KB | 2 days ago\n  package.json | 1.3 KB | 5 days ago\n  README.md | 2.8 KB | yesterday\n```',
      ],
    },
    ru: {
      title: 'Папка проекта',
      thinking: 'Показываю дерево проекта карточкой файлов вместо ASCII-схемы.',
      reply: [
        'На любую строку можно нажать, чтобы скопировать путь — аккуратно и без ASCII-деревьев:',
        '```mermaid\nfiles\n  title kite-app\n  path ~/Code/kite-app\n  src/ | 9 файлов | сегодня 11:20\n    forecast.ts | 14.2 KB | сегодня 11:20\n    rain-curve.tsx | 9.8 KB | сегодня 10:42\n    palette.css | 4.1 KB | вчера\n  assets/ | 18 файлов | 2 дня назад\n    icon-1024.png | 412 KB | 2 дня назад\n  package.json | 1.3 KB | 5 дней назад\n  README.md | 2.8 KB | вчера\n```',
      ],
    },
  },

  // 15. Wireframe website/app mockup
  {
    match: /wireframe|mockup|landing|screen|layout|ui|макет|лендинг|вайрфрейм|экран|интерфейс/i,
    en: {
      title: 'Bakery landing wireframe',
      thinking: 'Sketching a warm neighborhood sourdough bakery landing page.',
      reply: [
        'Here’s a clean, unhurried landing layout — sketched live in seconds:',
        '```mermaid\nwireframe\n  title Crumb & Salt Bakery\n  nav Crumb & Salt\n    links Loaves, Hours, Pre-order\n    button Today’s bake\n  hero Warm sourdough at 07:30\n    text Long-fermented country loaves, cardamom buns and washed filter coffee in Alfama.\n    button Reserve a loaf\n    image\n  features Fresh from stone deck\n    Country rye: 36-hour cold proof · €5.50\n    Cardamom knot: brown butter & sea salt · €3.80\n    Morning pour: rotating single-origin V60 · €3.50\n  footer Crumb & Salt\n    links Rua da Graça 14, Tue–Sun 07:30–16:00\n```',
      ],
    },
    ru: {
      title: 'Макет пекарни',
      thinking: 'Набрасываю тёплый макет сайта районной пекарни на закваске.',
      reply: [
        'Вот спокойный, чистый макет страницы — готов за пару секунд:',
        '```mermaid\nwireframe\n  title Пекарня «Корка и Соль»\n  nav Корка и Соль\n    links Хлеб, Часы, Предзаказ\n    button Выпечка дня\n  hero Тёплый хлеб к 07:30\n    text Ремесленные буханки долгой ферментации, булочки с кардамоном и светлый фильтр-кофе.\n    button Отложить буханку\n    image\n  features Сегодня из печи\n    Тартин: 36 часов холодной расстойки · 5.50 €\n    Узелок с кардамоном: топлёное масло · 3.80 €\n    Утренний фильтр: мытая Эфиопия V60 · 3.50 €\n  footer Корка и Соль\n    links Вт–Вс 07:30–16:00, Контакты\n```',
      ],
    },
  },

  // 16. Bookkeeping invoice check
  {
    match: /invoice|vat|tax|bookkeep|reconcil|инвойс|налог|ндс|сверк|бухгалт|акт/i,
    en: {
      title: 'Invoice verification',
      thinking: 'Checking each line sum and VAT — notice how OpenGhost auto-verifies the math.',
      reply: [
        'OpenGhost includes **10 bookkeeping diagram kinds** that check every sum automatically:',
        '```mermaid\ninvoice\n  title Design retainer · Nov\n  currency EUR\n  locale en-US\n  number INV-2026-112 | 2026-11-30\n  from Atelier Kite | EU 408192\n  to Moss Audio | NL 84910221\n  period 11/2026\n  due 2026-12-15\n  status not verified\n  UI polish & widgets | 14 | 90 | 1260\n  Safari audit & fixes | 8 | 90 | 720\n  tax VAT 21% | 415.80\n  total 2395.80\n  payable 2395.80\n```',
      ],
    },
    ru: {
      title: 'Проверка счёта',
      thinking: 'Пересчитываю каждую строку и НДС — OpenGhost сверяет математику сам.',
      reply: [
        'В OpenGhost есть **10 бухгалтерских схем** с автоматической проверкой всех сумм и налогов:',
        '```mermaid\ninvoice\n  title Счёт за ноябрь\n  currency EUR\n  locale en-US\n  number INV-2026-112 | 2026-11-30\n  from Atelier Kite | EU 408192\n  to Moss Audio | NL 84910221\n  period 11/2026\n  due 2026-12-15\n  status not verified\n  Полировка UI и виджеты | 14 | 90 | 1260\n  Аудит Safari и правки | 8 | 90 | 720\n  tax VAT 21% | 415.80\n  total 2395.80\n  payable 2395.80\n```',
      ],
    },
  },
];

const FALLBACK = {
  en: {
    title: 'Interactive demo reply',
    thinking: 'This browser preview answers locally without an API key — offering something fun to click right away.',
    reply: [
      'This live demo runs **100% in your browser** with pre-written replies (no API key or server). Try exploring the pinned chats, Notes, Routines, or switching to **Chat** mode to compare 3 models side by side!',
      '```widget\n{"kind":"poll","question":"Pick a live reply to try right now","options":[{"text":"Football 4-3-3 tactics","note":"draggable pitch + player radar"},{"text":"Step-by-step Python code","note":"live memory boxes + quiz"},{"text":"Rewrite an email tone","note":"animated 3-tone text card"},{"text":"Split Friday dinner bill","note":"tip calculator + movie vote"}],"actions":[{"label":"4-3-3 pitch","say":"Show a 4-3-3 football pressing trap"},{"label":"Code tracer","say":"Walk through a Python loop step by step"},{"label":"Split a bill","say":"Split a dinner bill for 5 people"}]}\n```',
    ],
    variants: {
      gpt: {
        thinking: 'Offering quick multi-model ideas to test Compare & Fuse.',
        reply: ['Since this browser preview works offline, try asking for a **weekend app idea**, **Mac mini vs MacBook**, or **rewriting an email** — all three models give genuinely different angles, and **Fuse the best** weaves them into one answer.'],
      },
      deepseek: {
        thinking: 'Highlighting a lesser-known demo corner worth clicking.',
        reply: ['Don’t miss the **Notes** pill at the top-left of any pre-seeded chat — each one holds tables and live checklists the agent keeps updated. Or open **Calendar** and **Routines** right at the top of the left sidebar!'],
      },
    },
  },
  ru: {
    title: 'Ответ в демо',
    thinking: 'Демо на сайте работает полностью локально без API-ключей — подскажу пару самых живых сценариев.',
    reply: [
      'Это живое демо работает **прямо в браузере** на заготовленных ответах — без ключей и серверов. Загляните в закреплённые чаты с фото, **Заметки** слева вверху, **Рутины** или переключитесь в режим **Chat**, чтобы сравнить 3 модели рядом!',
      '```widget\n{"kind":"poll","question":"Что проверить прямо сейчас?","options":[{"text":"Тактика футбола 4-3-3","note":"поле с живыми игроками + радар"},{"text":"Код Python по шагам","note":"память + мини-вопрос внутри"},{"text":"Переписать письмо","note":"плавная смена 3 оттенков тона"},{"text":"Разделить счёт за ужин","note":"чаевые + голосование за кино"}],"actions":[{"label":"Поле 4-3-3","say":"Покажи прессинг 4-3-3 в футболе"},{"label":"Код по шагам","say":"Разбери цикл Python по шагам"},{"label":"Счёт за ужин","say":"Раздели счёт за ужин на 5 человек"}]}\n```',
    ],
    variants: {
      gpt: {
        thinking: 'Подсказываю лучшие запросы для сравнения и объединения моделей.',
        reply: ['В демо попробуй спросить **«идея пет-проекта на выходные»**, **«Mac mini или MacBook»** или **«перепиши письмо»** — все 3 модели ответят по-разному, а кнопка **«Собрать лучшее»** сведёт их в один цельный ответ.'],
      },
      deepseek: {
        thinking: 'Напоминаю про заметки, рутины и календарь в боковой панели.',
        reply: ['Обязательно открой **Заметки** слева вверху в любом из готовых чатов — там таблицы, теги и живые чек-листы, которые агент ведёт сам. А вверху левой панели работают **Календарь** и **Рутины**!'],
      },
    },
  },
};

window.DemoScenarios = { seed, SCENARIOS, FALLBACK };
})();
