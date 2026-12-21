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

const SLOTS_QUAD = [
  { id: 's1', model: 'anthropic:claude-opus-5-5', effort: 'high', speed: 'standard' },
  { id: 's2', model: 'openai:gpt-5.2', effort: 'medium', speed: 'standard' },
  { id: 's3', model: 'deepseek:deepseek-reasoner', effort: 'high', speed: 'standard' },
  { id: 's4', model: 'openrouter:google/gemini-3-pro-preview', effort: 'medium', speed: 'standard' },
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
  const uk = lang === 'uk';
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
      { path: folderStudio, name: uk ? 'Студія' : ru ? 'Студия' : 'Studio', collapsed: false, added: now - 12 * DAY },
      { path: folderCode, name: uk ? 'Код' : ru ? 'Код' : 'Code', collapsed: false, added: now - 9 * DAY },
    ],
    chats: [
      // ---- Ghost mode: Pinned (2; Lisbon arrives via the live opening composer animation!) ----
      {
        id: 'demo-ramen',
        title: uk ? 'Домашній рамен сьою' : ru ? 'Домашний рамен сёю' : 'Sunday shoyu ramen',
        folder: '',
        space: uk ? 'Домашній рамен сьою' : ru ? 'Домашний рамен сёю' : 'Sunday shoyu ramen',
        created: now - 4 * DAY,
        updated: now - 22 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'medium',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: uk ? 'Масштаб на 4 порції + таймер для яйця 6:30' : ru ? 'Масштаб на 4 порции + таймер для яйца 6:30' : 'Scaled for 4 bowls + ready-to-run 6:30 egg timer',
          mine: false,
          photo: 'demo-photos/ramen.jpg',
        },
      },
      {
        id: 'demo-pitch',
        title: uk ? 'Пресинг 4-3-3' : ru ? 'Прессинг 4-3-3' : '4-3-3 High Press',
        folder: '',
        space: uk ? 'Пресинг 4-3-3' : ru ? 'Прессинг 4-3-3' : '4-3-3 High Press',
        created: now - 3 * DAY,
        updated: now - 48 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: uk ? 'Живе поле: перетягуйте гравців і тисніть Play' : ru ? 'Живое поле: перетягивайте игроков и жмите Play' : 'Interactive pitch: drag players & step through the trap',
          mine: false,
        },
      },

      // ---- Ghost mode: Routines (2) ----
      {
        id: 'demo-rt-morning',
        title: uk ? 'Ранковий брифінг' : ru ? 'Утренний брифинг' : 'Morning brief',
        folder: '',
        space: uk ? 'Ранковий брифінг' : ru ? 'Утренний брифинг' : 'Morning brief',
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
          text: uk ? 'Сон 7 год 42 хв, фокус-вікно до 12:30, BTC +3.1%' : ru ? 'Сон 7ч 42м, фокус-окно до 12:30, BTC +3.1%' : 'Sleep 7h 42m, deep work until 12:30, BTC +3.1%',
          mine: false,
        },
      },
      {
        id: 'demo-rt-friday',
        title: uk ? 'Підсумки тижня' : ru ? 'Итоги недели' : 'Friday wrap-up',
        folder: '',
        space: uk ? 'Підсумки тижня' : ru ? 'Итоги недели' : 'Friday wrap-up',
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
          text: uk ? 'Витрати в межах бюджету, лишилося закрити 2 хвости' : ru ? 'Расходы в бюджете, осталось закрыть 2 хвоста' : 'Spending on track, 2 loose ends left before Monday',
          mine: false,
        },
      },

      // ---- Ghost mode: Loose chats with photos (the live intro adds its own chat with the RTX photo) ----
      {
        id: 'demo-coffee',
        title: uk ? 'Ефіопія у воронці V60' : ru ? 'Эфиопия в воронке V60' : 'Ethiopia V60 recipe',
        folder: '',
        space: uk ? 'Ефіопія у воронці V60' : ru ? 'Эфиопия в воронке V60' : 'Ethiopia V60 recipe',
        created: now - 6 * DAY,
        updated: now - 1 * DAY,
        pinned: false,
        named: true,
        model: 'anthropic:claude-sonnet-5-5',
        effort: 'low',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: uk ? 'Змоліть на 2 клацання грубіше й знизьте воду до 92 °C' : ru ? 'Убавьте на 2 клика крупнее и снизьте воду до 92 °C' : 'Go 2 clicks coarser and drop water to 92 °C',
          mine: false,
          photo: 'demo-photos/coffee.jpg',
        },
      },
      {
        id: 'demo-lisbon',
        title: uk ? 'Спокійні 3 дні в Лісабоні' : ru ? 'Спокойные 3 дня в Лиссабоне' : 'Calm 3 days in Lisbon',
        folder: '',
        space: uk ? 'Спокійні 3 дні в Лісабоні' : ru ? 'Спокойные 3 дня в Лиссабоне' : 'Calm 3 days in Lisbon',
        created: now - 2 * DAY,
        updated: now - 14 * MIN,
        pinned: false,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        preview: {
          text: uk ? 'Прогноз, маршрут на 3 дні й бюджет на двох' : ru ? 'Прогноз, маршрут на 3 дня и бюджет на двоих' : 'Forecast, a 3-day route and a budget for two',
          mine: false,
          photo: 'demo-photos/lisbon.jpg',
        },
      },

      // ---- Ghost mode: Folder Studio (2) ----
      {
        id: 'demo-desk',
        title: uk ? 'Апгрейд робочого столу' : ru ? 'Апгрейд рабочего стола' : 'Oak desk upgrade',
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
          text: uk ? 'Кошторис деталей і порівняння 3 ламп для монітора' : ru ? 'Смета деталей и сравнение 3 ламп на монитор' : 'Parts list & side-by-side of 3 monitor light bars',
          mine: false,
          photo: 'demo-photos/desk.jpg',
        },
      },
      {
        id: 'demo-launch',
        title: uk ? 'Запуск застосунку Kite' : ru ? 'Запуск приложения Kite' : 'Kite app launch',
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
          text: uk ? 'Макет екрана, дошка завдань і відлік до релізу' : ru ? 'Макет экрана, доска задач и отсчёт до релиза' : 'Mobile wireframe, kanban board & launch countdown',
          mine: false,
        },
      },

      // ---- Ghost mode: Folder Code (2) ----
      {
        id: 'demo-code',
        title: uk ? 'Розбір коду крок за кроком' : ru ? 'Разбор кода по шагам' : 'Loop & memory trace',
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
          text: uk ? 'Інтерактивне трасування з міні-питанням усередині' : ru ? 'Интерактивная трассировка с мини-вопросом внутри' : 'Interactive variable boxes with an inline mini-quiz',
          mine: false,
        },
      },
      {
        id: 'demo-invoice',
        title: uk ? 'Звірка рахунку за жовтень' : ru ? 'Сверка счёта за октябрь' : 'October invoice check',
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
          text: uk ? 'Суми перевірено автоматично + конвертер валют' : ru ? 'Суммы проверены автоматически + конвертер валют' : 'Line sums auto-verified + live currency converter',
          mine: false,
        },
      },

      // ---- Chat mode: 4 rich showcase chats ----
      {
        id: 'demo-chat-quad',
        title: uk ? '4 моделі: дослідження платежів' : ru ? '4 модели: исследование платежей' : '4 models: payments research',
        folder: '',
        space: uk ? '4 моделі: дослідження платежів' : ru ? '4 модели: исследование платежей' : '4 models: payments research',
        kind: 'chat',
        created: now - 12 * HOUR,
        updated: now - 4 * MIN,
        pinned: true,
        named: true,
        model: 'anthropic:claude-opus-5-5',
        effort: 'high',
        speed: 'standard',
        mode: 'ask',
        models: SLOTS_QUAD,
        preview: {
          text: uk ? 'Claude, GPT, DeepSeek і Gemini поруч — порівняння й об’єднання' : ru ? 'Claude, GPT, DeepSeek и Gemini рядом — сравнение и объединение' : 'Claude, GPT, DeepSeek & Gemini side by side — compare & fuse',
          mine: false,
        },
      },
      {
        id: 'demo-chat-multi',
        title: uk ? '3 моделі: пет-проєкт' : ru ? '3 модели: пет-проект' : '3 models: weekend app',
        folder: '',
        space: uk ? '3 моделі: пет-проєкт' : ru ? '3 модели: пет-проект' : '3 models: weekend app',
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
          text: uk ? 'Claude, GPT і DeepSeek відповіли поруч — оберіть або зберіть' : ru ? 'Claude, GPT и DeepSeek ответили рядом — выберите или соберите' : 'Claude, GPT & DeepSeek replied side by side — pick or fuse',
          mine: false,
        },
      },
      {
        id: 'demo-chat-fused',
        title: uk ? 'Чемна відмова клієнту' : ru ? 'Вежливый отказ клиенту' : 'Polite decline email',
        folder: '',
        space: uk ? 'Чемна відмова клієнту' : ru ? 'Вежливый отказ клиенту' : 'Polite decline email',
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
          text: uk ? 'Зібрано з 3 моделей · картка з перемиканням тону' : ru ? 'Собрано из 3 моделей · карточка с переключением тона' : 'Fused from 3 models · interactive tone-shift card',
          mine: false,
        },
      },
      {
        id: 'demo-chat-compare',
        title: uk ? 'Mac mini чи MacBook' : ru ? 'Mac mini или MacBook' : 'Mac mini vs MacBook',
        folder: '',
        space: uk ? 'Mac mini чи MacBook' : ru ? 'Mac mini или MacBook' : 'Mac mini vs MacBook',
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
          text: uk ? 'Натисніть «Порівняти з…» під відповіддю, щоб покликати другу модель' : ru ? 'Нажмите «Сравнить с…» под ответом, чтобы позвать вторую модель' : 'Click “Compare with…” below to ask a second model',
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
          text: uk ? 'Хочу спокійні 3 дні в Лісабоні — без черг і туристичних пасток. Пам’ятай, що я люблю гуляти до 9 ранку й пити світлий фільтр. Збери погоду, маршрут, прикинь бюджет на двох і занеси все в нотатки.' : ru
            ? 'Хочу спокойные 3 дня в Лиссабоне — без очередей и туристических ловушек. Помни, что я люблю гулять до 9 утра и пить светлый фильтр. Собери погоду, маршрут, прикинь бюджет на двоих и занеси всё в заметки.'
            : 'Plan a calm 3-day weekend in Lisbon — zero tourist traps or long lines. Remember I love walking before 9:00 and light-roast filter coffee. Show the forecast, route, rough budget for two, and save the plan to Notes.',
        }),
        {
          role: 'memory',
          text: uk ? '+ Любить ранкові прогулянки до 9:00 і світлу фільтр-каву' : ru
            ? '+ Любит утренние прогулки до 9:00 и светлый фильтр-кофе'
            : '+ Prefers morning walks before 9:00 and light-roast filter coffee',
        },
        {
          role: 'noted',
          note: 'n1',
          text: uk ? 'Лісабон · план, таблиця бюджету та чек-лист' : ru ? 'Лиссабон · план, таблица бюджета и чек-лист' : 'Lisbon · 3-day plan, budget table & packing list',
        },
        assistantMsg(uk ? [
          'Чудовий кадр на вигині Алфами! Головний секрет трамвая **28E** — сідати на `Martim Moniz` о **07:15**: до 09:30 там уже година в черзі, а рано-вранці місто ще тепле й тихе.',
          '```widget\n{"kind":"weather","place":"Лісабон","now":{"day":0,"hour":10},"days":[{"name":"П’ятниця","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Ясно","wind":"14 км/год"},{"name":"Субота","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Легкий бриз","wind":"19 км/год"},{"name":"Неділя","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Сонячно","wind":"11 км/год"}],"pills":[{"label":"Світанок 07:12","tone":"day"},{"label":"Захід 19:46","tone":"sunset"},{"label":"Океан 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
          '```mermaid\nroute\n  title Спокійні 3 дні в Лісабоні\n  День 1 · Алфама й Байша\n  Трамвай 28E (Martim Moniz) | 07:15 | Порожній вагон до оглядового майданчика Graça\n    пішки | 18 хв | тихі сходи вниз\n  Fábrica Coffee Roasters | 09:10 | Кенія V60 і тепла паштел-де-ната\n    пішки | 22 хв | через площу Шіаду\n  Miradouro da Senhora do Monte | 19:15 | Найм’якше світло на заході сонця\n  День 2 · Річка й кераміка\n  Copenhagen Coffee Lab | 08:30 | Ранковий фільтр у саду Прінсіпі-Реал\n    трамвай 15E | 25 хв | уздовж Тежу\n  MAAT і набережна Белен | 11:00 | Прогулянка біля води без черг\n  День 3 · Океан і Сінтра\n  Сінтра (Quinta da Regaleira) | 08:40 | Перший потяг із Rossio, поки немає автобусів\n    потяг | 40 хв | 28 км\n  Praia da Ursa | 15:30 | Скелі й вітер на заході сонця\n```',
          'Нижче інтерактивний бюджет — повзунки одразу перераховують суму на двох і на людину. Повну таблицю й чек-лист речей я зберіг у **Нотатках** (жовта кнопка ліворуч угорі або капсула вище).',
          '```widget\n{"kind":"budget","title":"Бюджет на 3 дні","currency":"EUR","people":2,"items":[{"name":"Готель у Прінсіпі-Реал (2 ночі)","amount":290,"min":160,"max":520,"step":10},{"name":"Кава, сніданки та вечері","amount":210,"min":120,"max":420,"step":10},{"name":"Потяги, трамвай і пором","amount":46,"min":20,"max":110,"step":2},{"name":"Квитки та кераміка додому","amount":74,"min":20,"max":200,"step":5}]}\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Ми граємо 4-3-3 по четвергах, але суперник постійно виходить з-під пресингу через правого захисника. Покажи пастку на полі й заразом порівняй Педрі з Вітіньєю на роль «вісімки».' : ru
          ? 'Мы играем 4-3-3 по четвергам, но соперник постоянно выходит из-под прессинга через правого защитника. Покажи ловушку на поле и заодно сравни Педри с Витиньей на роль «восьмёрки».'
          : 'Our Thursday 4-3-3 keeps getting played around down their right-back side. Show me the pressing trap on a pitch, and compare Pedri vs Vitinha for the #8 role.', now - 52 * MIN),
        { role: 'noted', note: 'n1', text: uk ? 'Тригери пресингу та ролі на четвер' : ru ? 'Триггеры прессинга и роли на четверг' : 'Thursday pressing triggers & role table' },
        assistantMsg(uk ? [
          'Головна помилка — вінгер біжить прямо на центрального захисника й відкриває фланг. Краще **навмисно віддати пас на крайнього**, а в момент прийому зачинити фланг утрьох. Гравців можна перетягувати мишкою або натиснути **Play**.',
          '```widget\n{"kind":"pitch","title":"Пастка 4-3-3 на фланзі","meta":"Проти 4-2-3-1","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Пастка","say":"Змушуємо віддати пас на правого захисника й перекриваємо зворотний коридор.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"ЦЗ пересилає м’яч на правого захисника — лівий вінгер стартує дугою.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"Форвард відрізає пас назад, «вісімка» накриває опорника.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
          'Для такої ролі **Вітінья** трохи чіпкіший у відборі й небезпечніший ударом з другої лінії, а **Педрі** краще тримає паузу та виводить із-під зустрічного пресингу:',
          '```widget\n{"kind":"players","title":"Порівняння «вісімок»","meta":"Сезон 2025/26","players":[{"name":"Педрі","meta":"Барселона · ЦП","rating":89,"stats":{"Швидкість":79,"Удар":73,"Пас":89,"Дриблінг":91,"Відбір":72,"Фізика":74}},{"name":"Вітінья","meta":"ПСЖ · ЦП","rating":88,"stats":{"Швидкість":80,"Удар":79,"Пас":87,"Дриблінг":89,"Відбір":77,"Фізика":73}}]}\n```',
        ].join('\n\n') : ru ? [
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
          say: uk ? 'щодня о 08:30' : ru ? 'каждый день в 08:30' : 'every day at 08:30',
          text: uk ? 'Короткий ранковий брифінг: фокус-вікно, метрики та курс BTC' : ru ? 'Короткий утренний брифинг: фокус-окно, метрики и курс BTC' : 'Calm morning brief: deep-work window, energy metrics & BTC',
          at: now - 18 * DAY,
        },
        {
          role: 'routine',
          kind: 'ran',
          routine: 'demo-r1',
          text: uk ? 'Ранковий брифінг' : ru ? 'Утренний брифинг' : 'Morning brief',
          at: now - 3 * HOUR,
        },
        assistantMsg(uk ? [
          'Доброго ранку! День виглядає спокійно — **перша зустріч лише о 13:00**, тож у тебе 3.5 години чистого фокусу. Чайник, V60 — і можна братися за макет Kite.',
          '```mermaid\nmetrics\n  title Зведення на ранок\n  Сон | 7 год 42 хв | +28 хв good | 6.8, 7.1, 7.2, 7.7\n  Фокус-вікно | 3.5 год | до 13:00 | good\n  Непрочитані | 4 листи | -11 good\n  Вода вчора | 2.1 л | of 2.4\n```',
          '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91400,91850,91620,92340,92900,92680,93550,94280],"1W":[86900,88100,89400,88800,91200,92700,94280]},"source":"Demo feed"}\n```',
        ].join('\n\n') : ru ? [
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
          say: uk ? 'щоп’ятниці о 17:30' : ru ? 'по пятницам в 17:30' : 'Fridays at 17:30',
          text: uk ? 'Підбити підсумки тижня, витрати та список хвостів до понеділка' : ru ? 'Подвести итоги недели, траты и список хвостов до понедельника' : 'Weekly wrap-up, spending split & loose ends before Monday',
          at: now - 25 * DAY,
        },
        {
          role: 'routine',
          kind: 'ran',
          routine: 'demo-r2',
          text: uk ? 'Підсумки тижня' : ru ? 'Итоги недели' : 'Friday wrap-up',
          at: now - 2 * DAY,
        },
        assistantMsg(uk ? [
          'Тиждень закрито рівно: ви вклалися в бюджет із запасом **€62**, а з дрібних завдань лишилося відзначити лише два.',
          '```widget\n{"kind":"spending","title":"Витрати за тиждень","meta":"Ліміт €380","currency":"EUR","budget":380,"categories":[{"name":"Продукти й ринок","amount":128},{"name":"Кав’ярні та обіди","amount":74},{"name":"Транспорт","amount":38},{"name":"Дім і дрібниці","amount":52},{"name":"Підписки","amount":26}]}\n```',
          '```widget\n{"kind":"checklist","title":"Закрити до понеділка","items":[{"text":"Надіслати жовтневий інвойс клієнту","done":true},{"text":"Розібрати вхідні до нуля","done":true},{"text":"Замовити свіжу пачку Ефіопії","done":false,"note":"250 г, світле обсмажування"},{"text":"Вивантажити скріншоти для Kite 1.0","done":false}]}\n```',
        ].join('\n\n') : ru ? [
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
          text: uk ? 'Ось мій недільний рамен! Яйце нарешті вийшло як треба. Перерахуй інгредієнти на 4 друзів, постав таймер на яйце 6:30 і прикинь калорійність та БЖВ однієї порції.' : ru
            ? 'Вот мой воскресный рамен! Яйцо наконец-то получилось как надо. Пересчитай ингредиенты на 4 друзей, поставь таймер на яйцо 6:30 и прикинь КБЖУ одной порции.'
            : 'My Sunday shoyu ramen! Finally nailed the jammy yolk. Scale the recipe for 4 friends, drop a 6:30 egg timer I can reuse, and estimate macros per bowl.',
        }),
        { role: 'noted', note: 'n1', text: uk ? 'Пропорції таре та список в азійський магазин' : ru ? 'Пропорции тарэ и список в азиатский магазин' : 'Tare ratios & Asian market list' },
        assistantMsg(uk ? [
          'Жовток і прозорість бульйону — просто листівка! Щоб смак став ще глибшим, прогрій краплю **часникової ароматної олії** з кунжутом перед самою подачею. Порції в рецепті можна змінювати кнопками `− / +`.',
          '```widget\n{"kind":"recipe","title":"Рамен сьою (основа + таре)","meta":"45 хв · прозорий бульйон","servings":4,"ingredients":[{"name":"Курячий бульйон даші","amount":1400,"unit":"мл"},{"name":"Локшина для рамену свіжа","amount":520,"unit":"г"},{"name":"Соєвий соус сьою (таре)","amount":120,"unit":"мл"},{"name":"Мірін","amount":45,"unit":"мл"},{"name":"Свинина тясю скибками","amount":320,"unit":"г"},{"name":"Яйця категорії C1","amount":4,"unit":"шт."},{"name":"Зелена цибуля та аркуші норі","amount":4,"unit":"порц."}]}\n```',
          '```widget\n{"kind":"timer","id":"demo-egg-timer","label":"Яйце аджіцуке (в окріп)","seconds":390,"started":' + now + ',"paused":' + now + '}\n```',
          '```widget\n{"kind":"nutrition","title":"Одна тарілка проти денної норми","goal":2100,"protein":135,"fat":70,"carbs":230,"meals":[{"name":"Рамен сьою з тясю та яйцем","kcal":640,"protein":36,"fat":21,"carbs":74,"done":true},{"name":"Сніданок: тост з авокадо та фільтр","kcal":410,"protein":14,"fat":19,"carbs":44,"done":true}]}\n```',
        ].join('\n\n') : ru ? [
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
          text: uk ? 'Заварив митий лот Ефіопії — в аромат є жасмин і персик, але післясмак трохи сухуватий. Як поправити пролив?' : ru
            ? 'Заварил мытую Эфиопию — в аромате жасмин и персик, но на послевкусии чуть суховато. Как поправить пролив?'
            : 'Brewed a washed Ethiopia this morning — lovely jasmine and peach aroma, slightly dry on the finish. How should I tweak the pour?',
        }),
        { role: 'memory', text: uk ? '+ Базова воронка: 15 г / 250 мл, вода 92–93 °C' : ru ? '+ Базовая воронка: 15 г / 250 мл, вода 92–93 °C' : '+ Usual V60 ratio: 15 g / 250 ml, 92–93 °C' },
        assistantMsg(uk ? [
          'Легка сухість у митої Ефіопії майже завжди через дрібний пил наприкінці проливу. **Два кроки:** зроби помел на **2 клацання грубіше** й опусти воду з 94 до **92 °C** — солодкість персика одразу вийде на перший план.',
          '```widget\n{"kind":"recipe","title":"V60 · Мита Ефіопія (1:16.6)","meta":"2:45 · 92 °C","servings":1,"ingredients":[{"name":"Зерно (середньо-грубий помел)","amount":15,"unit":"г"},{"name":"Блумінг (0:00–0:40)","amount":45,"unit":"мл"},{"name":"Перший пролив (до 1:15)","amount":105,"unit":"мл"},{"name":"Фінальний пролив (до 1:55)","amount":100,"unit":"мл"}]}\n```',
          '```mermaid\nxychart-beta\n  title Графік проливу V60 (грами води)\n  x-axis ["0:00", "0:30", "0:45", "1:15", "1:35", "2:00", "2:45"]\n  y-axis "Грами" 0 --> 280\n  goal "Разом" 250\n  area "Вода у воронці" [0, 45, 45, 150, 150, 250, 250]\n  mark "Кінець проливу" 2:00\n```',
        ].join('\n\n') : ru ? [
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
          text: uk ? 'Хочу трохи розвантажити цей дубовий стіл без жодного RGB-підсвічування: кронштейн для монітора, підставки під колонки й тиху лампу зверху. Збери кошторис і порівняй три лампи.' : ru
            ? 'Хочу чуть разгрузить этот дубовый стол без всякой RGB-подсветки: кронштейн для монитора, подставки под колонки и тихую лампу сверху. Собери смету и сравни три лампы.'
            : 'Want to declutter this oak desk with zero RGB: a clean monitor arm, subtle speaker risers, and a warm monitor light bar. Make a parts list and compare 3 light bars.',
        }),
        { role: 'noted', note: 'n1', text: uk ? 'Розміри столу 160×75 см і план кабель-каналу' : ru ? 'Размеры стола 160×75 см и план кабель-канала' : '160×75 cm desk measurements & cable checklist' },
        assistantMsg(uk ? [
          'Стіл уже дуже приємний за світлом і фактурою — головне не зіпсувати його чорним пластиком. Під дуб і світлу штукатурку ідеально сядуть **анодований алюміній** і матовий графіт.',
          '```mermaid\nparts\n  title Апгрейд столу (без RGB)\n  Кронштейн | Ergotron LX Silver | Звільнить 22 см під монітором | 139 € | good\n  Підставки | Kanto S2 Tilted | Спрямовують твітери у вуха (+16°) | 34 € | good\n  Кабель-лоток | Under-desk Felt Tray | Кріпиться без свердління | 38 € | good\n  Лампа | Обрати з 3 нижче | Теплий 3000K ввечері | 79 € | warn\n  total\n```',
          '```widget\n{"kind":"compare","title":"Світло на монітор","meta":"2700K–6500K · без відблисків","qty":1,"unit":"шт","budget":120,"currency":"EUR","pick":1,"items":[{"name":"Xiaomi Light Bar 1S","meta":"Бездротова шайба · Ra95","price":49,"icon":"star"},{"name":"BenQ ScreenBar Halo","meta":"Тепле підсвічування стіни ззаду","price":159,"icon":"star"},{"name":"Quntis Pro+ Remote","meta":"М’який 3000K · вкладається в бюджет","price":79,"icon":"star"}]}\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Через 2 тижні випускаю свій маленький застосунок погоди Kite — без реклами й паніки. Накидай екран, дошку на спринт і таймер зворотного відліку.' : ru
          ? 'Через 2 недели выпускаю своё маленькое приложение погоды Kite — без рекламы и паники. Набросай экран, доску на спринт и таймер обратного отсчёта.'
          : 'Launching my tiny calm weather app Kite in two weeks — zero ads, zero alarmist badges. Sketch the mobile screen, a sprint board, and a countdown.', now - 26 * HOUR - 4 * MIN),
        assistantMsg(uk ? [
          '```widget\n{"kind":"countdown","title":"Реліз Kite 1.0","meta":"App Store & TestFlight","from":"' + fromIso + '","to":"' + launchIso + '"}\n```',
          '```mermaid\nwireframe mobile\n  title Kite Weather\n  nav Лісабон\n    links Пошук, Місця\n  hero 22° · М’яке сонце\n    text Легкий бриз з океану до 18:00, куртка знадобиться лише ввечері\n    button На 7 днів\n  stats Зараз\n    Вітер: 14 км/год\n    Вологість: 58%\n    Захід: 19:46\n  cards Найближчі години\n    12:00: 24° ясно\n    15:00: 25° тепло\n    19:00: 20° м’яке світло\n```',
          '```mermaid\nplan\n  title Фінальний спринт\n  Готово\n    Графік опадів | плавна крива\n    Темна тема | матовий графіт\n  У роботі\n    Віджет на екран | 2 розміри\n    Скріншоти стору | EN + UK\n  Перед релізом\n    Сторінка приватності | 1 абзац\n    Збірка TestFlight | прогін на iOS\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Покажи візуально крок за кроком, як цикл for рахує суму в Python — щоб було видно пам’ять і з коротким питанням на перевірку.' : ru
          ? 'Покажи визуально по шагам, как цикл for считает сумму в Python — так, чтобы было видно память и с коротким вопросом на проверку.'
          : 'Walk me through a Python running-sum loop step by step so I can actually see memory change, with a quick check question inside.', now - 4 * HOUR - 3 * MIN),
        assistantMsg(uk ? [
          'Гортай кроки стрілками або тисни **Play** — внизу одразу видно, яка комірка списку читається і як оновлюється `total`. На 6-му кроці чекає швидке питання:',
          '```widget\n{"kind":"code","lang":"python","title":"Сума елементів списку","idea":"Тримаємо одну коробку total і на кожному колі замінюємо число всередині.","code":["nums = [4, 7, 3]","total = 0","for x in nums:","    total = total + x","print(total)"],"steps":[{"line":1,"read":"створюємо список із 3 чисел","say":"Зберігаємо [4, 7, 3] у пам’яті.","set":{"nums":[4,7,3]}},{"line":2,"read":"total отримує 0","say":"Стартуємо з нуля, щоб було до чого додавати.","set":{"total":0}},{"line":3,"read":"беремо перший елемент у x","say":"Індекс 0 — у x потрапляє 4.","set":{"x":4},"at":{"nums":0}},{"line":4,"read":"total = 0 + 4","calc":["total + x","0 + 4","4"],"say":"Старий 0 зникає, у коробці лежить 4.","set":{"total":4}},{"line":3,"read":"беремо наступний елемент","say":"Індекс 1 — у x потрапляє 7.","set":{"x":7},"at":{"nums":1}},{"line":4,"read":"total = 4 + 7","calc":["total + x","4 + 7","11"],"say":"Тепер total дорівнює 11.","set":{"total":11},"ask":{"q":"Що опиниться в total після цього рядка?","options":[{"t":"7","ok":false,"why":"Цикл додає x до total, а не затирає його ним."},{"t":"11","ok":true,"why":"Правильно: 4 + 7 = 11 замінює попереднє значення."}]}},{"line":3,"read":"останній елемент списку","say":"Індекс 2 — у x потрапляє 3.","set":{"x":3},"at":{"nums":2}},{"line":4,"read":"total = 11 + 3","calc":["total + x","11 + 3","14"],"say":"Підсумкова сума — 14.","set":{"total":14}},{"line":5,"read":"друкуємо результат","say":"Виводимо 14 на екран.","out":"14"}]}\n```',
          '```widget\n{"kind":"build","title":"kite-app · tests","branch":"main","steps":[{"name":"Lint & format","state":"ok","time":"1.4s"},{"name":"Unit tests (42/42)","state":"ok","time":"3.8s"},{"name":"Bundle check","state":"ok","time":"2.1s"}]}\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Перевір суми в жовтневому рахунку для студії Nord і дай швидкий конвертер EUR → USD / GBP.' : ru
          ? 'Проверь суммы в октябрьском счёте для студии Nord и дай быстрый конвертер EUR → USD / GBP.'
          : 'Double-check the sums on my October invoice for Studio Nord, plus a quick EUR → USD / GBP converter.', now - 3 * DAY - 2 * MIN),
        assistantMsg(uk ? [
          'OpenGhost сам перераховує рядки, податок і підсумок — тут усе сходиться до цента:',
          '```mermaid\ninvoice\n  title Рахунок за жовтень\n  currency EUR\n  locale en-US\n  number INV-2026-104 | 2026-10-31\n  from Atelier Kite | EU 408192\n  to Studio Nord GmbH | DE 29844102\n  period 10/2026\n  due 2026-11-15\n  status paid\n  Дизайн системи екранів | 18 | 95 | 1710\n  Інтерактивний прототип | 12 | 95 | 1140\n  Рев’ю верстки й анімацій | 6 | 95 | 570\n  tax VAT 19% | 649.80\n  total 4069.80\n  payable 4069.80\n```',
          '```widget\n{"kind":"currency","title":"Конвертер суми рахунку","base":"EUR","amount":4069.8,"rates":{"EUR":1,"USD":1.085,"GBP":0.842,"CHF":0.941},"names":{"EUR":"Євро","USD":"Долар США","GBP":"Фунт","CHF":"Франк"}}\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Запропонуй один маленький, по-справжньому класний пет-проєкт, який реально доробити за вихідні — без ШІ-хайпу та складного бекенду.' : ru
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
              content: uk ? '**«Смаковий щоденник чашок»** — кишеньковий офлайн-журнал для кави, чаю чи вина.\n\n- **1 екран на запис:** фото пачки, 3 теги смаку (*персик, жасмин, карамель*), повзунок кислотність/солодкість і один рядок «повторю чи ні?».\n- **Фішка:** картка виглядає як паперова бирка обсмажувальника й експортується в гарну картинку для друзів.\n- **Чому встигнеш:** один `IndexedDB`, 4 компоненти, жодних акаунтів і жодних серверів.' : ru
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
              content: uk ? '**«Тихі лавки району»** — особиста карта місць, де добре читати чи гуляти вранці.\n\n- **Швидкий пін в 1 дотик:** сонце/тінь, рівень шуму, чи є поруч кава та найкращий час доби.\n- **Генератор петлі:** натискаєш «25 хвилин» — застосунок добирає спокійне коло від дому до найближчої точки й назад.\n- **Стек на суботу:** Leaflet + OpenStreetMap + експорт добірки в `.json` за посиланням.' : ru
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
              content: uk ? '**«Чесний лічильник підписок»** — локальна сторінка, що переводить регулярні витрати в реальну ціну року та години роботи.\n\n- **Шок-метрика:** замість «€9.99/міс» показує *«€120/рік · 2 дні в Лісабоні»*.\n- **Правило 1 кліку:** нагадування за 3 дні до продовження просто в `.ics` для календаря — без пуш-сервера!\n- **Чому не закинеш:** заощаджує гроші вже в перший вечір запуску.' : ru
                ? '**«Честный счётчик подписок»** — локальная страница, которая переводит регулярные траты в реальную цену года и часы работы.\n\n- **Шок-метрика:** вместо «€9.99/мес» показывает *«€120/год · 2 дня в Лиссабоне»*.\n- **Правило 1 клика:** напоминание за 3 дня до продления прямо в `.ics` для календаря — без пуш-сервера!\n- **Почему не забросишь:** экономит деньги уже в первый вечер запуска.'
                : '**“Honest Subscription Ledger”** — a local-only page that translates sneaky monthly charges into yearly cost and hours worked.\n\n- **Real framing:** instead of *“€9.99/mo”*, it shows *“€120/yr · 2 nights of tapas in Lisbon.”*\n- **Zero push server:** exports a 3-day-before-renewal `.ics` reminder straight into your calendar.\n- **Why you’ll keep using it:** pays for itself the very evening you finish coding it.',
            }),
          ],
        },
      ],
    },

    // ---- Chat Mode: Ready-to-stream 4-model research thread ----
    'demo-chat-quad': {
      version: 1,
      tokens: 640,
      messages: [],
    },

    // ---- Chat Mode: Completed Fused reply (also armed with 3 slots for instant live multi-model prompts!) ----
    'demo-chat-fused': {
      version: 1,
      tokens: 2860,
      messages: [
        textMsg(uk ? 'Напиши чемну, але тверду відмову на правки поза договором — хочеться зберегти теплі стосунки й запропонувати оцінити їх окремо.' : ru
          ? 'Напиши вежливый, но твёрдый отказ на правки вне договора — хочется сохранить тёплые отношения и предложить оценить их отдельно.'
          : 'Write a warm yet firm reply declining out-of-scope edits — keep the relationship friendly and offer to quote them separately.', now - 40 * MIN),
        assistantMsg(uk ? [
          'Об’єднав м’який тон **Claude**, чітку рамку **GPT** і охайну розвилку наступного кроку від **DeepSeek**. Перемикай варіанти внизу картки — текст плавно перепишеться:',
          '```widget\n{"kind":"text","title":"Відповідь клієнту","meta":"Зібрано з 3 моделей","text":"Привіт, Марино!\\n\\nІдея з новим розділом класна — він справді підсилить запуск. У поточний етап ці екрани не входять, тож, щоб не зсувати п’ятничний реліз, пропоную зараз закрити основний обсяг, а доопрацювання оцінити й зробити окремим спринтом наступного тижня.\\n\\nНадіслати коротку оцінку завтра вранці?","variants":[{"label":"Природніше","text":"Привіт, Марино!\\n\\nІдея з новим розділом мені подобається — він добре доповнить реліз. Ці екрани виходять за межі поточного етапу: щоб не рухати п’ятницю, давай спершу спокійно здамо основу, а новий блок я оціню окремо на наступний тиждень.\\n\\nСкинути розрахунок завтра вранці?"},{"label":"Коротше","text":"Привіт, Марино! Класна ідея. Ці екрани поза поточним договором — щоб устигнути до п’ятниці, пропоную винести їх в окремий міні-спринт. Надіслати оцінку завтра?"},{"label":"Тепліше","text":"Привіт, Марино!\\n\\nДякую, що надіслала — додатковий розділ і справді здорово підсилить запуск. Дуже хочу, щоб ми спокійно вийшли в п’ятницю без поспіху, тому пропоную спершу красиво закрити основний етап, а цей блок оцінити окремо й узятися за нього одразу після релізу.\\n\\nЗручно, якщо надішлю кошторис завтра вранці?"}]}\n```',
        ].join('\n\n') : ru ? [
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
        textMsg(uk ? 'Для тихого домашнього столу та рідкісних поїздок — краще взяти Mac mini M4 чи MacBook Air 15″?' : ru
          ? 'Для тихого домашнего стола и редких поездок — лучше взять Mac mini M4 или MacBook Air 15″?'
          : 'For a quiet home desk with occasional trips — Mac mini M4 or MacBook Air 15″?', now - 3 * HOUR - 2 * MIN),
        assistantMsg(uk ? [
          'Якщо **85%+ часу** ти працюєш за своїм дубовим столом із зовнішнім монітором, **Mac mini M4** виграє за ціною за гігабайт пам’яті, портами й тишею. **MacBook Air** перемагає лише тоді, коли поїздка чи кав’ярня трапляються щотижня.',
          '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Тиша, Порти, Ціна/RAM, Мобільність, Стіл\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
          'Компроміс, який часто виявляється найприємнішим: **Mac mini** вдома + **iPad** у дорогу (на пару днів із легкою клавіатурою його більш ніж вистачає).',
          '*Спробуйте натиснути **«Порівняти з…»** під цією відповіддю, щоб почути контраргумент іншої моделі!*',
        ].join('\n\n') : ru ? [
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
          text: uk ? 'Лісабон · 3 дні (таблиця й речі)' : ru ? 'Лиссабон · 3 дня (таблица и вещи)' : 'Lisbon · 3-day table & packing list',
          html: uk ? `<h1>Лісабон · 3 дні</h1><p>Маршрут зібрано під <mark data-tone="blue">ранні прогулянки до 9:00</mark> і <mark data-tone="orange">світлу фільтр-каву</mark>.</p><h2>План і бюджет</h2><pre>День │ Район         │ Точка               │  €\n─────┼───────────────┼─────────────────────┼─────\nПт   │ Алфама        │ Трамвай 28E (07:15) │   6\nПт   │ Шіаду         │ Fábrica V60         │  14\nСб   │ Прінсіпі-Реал │ Copenhagen Coffee   │  18\nСб   │ Белен         │ MAAT і набережна    │  24\nНд   │ Сінтра        │ Regaleira (08:40)   │  42\n─────┴───────────────┴─────────────────────┴─────</pre><h2>З собою</h2><ul class="notepad-checks"><li data-done="true">Квитки на ранковий потяг до Сінтри</li><li data-done="true">Зручні кросівки для бруківки</li><li>Тонка вітровка до океану (після 18:00)</li><li>Карта Navegante на трамвай і пором</li></ul>` : ru
            ? `<h1>Лиссабон · 3 дня</h1><p>Маршрут собран под <mark data-tone="blue">ранние прогулки до 9:00</mark> и <mark data-tone="orange">светлый фильтр-кофе</mark>.</p><h2>План и бюджет</h2><pre>День │ Район         │ Точка               │  €\n─────┼───────────────┼─────────────────────┼─────\nПт   │ Алфама        │ Трамвай 28E (07:15) │   6\nПт   │ Шиаду         │ Fábrica V60         │  14\nСб   │ Принсипи-Реал │ Copenhagen Coffee   │  18\nСб   │ Белен         │ MAAT и набережная   │  24\nВс   │ Синтра        │ Regaleira (08:40)   │  42\n─────┴───────────────┴─────────────────────┴─────</pre><h2>С собой</h2><ul class="notepad-checks"><li data-done="true">Билеты на утренний поезд в Синтру</li><li data-done="true">Удобные кроссовки для брусчатки</li><li>Тонкая ветровка к океану (после 18:00)</li><li>Карта Navegante на трамвай и паром</li></ul>`
            : `<h1>Lisbon · 3 calm days</h1><p>Tailored for <mark data-tone="blue">walks before 9:00</mark> and <mark data-tone="orange">light-roast filter</mark>.</p><h2>Schedule &amp; stops</h2><pre>Day │ Area          │ Stop                │   €\n────┼───────────────┼─────────────────────┼─────\nFri │ Alfama        │ Tram 28E (07:15)    │   6\nFri │ Chiado        │ Fábrica V60         │  14\nSat │ Príncipe Real │ Copenhagen Coffee   │  18\nSat │ Belém         │ MAAT riverfront     │  24\nSun │ Sintra        │ Regaleira (08:40)   │  42\n────┴───────────────┴─────────────────────┴─────</pre><h2>Packing &amp; bookings</h2><ul class="notepad-checks"><li data-done="true">Early Rossio → Sintra train ticket</li><li data-done="true">Grippy sneakers for steep cobbles</li><li>Light windbreaker for sunset breeze</li><li>Top up Navegante transit card</li></ul>`,
        }),
        noteItem('n2', {
          at: now - 12 * MIN,
          by: 'agent',
          text: uk ? 'Збережені адреси кав’ярень' : ru ? 'Запомненные адреса кофеен' : 'Saved specialty coffee spots',
          html: uk ? `<h1>Кав’ярні без натовпів</h1><blockquote>Приходити до 09:30 — у цей час свіжий батч і вільні столики біля вікна.</blockquote><ul><li><b>Fábrica</b> — мита Кенія, теплі паштел-де-ната</li><li><b>Comoba</b> — ранкове світло, тиха зала</li><li><b>Hello, Kristof</b> — журнали й фільтр</li></ul>` : ru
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
          text: uk ? 'Тригери пресингу 4-3-3' : ru ? 'Триггеры прессинга 4-3-3' : '4-3-3 pressing triggers',
          html: uk ? `<h1>Пастка на фланзі</h1><p>Сигнал старту: <mark data-tone="green">передача ЦЗ → правий захисник</mark>.</p><h2>Ролі</h2><pre>Роль  │ Сигнал          │ Кого закриває\n──────┼─────────────────┼─────────────────\nLW    │ М’яч летить     │ Пас по лінії\nST    │ Прийом RB       │ Повернення на ЦЗ\nLCM   │ Поворот RB      │ Опорника в центрі\nCM    │ Зсув угору      │ Діагональ на 10-ку</pre><ul class="notepad-checks"><li data-done="true">Розібрати дугу забігання LW</li><li>Взяти 2 манішки різних кольорів на четвер</li></ul>` : ru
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
          text: uk ? 'Формат ранкового брифінгу' : ru ? 'Формат утреннего брифинга' : 'Morning brief format',
          html: uk ? `<h1>Правила брифінгу</h1><p>Коротко, спокійно, <mark data-tone="lilac">без новинного шуму</mark>.</p><pre>Блок      │ Коли        │ Джерело\n──────────┼─────────────┼──────────────\nКалендар  │ Щодня       │ OpenGhost Cal\nСон/вода  │ Щодня       │ Лог нотаток\nBTC/USD   │ Пн–Пт       │ графік 1D / 1W</pre><ul class="notepad-checks"><li data-done="true">Пропускати курс на вихідних</li><li data-done="true">Показувати перше фокус-вікно</li></ul>` : ru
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
          text: uk ? 'Години фокусу · план vs факт' : ru ? 'Часы фокуса · план vs факт' : 'Focus hours · target vs actual',
          html: uk ? `<h1>Тижневий баланс</h1><pre>Напрямок    │ План   │ Факт   │ Статус\n────────────┼────────┼────────┼────────\nKite app    │ 18 год │ 20 год │ +2 год\nКлієнт Nord │ 12 год │ 12 год │ рівно\nСпорт       │  3 год │  3 год │ рівно\nДзвінки     │ &lt;6 год │  4 год │ супер</pre><ul class="notepad-checks"><li data-done="true">Тижневі витрати в нормі (€318 / €380)</li><li>Замовити зерно до суботи</li></ul>` : ru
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
          text: uk ? 'Пропорції таре та бульйону' : ru ? 'Пропорции тарэ и бульона' : 'Tare & broth ratio table',
          html: uk ? `<h1>Основа на 1 тарілку</h1><pre>Компонент    │ Обсяг  │ Темп / час\n─────────────┼────────┼──────────────\nТаре сьою    │  30 мл │ на дно миски\nАрома-олія   │  10 мл │ часник + цибуля\nБульйон даші │ 350 мл │ 90 °C\nЯйце         │   1 шт │ 6:30 + лід</pre><h2>Купити до неділі</h2><ul class="notepad-checks"><li data-done="true">Водорості комбу й норі</li><li>Свіжа локшина 520 г</li><li>Пучок зеленої цибулі</li></ul>` : ru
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
          text: uk ? 'Журнал обсмажувань (4 пачки)' : ru ? 'Журнал обжарок (4 пачки)' : 'Bean tasting log (4 bags)',
          html: uk ? `<h1>Журнал V60</h1><p>Агент зберігає <mark data-tone="orange">вдалий помел</mark> для кожної пачки:</p><pre>Лот             │ Клік  │ °C │ Оцінка\n────────────────┼───────┼────┼───────\nЕфіопія Гуджі   │  24   │ 92 │ 9.4 ★\nКенія Ньєрі     │  23   │ 93 │ 9.1 ★\nКолумбія Рожевий│  25   │ 91 │ 8.8\nКоста-Рика Мед  │  26   │ 90 │ 8.5</pre><ul class="notepad-checks"><li data-done="true">Промивати фільтр гарячою водою</li><li>Спробувати 24 клацання завтра вранці</li></ul>` : ru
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
          text: uk ? 'Заміри столу й кабелі' : ru ? 'Замеры стола и кабели' : 'Desk measurements & cables',
          html: uk ? `<h1>Дубовий стіл · заміри</h1><pre>Параметр       │ Розмір  │ Примітка\n───────────────┼─────────┼───────────────\nСтільниця      │ 160×75  │ товщина 3.2 см\nДо вікна зліва │  18 см  │ штора льон\nМіж колонками  │ 102 см  │ розворот 16°\nКронштейн макс │  11 кг  │ монітор 6.4 кг</pre><ul class="notepad-checks"><li data-done="true">Сховати блок живлення в лоток</li><li>Додати м’яку лампу 3000K</li><li>Стягнути дріт клавіатури в обплетення</li></ul>` : ru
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
          text: uk ? 'Етапи релізу Kite 1.0' : ru ? 'Этапы релиза Kite 1.0' : 'Kite 1.0 release milestones',
          html: uk ? `<h1>Kite 1.0 · чекпойнти</h1><pre>Етап          │ Термін │ Статус\n──────────────┼────────┼─────────\nЯдро прогнозу │ Готово │ ✓ Done\nТемна тема    │ Готово │ ✓ Done\nВіджет iOS    │ Ср     │ У роботі\nЗбірка RC     │ Пн     │ Очікує</pre><ul class="notepad-checks"><li data-done="true">Іконка 1024×1024 без глянцю</li><li>Текст опису EN і UK</li><li>Короткий пост у GitHub Releases</li></ul>` : ru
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
          text: uk ? 'Шпаргалка зі складності' : ru ? 'Шпаргалка по сложности' : 'Complexity cheat-sheet',
          html: uk ? `<h1>Часті патерни</h1><pre>Патерн         │ Час      │ Пам’ять\n───────────────┼──────────┼────────\nОдин цикл      │ O(n)     │ O(1)\nДва вказівники │ O(n)     │ O(1)\nСловник/Hash   │ O(n)     │ O(n)\nБінарний пошук │ O(log n) │ O(1)</pre><ul class="notepad-checks"><li data-done="true">Пройти міні-тест на кроці 6</li><li>Розібрати два вказівники наступними</li></ul>` : ru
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
          text: uk ? 'Реєстр рахунків Q4' : ru ? 'Реестр счетов Q4' : 'Q4 billing ledger',
          html: uk ? `<h1>Рахунки · Q4 2026</h1><pre>Номер  │ Клієнт      │     Сума │ Статус\n───────┼─────────────┼──────────┼────────\n#102   │ Luma Press  │ 2 450 €  │ Сплачено\n#103   │ Moss Audio  │ 1 820 €  │ Сплачено\n#104   │ Studio Nord │ 4 069 €  │ Сплачено</pre><ul class="notepad-checks"><li data-done="true">Звірити ПДВ 19% (€649.80)</li><li>Відкласти податковий резерв 25%</li></ul>` : ru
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
          text: uk ? 'Оцінка 3 ідей моделей' : ru ? 'Оценка 3 идей моделей' : '3-model idea scorecard',
          html: uk ? `<h1>Порівняння ідей</h1><pre>Критерій │ Claude │ GPT  │ DeepSeek\n─────────┼────────┼──────┼─────────\nЗатишок  │  ★★★★★ │ ★★★★ │ ★★★\nКористь  │  ★★★★  │ ★★★★ │ ★★★★★\nЗа 2 дні │  Так   │ Так  │ Так</pre><p>Порада: виділи улюблені рядки в будь-якій картці та натисни <mark data-tone="blue">Зібрати найкраще</mark>.</p>` : ru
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
          text: uk ? 'Матриця тону в листах' : ru ? 'Матрица тона в письмах' : 'Email tone guidelines',
          html: uk ? `<h1>Тон листування</h1><pre>Ситуація      │ Тон        │ Фінал листа\n──────────────┼────────────┼─────────────────\nДод. правки   │ Теплий     │ Розвилка + кошторис\nЗсув терміну  │ Спокійний  │ Нова точна дата\nНовий клієнт  │ Короткий   │ 2 слоти на дзвінок</pre><ul class="notepad-checks"><li data-done="true">Без вибачень за межі договору</li><li data-done="true">Завжди пропонувати зрозумілий наступний крок</li></ul>` : ru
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
          text: uk ? 'Порівняння конфігів M4' : ru ? 'Сравнение конфигов M4' : 'M4 spec comparison',
          html: uk ? `<h1>Mac mini vs Air 15″</h1><pre>Параметр │ mini M4   │ Air 15″ M4\n─────────┼───────────┼───────────\nПам’ять  │ 24 ГБ     │ 24 ГБ\nЕкран    │ зовнішній │ 15.3″\nПорти    │ 5×USB-C+  │ 2×USB-C\nБюджет   │ ~899 €    │ ~1 699 €</pre><ul class="notepad-checks"><li>Натиснути «Порівняти з…» для думки GPT-5.2</li></ul>` : ru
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
    items: uk ? [
      { id: 'm1', text: 'Любить ранкові прогулянки до 9:00 і тихі місця без черг', at: now - 14 * MIN, by: 'agent' },
      { id: 'm2', text: 'Заварює світле обсмажування у воронці V60 (база 15 г / 250 мл, 92 °C)', at: now - 1 * DAY, by: 'agent' },
      { id: 'm3', text: 'Робочий стіл із дуба 160×75 см, без RGB-підсвічування, спокійна палітра', at: now - 2 * HOUR, by: 'agent' },
      { id: 'm4', text: 'По четвергах грає у футбол за схемою 4-3-3 у центрі поля', at: now - 3 * DAY, by: 'agent' },
      { id: 'm5', text: 'Віддає перевагу коротким практичним відповідям із живими віджетами замість довгих текстових полотен', at: now - 10 * DAY, by: 'user' },
      { id: 'm6', text: 'Готує реліз незалежного погодного застосунку Kite 1.0', at: now - 11 * DAY, by: 'agent' },
    ] : ru ? [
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
      text: uk ? 'Короткий ранковий брифінг: фокус-вікно, метрики сну та курс BTC' : ru ? 'Короткий утренний брифинг: фокус-окно, метрики сна и курс BTC' : 'Calm morning brief: deep-work window, sleep metrics & BTC',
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
      text: uk ? 'Підсумки тижня: витрати за категоріями та 3 хвости до понеділка' : ru ? 'Итоги недели: траты по категориям и 3 хвоста до понедельника' : 'Weekly wrap-up: category spending & loose ends before Monday',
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
      { id: 't-studio', name: uk ? 'Студія' : ru ? 'Студия' : 'Studio', tone: 'blue' },
      { id: 't-trip', name: uk ? 'Поїздки' : ru ? 'Поездки' : 'Travel', tone: 'orange' },
      { id: 't-life', name: uk ? 'Життя' : ru ? 'Жизнь' : 'Personal', tone: 'green' },
    ],
    items: [
      {
        id: 'cal-1', kind: 'event',
        title: uk ? 'Фокус-вікно: віджет Kite' : ru ? 'Фокус-окно: виджет Kite' : 'Deep work: Kite iOS widget',
        note: uk ? 'До першого дзвінка о 13:00' : ru ? 'До первого звонка в 13:00' : 'Clean block before 13:00 call',
        place: '', date: isoDate(now), time: '09:30', dur: 150, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 15,
        tag: 't-studio', priority: 2, by: 'agent', chat: 'demo-launch', created: now - 2 * DAY, updated: now - 2 * DAY,
      },
      {
        id: 'cal-2', kind: 'event',
        title: uk ? 'Футбол 4-3-3' : ru ? 'Футбол 4-3-3' : 'Thursday football (4-3-3)',
        note: uk ? 'Перевірити пастку на фланзі' : ru ? 'Проверить ловушку на бровке' : 'Test touchline pressing trap',
        place: uk ? 'Поле біля парку' : ru ? 'Поле у парка' : 'Park pitch',
        date: isoDate(now + 1 * DAY), time: '19:30', dur: 90, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 30,
        tag: 't-life', priority: 1, by: 'user', chat: 'demo-pitch', created: now - 4 * DAY, updated: now - 4 * DAY,
      },
      {
        id: 'cal-3', kind: 'event',
        title: uk ? 'Вихідні в Лісабоні' : ru ? 'Выходные в Лиссабоне' : 'Lisbon weekend trip',
        note: uk ? 'Трамвай 28E о 07:15, Fábrica V60' : ru ? 'Трамвай 28E в 07:15, Fábrica V60' : 'Tram 28E at 07:15, Fábrica V60',
        place: 'Lisbon', date: isoDate(now + 3 * DAY), time: '07:15', dur: null, days: 3, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: 60,
        tag: 't-trip', priority: 2, by: 'agent', chat: 'demo-lisbon', created: now - 1 * DAY, updated: now - 1 * DAY,
      },
      {
        id: 'cal-4', kind: 'task',
        title: uk ? 'Замовити Ефіопію Гуджі 250 г' : ru ? 'Заказать Эфиопию Гуджи 250 г' : 'Reorder Ethiopia Guji 250 g',
        note: uk ? 'Світле обсмажування під фільтр' : ru ? 'Светлая обжарка под фильтр' : 'Light filter roast',
        place: '', date: isoDate(now + 1 * DAY), time: null, dur: null, days: null, zone: 'local',
        rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: null,
        tag: 't-life', priority: 0, by: 'agent', chat: 'demo-coffee', created: now - 1 * DAY, updated: now - 1 * DAY,
      },
      {
        id: 'cal-5', kind: 'task',
        title: uk ? 'Збірка TestFlight Kite 1.0' : ru ? 'Сборка TestFlight Kite 1.0' : 'Upload Kite 1.0 TestFlight RC',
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
    match: /lisbon|alfama|tram|sintra|лиссабон|алфам|трамва|синтр|лісабон|сінтр/i,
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
    uk: {
      title: 'Вихідні в Лісабоні',
      thinking: 'Бачу кадр із трамваєм 28E в Алфамі та ваш підпис до фото про ранкове світло без натовпів — збираю погоду, маршрут на 3 дні й бюджет.',
      reply: [
        'Врахував ваш підпис до фото — щоб упіймати **точнісінько таке саме м’яке світло без натовпів біля трамвая 28E**, сідайте на `Martim Moniz` о **07:15** (до 09:30 там уже година в черзі). Нижче погода, маршрут на 3 дні й бюджет на двох:',
        '```widget\n{"kind":"weather","place":"Лісабон","now":{"day":0,"hour":10},"days":[{"name":"П’ятниця","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,25,25,24,23,21,19,18,17,16,16],"cond":"Ясно","wind":"14 км/год"},{"name":"Субота","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Легкий бриз","wind":"19 км/год"},{"name":"Неділя","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Сонячно","wind":"11 км/год"}],"pills":[{"label":"Світанок 07:12","tone":"day"},{"label":"Захід 19:46","tone":"sunset"},{"label":"Океан 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
        '```mermaid\nroute\n  title Спокійні 3 дні в Лісабоні\n  День 1 · Алфама й Байша\n  Трамвай 28E (Martim Moniz) | 07:15 | Порожній вагон до оглядового майданчика Graça\n    пішки | 18 хв | тихі сходи вниз\n  Fábrica Coffee Roasters | 09:10 | Кенія V60 і тепла паштел-де-ната\n    пішки | 22 хв | через площу Шіаду\n  Miradouro da Senhora do Monte | 19:15 | Найм’якше світло на заході сонця\n  День 2 · Річка й кераміка\n  Copenhagen Coffee Lab | 08:30 | Ранковий фільтр у саду Прінсіпі-Реал\n    трамвай 15E | 25 хв | уздовж Тежу\n  MAAT і набережна Белен | 11:00 | Прогулянка біля води без черг\n  День 3 · Океан і Сінтра\n  Сінтра (Quinta da Regaleira) | 08:40 | Перший потяг із Rossio, поки немає автобусів\n    потяг | 40 хв | 28 км\n  Praia da Ursa | 15:30 | Скелі й вітер на заході сонця\n```',
        '```widget\n{"kind":"budget","title":"Бюджет на 3 дні","currency":"EUR","people":2,"items":[{"name":"Готель у Прінсіпі-Реал (2 ночі)","amount":290,"min":160,"max":520,"step":10},{"name":"Кава, сніданки та вечері","amount":210,"min":120,"max":420,"step":10},{"name":"Потяги, трамвай і пором","amount":46,"min":20,"max":110,"step":2},{"name":"Квитки та кераміка додому","amount":74,"min":20,"max":200,"step":5}]}\n```',
      ],
    },
  },

  // 1. Weekend indie project (flagship 3-model live Chat showcase!)
  {
    match: /weekend|pet.?project|indie|app.?idea|brainstorm|стартап|пет.?проект|иде.*приложен|выходн.*проект|мозгов|пет.?проє?кт|іде.*(?:додатк|застосун)|вихідн.*проєкт|мозков/i,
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
    uk: {
      title: 'Ідея пет-проєкту',
      thinking: 'Шукаю компактну й затишну ідею, яку приємно довести до релізу за вихідні.',
      reply: [
        'Зроби **«Кишеньковий журнал чашок»** — тихий офлайн-застосунок для кави, чаю чи вина. Один екран, без реєстрації й серверів.',
        '```mermaid\nwireframe mobile\n  title Pocket Cup Log\n  nav Полиця\n    links Зерно, Картки\n  hero Ефіопія Гуджі · 9.4 ★\n    text Мита · 24 клацання · 92 °C · персик, жасмин, чистий післясмак\n    button Нова чашка\n  cards Дескриптори\n    Фрукти: персик, абрикос\n    Квіти: жасмин\n    Солодкість: світлий мед\n```',
      ],
      variants: {
        claude: {
          thinking: 'Роблю ставку на тактильність і задоволення від щоденного ритуалу.',
          reply: ['**«Журнал чашок»** — офлайн-картки, схожі на паперові бирки обсмажувальників.\n\n- Фото пачки, 3 теги смаку, клацання кавомолки й температура води.\n- Експорт в охайну картинку для друзів в один клік.\n- Чистий `IndexedDB`, без акаунтів — готово до вечора неділі.'],
        },
        gpt: {
          thinking: 'Обираю ідею з коротким зрозумілим щоденним сценарієм.',
          reply: ['**«Прогулянка на 25 хвилин»** — особиста карта тихих лавок, затишних двориків і кав’ярень поруч.\n\n- Обираєш `15 / 25 / 45 хв` — отримуєш спокійне коло від дому й назад.\n- Фільтри: *сонце/тінь*, *тихо*, *є випічка*.\n- Leaflet + OpenStreetMap + експорт добірки в JSON.'],
        },
        deepseek: {
          thinking: 'Шукаю варіант із миттєвою практичною віддачею та нульовою підтримкою.',
          reply: ['**«Чесний лічильник підписок»** — переводить дрібні списання в рік і реальні враження.\n\n- `€12/міс` перетворюється на *«€144/рік · уїкенд біля моря»*.\n- Нагадування за 3 дні вивантажуються в `.ics` для календаря — пуш-сервер не потрібен.\n- Окупається в перший же вечір після запуску.'],
        },
      },
      fuse: {
        thinking: 'Беру паперову естетику Claude, щоденну прогулянку GPT і повну автономність DeepSeek.',
        reply: [
          'Найкраща комбінація на вихідні — **«Кишенькова полиця»**: тихий офлайн-щоденник улюблених чашок *і* спокійних місць, де ви їх пили.',
          '- **Естетика (від Claude):** картки як паперові бирки обсмажувальника — 3 смакові теги, помел, температура та експорт у PNG.\n- **Сценарій (від GPT):** опціональна точка на карті з позначкою *«сонце / тінь / тихо»*.\n- **Простота (від DeepSeek):** 100% локально в `IndexedDB`, без бекенду й підписок, експорт у `.json`.',
          '```widget\n{"kind":"checklist","title":"План на вихідні","items":[{"text":"Сб зранку: екран нового запису та локальне збереження","done":false},{"text":"Сб увечері: картка в стилі паперової бирки","done":false},{"text":"Нд зранку: мітка кав’ярні та експорт у PNG","done":false},{"text":"Нд увечері: викласти на GitHub Pages","done":false}]}\n```',
        ],
      },
    },
  },

  // 2. Mac mini vs MacBook Air (great for Compare with…!)
  {
    match: /mac\s?mini|macbook|laptop|desktop|мак\s?мини|макбук|ноутбук|комп|мак\s?міні|ноутбук/i,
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
    uk: {
      title: 'Mac mini чи MacBook',
      thinking: 'Порівнюю реальну вартість володіння, тишу та частоту поїздок.',
      reply: [
        'Якщо робота майже завжди за столом, **Mac mini M4** дає більше пам’яті та портів майже вдвічі дешевше.',
        '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Тиша, Порти, Ціна/RAM, Мобільність, Стіл\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
      ],
      variants: {
        gpt: {
          thinking: 'Перевіряю сильний аргумент на користь MacBook Air — свобода піти зі столу будь-якої миті.',
          reply: ['**Контраргумент за MacBook Air 15″:** на папері mini вигідніший рівно до першого сонячного ранку, коли захочеться попрацювати в кав’ярні, на балконі чи під час відключення світла.\n\n- Вбудований **«безперебійник» на 15 годин** — робота не пропаде.\n- **Один кабель USB-C** перетворює його на стаціонарник за 2 секунди, а екран ноутбука стає другим дисплеєм.\n- Усе завжди в одному місці — не треба синхронізувати два пристрої.\n\n*Просте правило:* якщо працюєш поза столом бодай **2 рази на місяць**, Air заощаджує купу дрібного тертя.'],
        },
        deepseek: {
          thinking: 'Рахую повну вартість комплекту з урахуванням периферії.',
          reply: ['**Перевірка за грошима:** Mac mini здається дешевшим на €800 лише тоді, коли периферія *вже є*.\n\n- Хороший монітор, клавіатура, миша, камера й мікрофон легко додають **€650–1 000**.\n- Але в тебе **вже стоїть** готовий дубовий стіл із монітором і колонками — отже, mini M4 на 24 ГБ реально заощаджує ~€750.\n- Частину різниці розумно пустити на SSD або тихий хаб.'],
        },
      },
      fuse: {
        thinking: 'З’єдную економіку готового столу й правило частоти поїздок.',
        reply: [
          'Оскільки **монітор, клавіатура й колонки в тебе вже є**, вибір зводиться до одного чесного питання — **як часто ти працюєш не вдома:**',
          '- **≤ 1 разу на місяць → Mac mini M4 (24 ГБ):** заощаджує ~€750, багато портів, батарея не деградує. Для рідкісних поїздок вистачить iPad.\n- **≥ 2 разів на місяць → MacBook Air 15″ (24 ГБ):** один кабель удома + другий екран, 15 годин автономності й єдине робоче середовище без синхронізації.',
        ],
      },
    },
  },

  // 3. Football tactics pitch + player radar
  {
    match: /4-3-3|press|tactic|pitch|football|soccer|basketball|hockey|футбол|прессинг|тактик|баскет|хоккей|педри|игрок|пресинг|хокей|педрі|гравц|гравець/i,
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
    uk: {
      title: 'Інтерактивна тактика',
      thinking: 'Малюю живе поле 4-3-3 із гравцями, яких можна перетягувати, і кроками пресингу.',
      reply: [
        'Гравців можна перетягувати просто по полю, а кнопка **Play** покроково покаже, як зачиняється фланг:',
        '```widget\n{"kind":"pitch","title":"Пресинг 4-3-3 на фланзі","meta":"Можна рухати гравців","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Пастка","say":"Віддаємо перевід на правого захисника й зачиняємо фланг.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"ЦЗ грає у фланг; вінгер перекриває лінію.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"Форвард дугою відрізає повернення м’яча в центр.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
        '```widget\n{"kind":"players","title":"Порівняння півзахисників","meta":"Радар навичок","players":[{"name":"Педрі","meta":"Барселона · ЦП","rating":89,"stats":{"Швидкість":79,"Удар":73,"Пас":89,"Дриблінг":91,"Відбір":72,"Фізика":74}},{"name":"Вітінья","meta":"ПСЖ · ЦП","rating":88,"stats":{"Швидкість":80,"Удар":79,"Пас":87,"Дриблінг":89,"Відбір":77,"Фізика":73}}]}\n```',
      ],
    },
  },

  // 4. Interactive step-by-step code tracer
  {
    match: /code|python|loop|pointer|trace|binary|algorithm|rust|код|цикл|шаг|память|питон|алгоритм|трассир|крок|пам.ят|пітон|трасув/i,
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
    uk: {
      title: 'Трасування коду',
      thinking: 'Збираю короткий розбір пошуку максимуму з комірками пам’яті та міні-питанням.',
      reply: [
        'Клікай по кроках або тисни **Play** — видно кожну змінну, перевірку умови та міні-питання всередині:',
        '```widget\n{"kind":"code","lang":"python","title":"Пошук максимуму","idea":"Тримаємо найкращий результат і оновлюємо його лише тоді, коли знаходимо більший.","code":["peaks = [12, 29, 18, 34]","best = peaks[0]","for h in peaks[1:]:","    if h > best:","        best = h","print(best)"],"steps":[{"line":1,"read":"зберігаємо 4 висоти","say":"Список лежить у пам’яті.","set":{"peaks":[12,29,18,34]}},{"line":2,"read":"best починається з 12","say":"Беремо перший елемент за стартовий рекорд.","set":{"best":12},"at":{"peaks":0}},{"line":3,"read":"беремо h = 29","say":"Дивимося наступний елемент.","set":{"h":29},"at":{"peaks":1}},{"line":4,"read":"29 > 12?","calc":["29 > 12","True"],"say":"Так — рекорд побито!"},{"line":5,"read":"best стає 29","say":"12 іде, зберігаємо 29.","set":{"best":29}},{"line":3,"read":"беремо h = 18","say":"Рухаємося до індексу 2.","set":{"h":18},"at":{"peaks":2}},{"line":4,"read":"18 > 29?","calc":["18 > 29","False"],"say":"Ні — пропускаємо присвоєння.","ask":{"q":"Що станеться з best при h = 18?","options":[{"t":"Замінюється на 18","ok":false,"why":"18 менше за 29, умова if хибна."},{"t":"Залишиться 29","ok":true,"why":"Точно! Перезаписуємо лише строго більшим числом."}]}},{"line":3,"read":"беремо h = 34","say":"Останній елемент.","set":{"h":34},"at":{"peaks":3}},{"line":5,"read":"best стає 34","calc":["34 > 29","True"],"say":"Новий максимум знайдено!","set":{"best":34}},{"line":6,"read":"друкуємо best","say":"Виводимо 34.","out":"34"}]}\n```',
      ],
    },
  },

  // 5. Animated email / message rewrite widget
  {
    match: /email|mail|rewrite|decline|polite|letter|reply|tone|письм|отказ|перепиш|вежлив|сообщен|тон|текст|лист|відмов|ввічлив|чемн|повідомлен/i,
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
    uk: {
      title: 'Переписати повідомлення',
      thinking: 'Пишу живий варіант і три відтінки тону для анімованої картки.',
      reply: [
        'Спробуй перемкнути кнопки тону під текстом — картка гарно перепише фрази та скопіює готовий варіант:',
        '```widget\n{"kind":"text","title":"Перенести зустріч за кавою","meta":"3 відтінки тону","text":"Привіт, Сашо!\\n\\nРанком прилетіла термінова задача — давай перенесемо нашу каву з сьогоднішнього дня на четвер о 10:00? Перший фільтр за мною.","variants":[{"label":"Природніше","text":"Привіт, Сашо!\\n\\nУ мене ранок трохи поїхав через термінову штуку — реально пересунути каву на четвер о 10:00? Перший V60 за мною!"},{"label":"Коротше","text":"Привіт, Сашо! Терміновий завал зранку — перенесемо каву на четвер о 10:00? Пригощаю."},{"label":"Тепліше","text":"Привіт, Сашо!\\n\\nДуже хотів сьогодні спокійно побачитися, але несподівано прилетіла термінова задача. Вийде перенести каву на четвер о 10:00? З радістю пригощу тебе першою воронкою як компенсацією!"}]}\n```',
      ],
    },
  },

  // 6. Weather + World clocks
  {
    match: /weather|forecast|tokyo|kyoto|london|time.?zone|clock|погод|прогноз|токио|киото|лондон|часов|пояс|токіо|кіото|годинник/i,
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
    uk: {
      title: 'Погода в Кіото та пояси',
      thinking: 'Збираю погодинний прогноз і повзунок світового часу.',
      reply: [
        'Проведи по стовпчиках прогнозу та посунь повзунок годин — одразу видно, де в команди нормальний ранок:',
        '```widget\n{"kind":"weather","place":"Кіото","now":{"day":0,"hour":13},"days":[{"name":"Сьогодні","hours":[11,10,10,9,9,10,11,13,15,17,19,20,21,22,22,21,20,18,16,15,14,13,12,11],"cond":"Ясно","wind":"9 км/год"},{"name":"Завтра","hours":[10,10,9,9,9,9,11,12,14,16,17,18,18,19,18,17,16,15,14,13,12,12,11,11],"cond":"Тихий дощ","wind":"12 км/год"}],"pills":[{"label":"Світанок 06:18","tone":"day"},{"label":"Захід 17:42","tone":"sunset"},{"label":"Дощик завтра","tone":"rain"}],"source":"Open-Meteo.com"}\n```',
        '```widget\n{"kind":"clocks","title":"Порівняти час (±12 год)","cities":[{"name":"Лісабон","tz":"Europe/Lisbon"},{"name":"Берлін","tz":"Europe/Berlin"},{"name":"Нью-Йорк","tz":"America/New_York"},{"name":"Кіото","tz":"Asia/Tokyo"}]}\n```',
      ],
    },
  },

  // 7. Split dinner bill + fun poll
  {
    match: /split|bill|tip|dinner|friday|movie|pizza|poll|vote|раздел.*сч|сч[её]т.*ужин|чаев|ужин|пицц|опрос|голос|кино|поділ.*рахун|розділ.*рахун|рахун.*вечер|чайов|вечер|піц|опитув|кіно/i,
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
    uk: {
      title: 'Розділити рахунок і вибір кіно',
      thinking: 'Додаю калькулятор рахунку з чайовими та швидке опитування на вечір.',
      reply: [
        'Без усного рахунку наприкінці вечері — покрути кількість людей і чайові, а заразом проголосуйте за фільм:',
        '```widget\n{"kind":"split","title":"П’ятнична піца й вино","total":148,"currency":"EUR","people":5,"tip":12,"tips":[0,10,12,15,20]}\n```',
        '```widget\n{"kind":"poll","question":"Що дивимося після вечері?","options":[{"text":"Дістати ножі","note":"затишний детектив","votes":4},{"text":"Минулі життя","note":"тихе гарне кіно","votes":3},{"text":"Класика Ghibli","note":"Порко Россо або Кікі","votes":2}]}\n```',
      ],
    },
  },

  // 8. Timer + Coffee / Pasta recipe
  {
    match: /timer|coffee|espresso|v60|pasta|egg|brew|cook|ramen|recipe|таймер|кофе|эспрессо|воронк|паст|яйц|рецепт|завар|рамен|кав|еспрес/i,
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
    uk: {
      title: 'Таймер і рецепт',
      thinking: 'Ставлю живий таймер і масштабований рецепт.',
      reply: [
        'Натисни **Старт** — таймер цокає у фоні, навіть якщо переключитися на інший чат:',
        '```widget\n{"kind":"timer","label":"Качо-е-пепе (аль денте)","seconds":480}\n```',
        '```widget\n{"kind":"recipe","title":"Качо-е-пепе без вершків","meta":"15 хв · 3 інгредієнти","servings":2,"ingredients":[{"name":"Спагеті або тоннареллі","amount":220,"unit":"г"},{"name":"Пекоріно Романо дрібно","amount":85,"unit":"г"},{"name":"Свіжомелений чорний перець","amount":2,"unit":"ч. л."},{"name":"Крохмалиста вода від пасти","amount":140,"unit":"мл"}]}\n```',
      ],
    },
  },

  // 9. Candlestick + Market sparkline
  {
    match: /bitcoin|btc|candle|stock|market|crypto|price|биткоин|свеч|рынок|крипт|акци|курс|график|біткоїн|свіч|ринок|акці|графік/i,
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
    uk: {
      title: 'Біткоїн · свічки та тренд',
      thinking: 'Будую свічковий графік із ковзною середньою та інтерактивну картку курсу.',
      reply: [
        'Наведи на будь-яку свічку, щоб побачити OHLC і обсяг, а на картці перемикай `1D / 1W / 1M`:',
        '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91200,91680,91420,92250,92940,92600,93480,94280],"1W":[86400,87900,89100,88600,90900,92400,94280],"1M":[78200,80400,79900,83500,85800,88900,91200,94280]},"source":"Демо-дані"}\n```',
        '```mermaid\ncandlestick\n  title BTC/USD · Денні свічки\n  ma 5\n  2026-11-24, 86400, 88200, 85900, 87900, 1420\n  2026-11-25, 87900, 89500, 87200, 89100, 1680\n  2026-11-26, 89100, 89800, 87800, 88600, 1190\n  2026-11-27, 88600, 91300, 88400, 90900, 1890\n  2026-11-28, 90900, 91900, 89900, 90400, 1340\n  2026-11-29, 90400, 92600, 90100, 92400, 1760\n  2026-11-30, 92400, 93100, 91200, 91800, 1280\n  2026-12-01, 91800, 93900, 91600, 93500, 1940\n  2026-12-02, 93500, 94700, 92900, 94280, 2110\n```',
      ],
    },
  },

  // 10. Mortgage / Loan calculator
  {
    match: /mortgage|loan|credit|interest|ипотек|кредит|ставк|плат[её]ж|іпотек|платіж/i,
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
    uk: {
      title: 'Калькулятор іпотеки',
      thinking: 'Роблю живий калькулятор із повзунками суми, терміну та ставки.',
      reply: [
        'Посунь **термін** і **ставку** — скорочення терміну всього на 5 років відчутно зменшує підсумкову переплату:',
        '```widget\n{"kind":"loan","title":"Іпотека · розрахунок","currency":"EUR","amount":240000,"years":20,"rate":3.8,"min":80000,"max":600000,"step":5000,"maxYears":30,"maxRate":12}\n```',
      ],
    },
  },

  // 11. Sankey money flow + Spending
  {
    match: /sankey|money.?flow|budget|spend|salary|waterfall|расход|бюджет|зарплат|деньг|поток|санки|витрат|гроші|грошей|потік|санкі/i,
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
    uk: {
      title: 'Куди йде місяць',
      thinking: 'Малюю потік доходів і витрат діаграмою Sankey.',
      reply: [
        'Коли гроші видно як потоки, зайві витрати помітні з першого погляду — швидше за будь-яку таблицю:',
        '```mermaid\nsankey-beta\nЗарплата,База,2100\nЗарплата,Заощадження,1250\nЗарплата,Радощі,850\nПет-проєкт,Заощадження,480\nПет-проєкт,Радощі,220\nБаза,Оренда,1280\nБаза,Їжа,540\nБаза,Рахунки,280\nЗаощадження,Індексний ETF,1200\nЗаощадження,Подушка,530\nРадощі,Поїздки,620\nРадощі,Кава й вечері,450\n```',
      ],
    },
  },

  // 12. Flight tracker
  {
    match: /flight|plane|airport|gate|board|рейс|самол[её]т|вылет|аэропорт|пол[её]т|літак|виліт|аеропорт|політ/i,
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
    uk: {
      title: 'Статус рейсу TP 571',
      thinking: 'Оформлюю картку польоту з прогресом і виходом.',
      reply: [
        'Рейс іде точно за розкладом — у Лісабоні чекають м’які +22 °C і сонце:',
        '```widget\n{"kind":"flight","airline":"TAP Air Portugal","number":"TP 571","from":{"code":"FRA","city":"Франкфурт","time":"09:15"},"to":{"code":"LIS","city":"Лісабон","time":"11:25"},"status":"У повітрі · вчасно","state":"air","progress":0.64,"gate":"A24","terminal":"T1","baggage":"Стрічка 7","note":"До посадки 1 год 08 хв, без турбулентності"}\n```',
      ],
    },
  },

  // 13. Workout + rest timer
  {
    match: /workout|gym|exercise|train|push|squat|тренировк|зал|подход|отжиман|присед|спорт|тренуван|підхід|віджиман|присід/i,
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
    uk: {
      title: 'Тренування на 35 хвилин',
      thinking: 'Роблю інтерактивну картку з кружечками підходів і таймером відпочинку.',
      reply: [
        'Познач кружечки після кожного підходу — **таймер відпочинку на 75 секунд** запуститься сам:',
        '```widget\n{"kind":"workout","title":"Спокійна силова · 35 хв","rest":75,"exercises":[{"name":"Присід із гирею біля грудей","sets":3,"reps":"10","weight":"16 кг"},{"name":"Тяга в нахилі / на кільцях","sets":3,"reps":"12","weight":"власна вага"},{"name":"Жим гирі вгору","sets":3,"reps":"8 / рука","weight":"12 кг"},{"name":"Вис на турніку","sets":2,"reps":"45 с","weight":"власна вага"}]}\n```',
      ],
    },
  },

  // 14. Project folder drawing + build widget
  {
    match: /folder|files|repo|tree|directory|папк|файл|структур|репозитор|диск|(?:^|\s)тек[аиуі]/i,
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
    uk: {
      title: 'Тека проєкту',
      thinking: 'Показую дерево проєкту карткою файлів замість ASCII-схеми.',
      reply: [
        'На будь-який рядок можна натиснути, щоб скопіювати шлях — охайно й без ASCII-дерев:',
        '```mermaid\nfiles\n  title kite-app\n  path ~/Code/kite-app\n  src/ | 9 файлів | сьогодні 11:20\n    forecast.ts | 14.2 KB | сьогодні 11:20\n    rain-curve.tsx | 9.8 KB | сьогодні 10:42\n    palette.css | 4.1 KB | вчора\n  assets/ | 18 файлів | 2 дні тому\n    icon-1024.png | 412 KB | 2 дні тому\n  package.json | 1.3 KB | 5 днів тому\n  README.md | 2.8 KB | вчора\n```',
      ],
    },
  },

  // 15. Wireframe website/app mockup
  {
    match: /wireframe|mockup|landing|screen|layout|ui|макет|лендинг|вайрфрейм|экран|интерфейс|екран|інтерфейс/i,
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
    uk: {
      title: 'Макет пекарні',
      thinking: 'Накидаю теплий макет сайту районної пекарні на заквасці.',
      reply: [
        'Ось спокійний, чистий макет сторінки — готовий за пару секунд:',
        '```mermaid\nwireframe\n  title Пекарня «Скоринка і Сіль»\n  nav Скоринка і Сіль\n    links Хліб, Години, Передзамовлення\n    button Випічка дня\n  hero Теплий хліб до 07:30\n    text Ремісничі буханки тривалої ферментації, булочки з кардамоном і світла фільтрова кава.\n    button Відкласти буханку\n    image\n  features Сьогодні з печі\n    Тартин: 36 годин холодного вистоювання · 5.50 €\n    Вузлик із кардамоном: топлене масло · 3.80 €\n    Ранковий фільтр: мита Ефіопія V60 · 3.50 €\n  footer Скоринка і Сіль\n    links Вт–Нд 07:30–16:00, Контакти\n```',
      ],
    },
  },

  // 16. Bookkeeping invoice check
  {
    match: /invoice|vat|tax|bookkeep|reconcil|инвойс|налог|ндс|сверк|бухгалт|акт|інвойс|податк|пдв|звір|бухгалт/i,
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
    uk: {
      title: 'Перевірка рахунку',
      thinking: 'Перераховую кожен рядок і ПДВ — OpenGhost звіряє математику сам.',
      reply: [
        'В OpenGhost є **10 бухгалтерських схем** з автоматичною перевіркою всіх сум і податків:',
        '```mermaid\ninvoice\n  title Рахунок за листопад\n  currency EUR\n  locale en-US\n  number INV-2026-112 | 2026-11-30\n  from Atelier Kite | EU 408192\n  to Moss Audio | NL 84910221\n  period 11/2026\n  due 2026-12-15\n  status not verified\n  Полірування UI та віджети | 14 | 90 | 1260\n  Аудит Safari та правки | 8 | 90 | 720\n  tax VAT 21% | 415.80\n  total 2395.80\n  payable 2395.80\n```',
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
  uk: {
    title: 'Відповідь у демо',
    thinking: 'Демо на сайті працює повністю локально без API-ключів — підкажу пару найживіших сценаріїв.',
    reply: [
      'Це живе демо працює **просто в браузері** на заготовлених відповідях — без ключів і серверів. Загляньте в закріплені чати з фото, **Нотатки** ліворуч угорі, **Рутини** або перемкніться в режим **Chat**, щоб порівняти 3 моделі поруч!',
      '```widget\n{"kind":"poll","question":"Що перевірити просто зараз?","options":[{"text":"Тактика футболу 4-3-3","note":"поле з живими гравцями + радар"},{"text":"Код Python крок за кроком","note":"пам’ять + міні-питання всередині"},{"text":"Переписати лист","note":"плавна зміна 3 відтінків тону"},{"text":"Розділити рахунок за вечерю","note":"чайові + голосування за кіно"}],"actions":[{"label":"Поле 4-3-3","say":"Покажи пресинг 4-3-3 у футболі"},{"label":"Код крок за кроком","say":"Розбери цикл Python крок за кроком"},{"label":"Рахунок за вечерю","say":"Поділи рахунок за вечерю на 5 осіб"}]}\n```',
    ],
    variants: {
      gpt: {
        thinking: 'Підказую найкращі запити для порівняння та об’єднання моделей.',
        reply: ['У демо спробуй запитати **«ідея пет-проєкту на вихідні»**, **«Mac mini чи MacBook»** або **«перепиши лист»** — усі 3 моделі відповідять по-різному, а кнопка **«Зібрати найкраще»** зведе їх в одну цільну відповідь.'],
      },
      deepseek: {
        thinking: 'Нагадую про нотатки, рутини та календар у бічній панелі.',
        reply: ['Обов’язково відкрий **Нотатки** ліворуч угорі в будь-якому з готових чатів — там таблиці, теги та живі чек-листи, які агент веде сам. А вгорі лівої панелі працюють **Календар** і **Рутини**!'],
      },
    },
  },
};

// ---- Opening intro: "How is AI trained?" (drawings + a code widget), then a photo of an RTX 5090 with a note ----
// GPU figures from nvidia.com (RTX 5090 page and the 50 series compare table); model sizes from ollama.com/library.
const fence = (lang, body) => '```' + lang + '\n' + String(body).trim().split('\n').map(line => line.replace(/^ {4}/, '')).join('\n') + '\n```';
const widget = data => '```widget\n' + JSON.stringify(data) + '\n```';

const trainCode = (lang, words) => ({
  kind: 'code',
  lang: 'python',
  title: words.title,
  idea: words.idea,
  code: [
    `x, y = 3, 6        # ${words.c1}`,
    `w, lr = 0.0, 0.05  # ${words.c2}`,
    '',
    'for step in range(2):',
    `    guess = w * x         # ${words.c5}`,
    `    err = guess - y       # ${words.c6}`,
    `    w = w - lr * err * x  # ${words.c7}`,
    '    print(step, round(w, 1))',
  ],
  steps: [
    { line: 1, read: words.r1, say: words.s1, set: { x: 3, y: 6 } },
    { line: 2, read: words.r2, say: words.s2, set: { w: 0, lr: 0.05 } },
    { line: 4, read: words.r3, say: words.s3, set: { step: 0 } },
    { line: 5, read: words.r4, calc: ['w * x', '0.0 * 3', '0.0'], say: words.s4, set: { guess: 0 } },
    { line: 6, read: words.r5, calc: ['guess - y', '0.0 - 6', '-6.0'], say: words.s5, set: { err: -6 } },
    { line: 7, read: words.r6, calc: ['w - lr * err * x', '0.0 - 0.05 * -6.0 * 3', '0.9'], say: words.s6, set: { w: 0.9 },
      ask: { q: words.q, options: [{ t: words.up, ok: true, why: words.upWhy }, { t: words.down, ok: false, why: words.downWhy }, { t: words.stay, ok: false, why: words.stayWhy }] } },
    { line: 8, read: words.r7, say: words.s7, out: '0 0.9' },
    { line: 4, read: words.r8, say: words.s8, set: { step: 1 } },
    { line: 5, read: words.r4, calc: ['w * x', '0.9 * 3', '2.7'], say: words.s9, set: { guess: 2.7 } },
    { line: 6, read: words.r5, calc: ['guess - y', '2.7 - 6', '-3.3'], say: words.s10, set: { err: -3.3 } },
    { line: 7, read: words.r6, calc: ['w - lr * err * x', '0.9 - 0.05 * -3.3 * 3', '1.395'], say: words.s11, set: { w: 1.395 } },
    { line: 8, read: words.r7, say: words.s12, out: '1 1.4' },
  ],
});

const CODE_WORDS = {
  en: {
    title: 'One weight learns to double', idea: 'Training is a loop: guess, measure the error, nudge the weight against it.',
    c1: 'input 3, answer 6', c2: 'weight, step size', c5: 'guess', c6: 'the error', c7: 'nudge the weight',
    r1: 'x gets 3, y gets 6', r2: 'w gets 0.0, lr gets 0.05', r3: 'step gets 0', r4: 'guess gets w times x', r5: 'err gets guess minus y', r6: 'w gets w minus lr × err × x', r7: 'print step and w', r8: 'step gets 1',
    s1: 'One training example: for 3 the right answer is 6, so the rule to learn is ×2.',
    s2: 'The weight w starts empty. lr is the learning rate: how big each correction is.',
    s3: 'First pass of training.',
    s4: 'With w = 0 the model answers 0, far from 6.',
    s5: 'The error is −6: the answer is 6 too small.',
    s6: 'Minus a negative error pushes the weight up: w becomes 0.9.',
    s7: 'End of the first pass: w = 0.9.',
    s8: 'Second pass, same example.',
    s9: 'Better already: 2.7 instead of 0.',
    s10: 'The error shrank from −6 to −3.3.',
    s11: 'The step is smaller now because the error is smaller: w = 1.395.',
    s12: 'Each pass brings w closer to 2. Real training does exactly this, with billions of weights and examples.',
    q: 'The error is −6. Where does the weight go?', up: 'Up', down: 'Down', stay: 'It stays',
    upWhy: 'The model answered too little, so the step goes against the error: w grows.',
    downWhy: 'That would make the answer even smaller. The step always goes against the error.',
    stayWhy: 'The weight stays only when the error is 0.',
  },
  ru: {
    title: 'Один вес учится умножать на 2', idea: 'Обучение — это цикл: угадать, измерить ошибку, сдвинуть вес против неё.',
    c1: 'вход 3, ответ 6', c2: 'вес и размер шага', c5: 'угадать', c6: 'ошибка', c7: 'подправить вес',
    r1: 'x получает 3, y получает 6', r2: 'w получает 0.0, lr получает 0.05', r3: 'step получает 0', r4: 'guess получает w умножить на x', r5: 'err получает guess минус y', r6: 'w получает w минус lr × err × x', r7: 'печатаем step и w', r8: 'step получает 1',
    s1: 'Один обучающий пример: для 3 верный ответ 6, то есть выучить надо умножение на 2.',
    s2: 'Вес w пока пустой. lr — скорость обучения: насколько большой каждый шаг исправления.',
    s3: 'Первый проход обучения.',
    s4: 'При w = 0 модель отвечает 0 — далеко от 6.',
    s5: 'Ошибка −6: ответ на 6 меньше нужного.',
    s6: 'Минус на отрицательную ошибку толкает вес вверх: w становится 0.9.',
    s7: 'Конец первого прохода: w = 0.9.',
    s8: 'Второй проход, тот же пример.',
    s9: 'Уже лучше: 2.7 вместо 0.',
    s10: 'Ошибка уменьшилась с −6 до −3.3.',
    s11: 'Шаг теперь меньше, потому что меньше ошибка: w = 1.395.',
    s12: 'Каждый проход приближает w к 2. Настоящее обучение делает то же самое, только с миллиардами весов и примеров.',
    q: 'Ошибка −6. Куда пойдёт вес?', up: 'Вверх', down: 'Вниз', stay: 'Останется',
    upWhy: 'Модель ответила слишком мало, поэтому шаг идёт против ошибки: w растёт.',
    downWhy: 'Тогда ответ стал бы ещё меньше. Шаг всегда идёт против ошибки.',
    stayWhy: 'Вес стоит на месте, только когда ошибка равна 0.',
  },
  uk: {
    title: 'Одна вага вчиться множити на 2', idea: 'Навчання — це цикл: вгадати, виміряти помилку, зсунути вагу проти неї.',
    c1: 'вхід 3, відповідь 6', c2: 'вага й розмір кроку', c5: 'вгадати', c6: 'помилка', c7: 'підправити вагу',
    r1: 'x отримує 3, y отримує 6', r2: 'w отримує 0.0, lr отримує 0.05', r3: 'step отримує 0', r4: 'guess отримує w помножене на x', r5: 'err отримує guess мінус y', r6: 'w отримує w мінус lr × err × x', r7: 'друкуємо step і w', r8: 'step отримує 1',
    s1: 'Один навчальний приклад: для 3 правильна відповідь 6, тобто треба навчитися множити на 2.',
    s2: 'Вага w поки порожня. lr — швидкість навчання: наскільки великий кожен крок виправлення.',
    s3: 'Перший прохід навчання.',
    s4: 'При w = 0 модель відповідає 0 — далеко від 6.',
    s5: 'Помилка −6: відповідь на 6 менша, ніж треба.',
    s6: 'Мінус на від’ємну помилку штовхає вагу вгору: w стає 0.9.',
    s7: 'Кінець першого проходу: w = 0.9.',
    s8: 'Другий прохід, той самий приклад.',
    s9: 'Уже краще: 2.7 замість 0.',
    s10: 'Помилка зменшилася з −6 до −3.3.',
    s11: 'Крок тепер менший, бо менша й помилка: w = 1.395.',
    s12: 'Кожен прохід наближає w до 2. Справжнє навчання робить те саме, тільки з мільярдами ваг і прикладів.',
    q: 'Помилка −6. Куди піде вага?', up: 'Угору', down: 'Униз', stay: 'Залишиться',
    upWhy: 'Модель відповіла замало, тож крок іде проти помилки: w зростає.',
    downWhy: 'Тоді відповідь стала б ще меншою. Крок завжди йде проти помилки.',
    stayWhy: 'Вага стоїть на місці лише тоді, коли помилка дорівнює 0.',
  },
};

const INTRO = [
  {
    intro: 'train',
    match: /how\b.*\b(ai|llm|models?|neural)\b.*\b(train|taught|learn)|\b(ai|llm)\b.*\btrain|как (обучают|учат)|обучени[ея] (ии|нейросет|модел)|як (навчають|вчать)|навчанн[яі] (ші|нейромереж|модел)/i,
    en: {
      title: 'How AI is trained',
      thinking: 'Laying out the whole path from raw text to an assistant, then one training step up close.',
      reply: [
        'In short: a model first reads a huge amount of text and learns to **guess the next word**. Then it is taught on example dialogues, and in the end people and checks show it **which answers are better**. The whole path:',
        fence('mermaid', `
    flowchart LR
      subgraph D["Data"]
        A["**Collect text**<br/>books, code, web pages"] --> B["**Clean it**<br/>duplicates, spam and personal data out"]
      end
      subgraph P["Pre-training"]
        C["**Guess the next word**<br/>trillions of tokens, thousands of GPUs"]
      end
      subgraph T["Teaching it to help"]
        E["**Fine-tuning**<br/>example dialogues written by people"] --> F["**Feedback**<br/>people compare answers"]
      end
      B --> C
      C --> E
      F --> G["**Checks**<br/>tests and safety"]
      G --> H["**Release**"]`),
        'It all starts with data, and most of what is collected is thrown away:',
        fence('mermaid', `
    funnel
      title Data filtering (illustrative, per 100 pages collected)
      Collected | 100
      No duplicates | 45
      Good quality | 18
      No spam or personal data | 15
      In the final mix | 12`),
        'Pre-training is one simple step repeated millions of times:',
        fence('mermaid', `
    flowchart LR
      A["**Batch of text**<br/>“The cat sat on the …”"] --> B["**Guess**<br/>mat 61% · sofa 22% · roof 9%"]
      B --> C["**Error (loss)**<br/>right word: mat → 0.49"]
      C --> D["**Gradients**<br/>which weights pulled the wrong way"]
      D --> E["**Update the weights**<br/>each moves a tiny step"]
      E -->|next batch| A`),
        'Here is that step in code. Go through it and guess where the weight goes:',
        widget(trainCode('en', CODE_WORDS.en)),
        'The main knob is how far to move the weights. Too far and training blows up, too little and it stalls:',
        fence('mermaid', `
    xychart-beta
      title Error during training
      x-axis ["0", "1k", "2k", "4k", "8k", "16k", "32k"]
      y-axis "Loss" 0 --> 8
      line "Step just right" [7.8, 5.1, 4.0, 3.3, 2.8, 2.5, 2.3]
      line "Step too large" [7.8, 4.4, 3.9, 6.8, 7.6, 7.8, 7.9]
      line "Step too small" [7.8, 7.4, 7.1, 6.8, 6.5, 6.2, 6.0]
      mark "Blow-up" 4k`),
        'A model that only guesses words is not an assistant yet. It is taught on dialogues, then with feedback:',
        fence('mermaid', `
    sequenceDiagram
      participant P as Person
      participant M as Model
      participant R as Reward model
      M->>P: Two answers to one question
      P->>R: Answer A is better than B
      Note over R: learns what people prefer
      M->>R: A new answer
      R-->>M: Score 0.82
      Note over M: weights shift toward higher scores`),
        'And how we got here:',
        fence('mermaid', `
    timeline
      title From an idea to assistants
      2017 : Transformer : the paper “Attention Is All You Need”
      2018 : GPT and BERT : pre-training on raw text
      2020 : GPT-3 : 175 billion parameters
      2022 : ChatGPT : training with human feedback
      2023 : Open models : Llama runs at home
      2024–25 : Reasoning models : o1 and DeepSeek-R1 learned to think before answering`),
        'Want to go deeper into one stage: data, the training step or feedback?',
      ],
    },
    ru: {
      title: 'Как обучают ИИ',
      thinking: 'Показываю весь путь от сырого текста до ассистента, а потом один шаг обучения крупным планом.',
      reply: [
        'Коротко: модель сначала читает огромный объём текста и учится **угадывать следующее слово**. Потом её доучивают на примерах диалогов, а в конце люди и проверки показывают ей, **какие ответы лучше**. Весь путь целиком:',
        fence('mermaid', `
    flowchart LR
      subgraph D["Данные"]
        A["**Собрать текст**<br/>книги, код, страницы сайтов"] --> B["**Почистить**<br/>убрать дубли, спам и личные данные"]
      end
      subgraph P["Предобучение"]
        C["**Угадывать следующее слово**<br/>триллионы токенов, тысячи GPU"]
      end
      subgraph T["Учим помогать"]
        E["**Дообучение**<br/>примеры диалогов от людей"] --> F["**Обратная связь**<br/>люди сравнивают ответы"]
      end
      B --> C
      C --> E
      F --> G["**Проверки**<br/>тесты и безопасность"]
      G --> H["**Релиз**"]`),
        'Всё начинается с данных, и большую часть собранного выбрасывают:',
        fence('mermaid', `
    funnel
      title Отбор данных (условно, из 100 собранных страниц)
      Собрано | 100
      Без дублей | 45
      Хорошее качество | 18
      Без спама и личных данных | 15
      В итоговой смеси | 12`),
        'Предобучение — это один простой шаг, повторённый миллионы раз:',
        fence('mermaid', `
    flowchart LR
      A["**Пакет текста**<br/>«Кот сел на …»"] --> B["**Угадать**<br/>коврик 61% · диван 22% · крышу 9%"]
      B --> C["**Ошибка (loss)**<br/>верно «коврик» → 0.49"]
      C --> D["**Градиенты**<br/>какие веса тянули не туда"]
      D --> E["**Обновить веса**<br/>каждый сдвигается чуть-чуть"]
      E -->|следующий пакет| A`),
        'Вот этот шаг в коде. Пройдите его по шагам и угадайте, куда пойдёт вес:',
        widget(trainCode('ru', CODE_WORDS.ru)),
        'Главная ручка — насколько сильно двигать веса. Слишком сильно — обучение «взрывается», слишком слабо — стоит на месте:',
        fence('mermaid', `
    xychart-beta
      title Ошибка во время обучения
      x-axis ["0", "1k", "2k", "4k", "8k", "16k", "32k"]
      y-axis "Loss" 0 --> 8
      line "Шаг в самый раз" [7.8, 5.1, 4.0, 3.3, 2.8, 2.5, 2.3]
      line "Шаг слишком большой" [7.8, 4.4, 3.9, 6.8, 7.6, 7.8, 7.9]
      line "Шаг слишком маленький" [7.8, 7.4, 7.1, 6.8, 6.5, 6.2, 6.0]
      mark "Взрыв" 4k`),
        'Модель, которая только угадывает слова, — ещё не ассистент. Её учат на диалогах, а потом на обратной связи:',
        fence('mermaid', `
    sequenceDiagram
      participant P as Человек
      participant M as Модель
      participant R as Оценщик
      M->>P: Два ответа на один вопрос
      P->>R: Ответ А лучше, чем Б
      Note over R: учится понимать, что нравится людям
      M->>R: Новый ответ
      R-->>M: Оценка 0.82
      Note over M: веса сдвигаются к ответам с высокой оценкой`),
        'И как к этому пришли:',
        fence('mermaid', `
    timeline
      title От идеи до ассистентов
      2017 : Трансформер : статья «Attention Is All You Need»
      2018 : GPT и BERT : предобучение на сыром тексте
      2020 : GPT-3 : 175 млрд параметров
      2022 : ChatGPT : обучение с обратной связью от людей
      2023 : Открытые модели : Llama запускается дома
      2024–25 : Рассуждающие модели : o1 и DeepSeek-R1 научились думать перед ответом`),
        'Рассказать подробнее про один этап — данные, шаг обучения или обратную связь?',
      ],
    },
    uk: {
      title: 'Як навчають ШІ',
      thinking: 'Показую весь шлях від сирого тексту до асистента, а потім один крок навчання крупним планом.',
      reply: [
        'Коротко: модель спершу читає величезний обсяг тексту й вчиться **вгадувати наступне слово**. Потім її донавчають на прикладах діалогів, а наприкінці люди й перевірки показують їй, **які відповіді кращі**. Увесь шлях цілком:',
        fence('mermaid', `
    flowchart LR
      subgraph D["Дані"]
        A["**Зібрати текст**<br/>книжки, код, сторінки сайтів"] --> B["**Почистити**<br/>прибрати дублікати, спам і особисті дані"]
      end
      subgraph P["Попереднє навчання"]
        C["**Вгадувати наступне слово**<br/>трильйони токенів, тисячі GPU"]
      end
      subgraph T["Вчимо допомагати"]
        E["**Донавчання**<br/>приклади діалогів від людей"] --> F["**Зворотний зв’язок**<br/>люди порівнюють відповіді"]
      end
      B --> C
      C --> E
      F --> G["**Перевірки**<br/>тести й безпека"]
      G --> H["**Реліз**"]`),
        'Усе починається з даних, і більшу частину зібраного викидають:',
        fence('mermaid', `
    funnel
      title Відбір даних (умовно, зі 100 зібраних сторінок)
      Зібрано | 100
      Без дублікатів | 45
      Добра якість | 18
      Без спаму й особистих даних | 15
      У підсумковій суміші | 12`),
        'Попереднє навчання — це один простий крок, повторений мільйони разів:',
        fence('mermaid', `
    flowchart LR
      A["**Пакет тексту**<br/>«Кіт сів на …»"] --> B["**Вгадати**<br/>килимок 61% · диван 22% · дах 9%"]
      B --> C["**Помилка (loss)**<br/>правильно «килимок» → 0.49"]
      C --> D["**Градієнти**<br/>які ваги тягнули не туди"]
      D --> E["**Оновити ваги**<br/>кожна зсувається трішки"]
      E -->|наступний пакет| A`),
        'Ось цей крок у коді. Пройдіть його по кроках і вгадайте, куди піде вага:',
        widget(trainCode('uk', CODE_WORDS.uk)),
        'Головна ручка — наскільки сильно рухати ваги. Надто сильно — навчання «вибухає», надто слабко — стоїть на місці:',
        fence('mermaid', `
    xychart-beta
      title Помилка під час навчання
      x-axis ["0", "1k", "2k", "4k", "8k", "16k", "32k"]
      y-axis "Loss" 0 --> 8
      line "Крок саме такий" [7.8, 5.1, 4.0, 3.3, 2.8, 2.5, 2.3]
      line "Крок завеликий" [7.8, 4.4, 3.9, 6.8, 7.6, 7.8, 7.9]
      line "Крок замалий" [7.8, 7.4, 7.1, 6.8, 6.5, 6.2, 6.0]
      mark "Вибух" 4k`),
        'Модель, яка лише вгадує слова, — ще не асистент. Її вчать на діалогах, а потім на зворотному зв’язку:',
        fence('mermaid', `
    sequenceDiagram
      participant P as Людина
      participant M as Модель
      participant R as Оцінювач
      M->>P: Дві відповіді на одне питання
      P->>R: Відповідь А краща за Б
      Note over R: вчиться розуміти, що подобається людям
      M->>R: Нова відповідь
      R-->>M: Оцінка 0.82
      Note over M: ваги зсуваються до відповідей із високою оцінкою`),
        'І як до цього дійшли:',
        fence('mermaid', `
    timeline
      title Від ідеї до асистентів
      2017 : Трансформер : стаття «Attention Is All You Need»
      2018 : GPT і BERT : попереднє навчання на сирому тексті
      2020 : GPT-3 : 175 млрд параметрів
      2022 : ChatGPT : навчання зі зворотним зв’язком від людей
      2023 : Відкриті моделі : Llama запускається вдома
      2024–25 : Моделі, що міркують : o1 і DeepSeek-R1 навчилися думати перед відповіддю`),
        'Розповісти докладніше про один етап — дані, крок навчання чи зворотний зв’язок?',
      ],
    },
  },
  {
    intro: 'gpu',
    match: /\brtx\b|geforce|nvidia|видеокарт|відеокарт|видюх|відюх|graphics card|\bgpu\b|\bvram\b/i,
    en: {
      title: 'RTX 5090 and local models',
      thinking: 'Reading the card from the photo: RTX5090 engraving, double flow-through cooler. Checking its memory against model sizes.',
      reply: [
        'This is the **GeForce RTX 5090 Founders Edition**, NVIDIA’s flagship on the Blackwell architecture: the frame next to the fan carries the RTX5090 engraving, and the cooler blows straight through. For local models the number that matters is **32 GB of GDDR7 video memory**: the model has to fit in it whole.',
        fence('mermaid', `
    facts
      title GeForce RTX 5090 · Founders Edition
      Architecture | Blackwell | 5th-gen Tensor cores, FP4
      Video memory | 32 GB GDDR7 | 512-bit bus | good
      Memory bandwidth | 1792 GB/s | sets how fast replies come | good
      CUDA cores | 21,760
      AI performance | 3352 AI TOPS
      Power | 575 W | system from 1000 W | warn
      Size | 304 × 137 mm | 2 slots`),
        'How much room popular open models take in Ollama, against the card’s 32 GB:',
        fence('mermaid', `
    xychart-beta
      title Model size in Ollama, GB
      x-axis ["gpt-oss 20B", "Qwen 3.6 27B", "Gemma 4 31B", "Qwen 3.6 35B", "Llama 3.3 70B", "gpt-oss 120B"]
      y-axis "GB" 0 --> 70
      bar "Size" [14, 19, 20, 23, 43, 65]
      goal "RTX 5090" 32`),
        fence('mermaid', `
    checklist
      title What runs on 32 GB
      [x] gpt-oss 20B | 14 GB, room left for a long context
      [x] Qwen 3.6 27B | up to 19 GB, reads pictures
      [x] Gemma 4 31B | up to 20 GB, context up to 256K, reads pictures
      [x] Qwen 3.6 35B | 23 GB, MoE: only part of the weights works per token, so it is fast
      [!] Llama 3.3 70B | 43 GB, only with part of it in system RAM, several times slower
      [-] gpt-oss 120B | 65 GB, does not fit`),
        'Context takes video memory too: OpenGhost asks Ollama for a 131K-token window so the agent has room to work, so leave some headroom. Models up to ~20 GB are the comfortable pick. To plug one in:',
        fence('mermaid', `
    steps
      title Run it in OpenGhost
      Install Ollama | 2 min | ollama.com
      Download a model | 10 min | ollama pull gemma4:31b
      Turn on Local models | 1 min | Settings → Providers
        address: http://localhost:11434
      Pick the model in the composer | 10 s | model menu`),
        'My pick for this card: **Gemma 4 31B** for every day and for pictures, **Qwen 3.6 35B** when speed matters, **gpt-oss 20B** for long documents.',
      ],
    },
    ru: {
      title: 'RTX 5090 и локальные модели',
      thinking: 'Узнаю карту по фото: гравировка RTX5090, сквозной продув. Сверяю её память с размерами моделей.',
      reply: [
        'Это **GeForce RTX 5090 Founders Edition** — флагман NVIDIA на архитектуре Blackwell: на рамке у вентилятора видна гравировка RTX5090, а охлаждение продувает карту насквозь. Для локальных моделей главное число — **32 ГБ видеопамяти GDDR7**: модель должна поместиться в неё целиком.',
        fence('mermaid', `
    facts
      title GeForce RTX 5090 · Founders Edition
      Архитектура | Blackwell | тензорные ядра 5-го поколения, FP4
      Видеопамять | 32 ГБ GDDR7 | шина 512 бит | good
      Пропускная способность | 1792 ГБ/с | от неё зависит скорость ответа | good
      Ядра CUDA | 21 760
      ИИ-производительность | 3352 AI TOPS
      Потребление | 575 Вт | система от 1000 Вт | warn
      Размер | 304 × 137 мм | 2 слота`),
        'Сколько места занимают популярные открытые модели в Ollama — против 32 ГБ карты:',
        fence('mermaid', `
    xychart-beta
      title Размер модели в Ollama, ГБ
      x-axis ["gpt-oss 20B", "Qwen 3.6 27B", "Gemma 4 31B", "Qwen 3.6 35B", "Llama 3.3 70B", "gpt-oss 120B"]
      y-axis "ГБ" 0 --> 70
      bar "Размер" [14, 19, 20, 23, 43, 65]
      goal "RTX 5090" 32`),
        fence('mermaid', `
    checklist
      title Что запустится на 32 ГБ
      [x] gpt-oss 20B | 14 ГБ, остаётся место под длинный контекст
      [x] Qwen 3.6 27B | до 19 ГБ, понимает картинки
      [x] Gemma 4 31B | до 20 ГБ, контекст до 256K, понимает картинки
      [x] Qwen 3.6 35B | 23 ГБ, MoE: на каждый токен работает лишь часть весов, поэтому быстрая
      [!] Llama 3.3 70B | 43 ГБ, только если часть вынести в оперативную память, в разы медленнее
      [-] gpt-oss 120B | 65 ГБ, не помещается`),
        'Контекст тоже занимает видеопамять: OpenGhost просит у Ollama окно на 131 тыс. токенов, чтобы агенту хватало места, поэтому оставьте запас. Удобнее всего модели до ~20 ГБ. Подключить так:',
        fence('mermaid', `
    steps
      title Запуск в OpenGhost
      Установить Ollama | 2 мин | ollama.com
      Скачать модель | 10 мин | ollama pull gemma4:31b
      Включить «Локальные модели» | 1 мин | Настройки → Провайдеры
        адрес: http://localhost:11434
      Выбрать модель в поле ввода | 10 с | меню моделей`),
        'Мой выбор для этой карты: **Gemma 4 31B** на каждый день и для картинок, **Qwen 3.6 35B**, когда важна скорость, **gpt-oss 20B** для длинных документов.',
      ],
    },
    uk: {
      title: 'RTX 5090 і локальні моделі',
      thinking: 'Впізнаю карту за фото: гравіювання RTX5090, наскрізний продув. Звіряю її пам’ять із розмірами моделей.',
      reply: [
        'Це **GeForce RTX 5090 Founders Edition** — флагман NVIDIA на архітектурі Blackwell: на рамці біля вентилятора видно гравіювання RTX5090, а охолодження продуває карту наскрізь. Для локальних моделей головне число — **32 ГБ відеопам’яті GDDR7**: модель має вміститися в неї цілком.',
        fence('mermaid', `
    facts
      title GeForce RTX 5090 · Founders Edition
      Архітектура | Blackwell | тензорні ядра 5-го покоління, FP4
      Відеопам’ять | 32 ГБ GDDR7 | шина 512 біт | good
      Пропускна здатність | 1792 ГБ/с | від неї залежить швидкість відповіді | good
      Ядра CUDA | 21 760
      ШІ-продуктивність | 3352 AI TOPS
      Споживання | 575 Вт | система від 1000 Вт | warn
      Розмір | 304 × 137 мм | 2 слоти`),
        'Скільки місця займають популярні відкриті моделі в Ollama — проти 32 ГБ карти:',
        fence('mermaid', `
    xychart-beta
      title Розмір моделі в Ollama, ГБ
      x-axis ["gpt-oss 20B", "Qwen 3.6 27B", "Gemma 4 31B", "Qwen 3.6 35B", "Llama 3.3 70B", "gpt-oss 120B"]
      y-axis "ГБ" 0 --> 70
      bar "Розмір" [14, 19, 20, 23, 43, 65]
      goal "RTX 5090" 32`),
        fence('mermaid', `
    checklist
      title Що запуститься на 32 ГБ
      [x] gpt-oss 20B | 14 ГБ, лишається місце під довгий контекст
      [x] Qwen 3.6 27B | до 19 ГБ, розуміє зображення
      [x] Gemma 4 31B | до 20 ГБ, контекст до 256K, розуміє зображення
      [x] Qwen 3.6 35B | 23 ГБ, MoE: на кожен токен працює лише частина ваг, тому швидка
      [!] Llama 3.3 70B | 43 ГБ, лише якщо частину винести в оперативну пам’ять, у рази повільніше
      [-] gpt-oss 120B | 65 ГБ, не вміщується`),
        'Контекст теж займає відеопам’ять: OpenGhost просить в Ollama вікно на 131 тис. токенів, щоб агентові вистачало місця, тож залиште запас. Найзручніше — моделі до ~20 ГБ. Підключити так:',
        fence('mermaid', `
    steps
      title Запуск в OpenGhost
      Встановити Ollama | 2 хв | ollama.com
      Завантажити модель | 10 хв | ollama pull gemma4:31b
      Увімкнути «Локальні моделі» | 1 хв | Налаштування → Провайдери
        адреса: http://localhost:11434
      Вибрати модель у полі введення | 10 с | меню моделей`),
        'Мій вибір для цієї карти: **Gemma 4 31B** на щодень і для зображень, **Qwen 3.6 35B**, коли важлива швидкість, **gpt-oss 20B** для довгих документів.',
      ],
    },
  },
];

// The opening intro sends one message: "How is AI trained?" with the RTX photo, whose note asks about the card.
// Its one reply answers both, training first, then the card. It only answers a message that asks both, so a plain
// question about training or about a card still gets the reply of its own.
const [TRAIN, GPU] = INTRO;
const BOTH = {
  intro: 'both',
  match: new RegExp('^(?=[\\s\\S]*(?:' + TRAIN.match.source + '))(?=[\\s\\S]*(?:' + GPU.match.source + '))', 'i'),
};
const BRIDGE = {
  en: '**Now the card on your photo.**',
  ru: '**Теперь про карту на фото.**',
  uk: '**Тепер про карту на фото.**',
};
const BOTH_THINKING = {
  en: 'Two things: how training works, from raw text to an assistant, then the card on the photo: the RTX5090 engraving, and its memory against model sizes.',
  ru: 'Два вопроса: сначала как устроено обучение, от сырого текста до ассистента, потом карта с фото — гравировка RTX5090 — и её память против размеров моделей.',
  uk: 'Два питання: спершу як влаштоване навчання, від сирого тексту до асистента, потім карта з фото — гравіювання RTX5090 — і її пам’ять проти розмірів моделей.',
};
// On the way the agent shows two of its own hands: after the training part it sets up a routine, and in the card part
// it writes what to install into the notepad. The demo only answers as a model would; the app draws its usual pills.
const ROUTINE = {
  en: { say: 'I’ll set up a routine so you don’t miss what’s new: every Monday at 10:00, a short note on what changed in AI training.', text: 'Find this week’s main news on how AI models are trained and tell the user about the three that matter most, in plain words.' },
  ru: { say: 'Поставлю рутину, чтобы не пропускать новое: каждый понедельник в 10:00 коротко расскажу, что изменилось в обучении ИИ.', text: 'Найди главные новости недели об обучении ИИ-моделей и коротко расскажи о трёх самых важных простыми словами.' },
  uk: { say: 'Поставлю рутину, щоб не пропускати нове: щопонеділка о 10:00 коротко розповім, що змінилося в навчанні ШІ.', text: 'Знайди головні новини тижня про навчання ШІ-моделей і коротко розкажи про три найважливіші простими словами.' },
};
const NOTE = {
  en: { say: 'I’ll put what to install into your notes, so it’s at hand.', text: 'RTX 5090: what to run\n- [ ] Install Ollama\n- [ ] Pull **Gemma 4 31B**, ==green:20\u00a0of\u00a032\u00a0GB==\n- [ ] Turn on Local models in Settings\n- [ ] For speed: **Qwen 3.6 35B**' },
  ru: { say: 'Запишу в заметки, что поставить, — чтобы было под рукой.', text: 'RTX 5090: что запустить\n- [ ] Поставить Ollama\n- [ ] Скачать **Gemma 4 31B**, ==green:20\u00a0ГБ\u00a0из\u00a032==\n- [ ] Включить «Локальные модели» в Настройках\n- [ ] Для скорости — **Qwen 3.6 35B**' },
  uk: { say: 'Запишу в нотатки, що встановити, — щоб було під рукою.', text: 'RTX 5090: що запустити\n- [ ] Встановити Ollama\n- [ ] Завантажити **Gemma 4 31B**, ==green:20\u00a0ГБ\u00a0із\u00a032==\n- [ ] Увімкнути «Локальні моделі» в Налаштуваннях\n- [ ] Для швидкості — **Qwen 3.6 35B**' },
};
for (const lang of ['en', 'ru', 'uk']) {
  const train = TRAIN[lang].reply.slice(0, -1), gpu = GPU[lang].reply;
  BOTH[lang] = {
    title: TRAIN[lang].title,
    thinking: BOTH_THINKING[lang],
    reply: [...train, BRIDGE[lang], ...gpu],
    // One step per request of the turn: its words, then the tool it calls; the last step calls none and ends the turn.
    steps: [
      { reply: [...train, ROUTINE[lang].say], call: { name: 'routine', args: { action: 'add', text: ROUTINE[lang].text, when: { kind: 'weekly', time: '10:00', days: ['mon'] } } } },
      { reply: [BRIDGE[lang], ...gpu.slice(0, 5), NOTE[lang].say], call: { name: 'notepad', args: { action: 'add', text: NOTE[lang].text } } },
      { reply: gpu.slice(5), before: 'notes' },
    ],
  };
}

// The intro's replies come first, so their words win over any older scenario that shares one.
SCENARIOS.unshift(BOTH, ...INTRO);

// What the opening intro types, per language: the question about the card goes in the photo's note, the question
// about training in the composer.
const INTRO_SCRIPT = {
  en: { ask: 'How is AI trained?', note: 'Which graphics card is this, and which local models can it run?' },
  ru: { ask: 'Как обучают ИИ?', note: 'Что это за видеокарта и какие локальные модели она потянет?' },
  uk: { ask: 'Як навчають ШІ?', note: 'Що це за відеокарта і які локальні моделі вона потягне?' },
};

// A flight to Lisbon is a flight: the Lisbon trip leaves a message about a flight to the flight card further down.
const lisbonTrip = SCENARIOS.find(item => /lisbon/.test(item.match.source));
if (lisbonTrip) lisbonTrip.match = new RegExp('^(?![\\s\\S]*(?:flight|рейс))[\\s\\S]*(?:' + lisbonTrip.match.source + ')', 'i');

// The smart composer's demo: the rough draft the site types, and what Improve and Rephrase make of it.
const IMPROVE = {
  en: {
    draft: 'i want a site for my coffee shop so it feels cosy and people can order coffee ahead , and a menu with prices',
    fix: 'I want a site for my coffee shop so it feels cosy and people can order coffee ahead, and a menu with prices.',
    rephrase: [
      'Build a website for my small coffee shop. Above all it should feel cosy, and people should be able to order coffee ahead and pick it up without queueing.',
      '',
      'What it needs:',
      '- a home page with warm photos, the address and opening hours;',
      '- a menu with prices, in sections: coffee, tea, pastries;',
      '- ordering ahead: pick drinks and a pickup time, pay online or at the counter;',
      '- contacts and a map.',
      '',
      'Mood: warm, calm colours, plenty of air, big photos, nothing extra. It must work well on a phone, since most orders will come from one.',
      '',
      'If anything is missing (the name, photos, how people pay), ask me before you start.',
    ].join('\n'),
  },
  ru: {
    draft: 'хочу сайт для кофейни чтоб было уютно и можно было заказать кофе заранее , ну и меню с ценами',
    fix: 'Хочу сайт для кофейни, чтобы было уютно и можно было заказать кофе заранее. Ну и меню с ценами.',
    rephrase: [
      'Сделай сайт для небольшой кофейни. Главное — чтобы он ощущался уютным и через него можно было заказать кофе заранее и забрать без очереди.',
      '',
      'Что должно быть:',
      '- главная с тёплыми фото, адресом и часами работы;',
      '- меню с ценами по разделам: кофе, чай, выпечка;',
      '- заказ заранее: выбрать напитки и время, когда забрать, оплатить онлайн или на месте;',
      '- контакты и карта.',
      '',
      'Настроение: тёплые спокойные цвета, много воздуха, крупные фото, ничего лишнего. Сайт должен удобно работать с телефона — заказывать будут в основном с него.',
      '',
      'Если чего-то не хватает (название, фото, способ оплаты), спроси меня, прежде чем начинать.',
    ].join('\n'),
  },
  uk: {
    draft: 'хочу сайт для кавʼярні щоб було затишно і можна було замовити каву заздалегідь , ну і меню з цінами',
    fix: 'Хочу сайт для кав’ярні, щоб було затишно і можна було замовити каву заздалегідь. Ну і меню з цінами.',
    rephrase: [
      'Зроби сайт для невеликої кав’ярні. Головне — щоб він відчувався затишним і через нього можна було замовити каву заздалегідь та забрати без черги.',
      '',
      'Що має бути:',
      '- головна з теплими фото, адресою та годинами роботи;',
      '- меню з цінами за розділами: кава, чай, випічка;',
      '- замовлення заздалегідь: вибрати напої й час, коли забрати, оплатити онлайн або на місці;',
      '- контакти й мапа.',
      '',
      'Настрій: теплі спокійні кольори, багато повітря, великі фото, нічого зайвого. Сайт має зручно працювати з телефона — замовлятимуть переважно з нього.',
      '',
      'Якщо чогось бракує (назви, фото, способу оплати), спитай мене, перш ніж починати.',
    ].join('\n'),
  },
};

// ---- Flagship v1.6.2 Showcase Scenario: Coffee Shop Website + Mini-CRM (Ghost -> Mini Chat -> Split View -> 4-Model Chat + Fuse -> Photo Gen) ----
const SHOWCASE_SCRIPT = {
  en: {
    photo: { url: 'demo-photos/coffee.jpg', name: 'roast-desk-mood.jpg' },
    note: 'Use this warm palette for the coffee shop website and CRM guest cards.',
    draft: 'build website for my coffee shop with preorder menu plus mini crm for guests loyalty stamps csv export and launch plan',
    rephrase: [
      'Build a website + mini-CRM for our specialty coffee shop (**Roast & Desk**, warm minimal palette from the photo):',
      '- storefront with drink menu, pickup time slot, and instant pre-order checkout;',
      '- mini-CRM for baristas: guest profiles, favourite drink, 6th-coffee-free loyalty stamps, and daily revenue summary;',
      '- sync sprint tasks to Linear & GitHub via MCP, schedule Friday’s launch demo in Calendar, set a morning revenue Routine, and save a checklist in Notes.',
    ].join('\n'),
    helperDirect: 'Add CSV export for CRM',
    followUp: 'Add a VIP regulars filter in the CRM guest list.',
    prediction: 'Set up automatic SMS alert when an order is ready at the bar',
    miniAsk: 'How should loyalty stamps work in the CRM without plastic cards?',
    chat4Ask: 'Stripe, Paddle or Square POS for a coffee shop with online pre-order & CRM — concise trade-offs?',
    mediaPrompt: 'Sunlit specialty coffee bar counter with ceramic pour-over, warm editorial hero photo for website',
  },
  ru: {
    photo: { url: 'demo-photos/coffee.jpg', name: 'roast-desk-mood.jpg' },
    note: 'Возьми эту тёплую палитру для сайта кофейни и карточки гостя в CRM.',
    draft: 'сделай сайт для моей кофейни с предзаказом плюс мини срм для гостей с бонусами задачами и планом запуска',
    rephrase: [
      'Собери сайт кофейни + мини-CRM (**Roast & Desk**, тёплая минималистичная палитра как на фото):',
      '- витрина с меню напитков, выбором времени самовывоза и предзаказом без очереди;',
      '- мини-CRM для бариста: карточки гостей, любимый напиток, бонусные штампы «6-й кофе бесплатно» и дневная выручка;',
      '- засинхронизируй задачи в Linear и GitHub через MCP, добавь демо запуска в Календарь, поставь утреннюю рутину отчёта и сохрани чек-лист в Заметки.',
    ].join('\n'),
    helperDirect: 'Добавь экспорт CRM в CSV',
    followUp: 'Добавь фильтр постоянных VIP-гостей в списке CRM.',
    prediction: 'Настроить авто-SMS гостю, когда заказ готов на стойке',
    miniAsk: 'Как сделать бонусные штампы в CRM без пластиковых карт?',
    chat4Ask: 'Stripe, Paddle или Square POS для кофейни с онлайн-предзаказом и CRM — коротко по плюсам и рискам?',
    mediaPrompt: 'Уютная кофейня в утреннем солнце, керамический пуровер, тёплое главное фото для сайта',
  },
  uk: {
    photo: { url: 'demo-photos/coffee.jpg', name: 'roast-desk-mood.jpg' },
    note: 'Візьми цю теплу палітру для сайту кав’ярні й картки гостя в CRM.',
    draft: 'зроби сайт для моєї кавʼярні з передзамовленням плюс міні срм для гостей з бонусами задачами і планом запуску',
    rephrase: [
      'Збери сайт кав’ярні + міні-CRM (**Roast & Desk**, тепла мінімалістична палітра як на фото):',
      '- вітрина з меню напоїв, вибором часу самовивозу й передзамовленням без черги;',
      '- міні-CRM для бариста: картки гостей, улюблений напій, бонусні штампи «6-та кава безкоштовно» та денна виручка;',
      '- синхронізуй задачі в Linear і GitHub через MCP, додай демо запуску в Календар, постав ранкову рутину звіту й збережи чек-лист у Нотатки.',
    ].join('\n'),
    helperDirect: 'Додай експорт CRM у CSV',
    followUp: 'Додай фільтр постійних VIP-гостей у списку CRM.',
    prediction: 'Налаштувати авто-SMS гостю, коли замовлення готове на барі',
    miniAsk: 'Як зробити бонусні штампи в CRM без пластикових карток?',
    chat4Ask: 'Stripe, Paddle чи Square POS для кав’ярні з онлайн-передзамовленням і CRM — коротко про плюси й ризики?',
    mediaPrompt: 'Затишна кав’ярня в ранковому сонці, керамічний пуровер, тепле головне фото для сайту',
  },
};

function nextFridayDate() {
  const d = new Date();
  const diff = (5 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return isoDate(d.getTime());
}

const SHOWCASE_SCENARIO = (() => {
  const fri = nextFridayDate();
  const make = (lang) => {
    const ru = lang === 'ru', uk = lang === 'uk';
    const stepsPlan = uk
      ? ['Сайт кав’ярні й меню передзамовлення', 'Міні-CRM: гості, штампи та експорт', 'MCP, Календар, рутина й Нотатки']
      : ru
        ? ['Сайт кофейни и меню предзаказа', 'Мини-CRM: гости, штампы и экспорт', 'MCP, Календарь, рутина и Заметки']
        : ['Coffee shop site & pre-order menu', 'Mini-CRM: guests, stamps & export', 'MCP sync, Calendar, Routine & Notes'];
    const h1 = uk ? 'CRM і бонуси' : ru ? 'CRM и бонусы' : 'CRM & Loyalty';
    const h2 = uk ? 'Сайт і вітрина' : ru ? 'Сайт и витрина' : 'Storefront UI';
    return {
      title: 'Roast & Desk · ' + (uk ? 'Сайт + CRM' : ru ? 'Сайт + CRM' : 'Site + CRM'),
      thinking: uk
        ? 'Зберу сайт кав’ярні й міні-CRM: зафіксую план, запущу 2 помічників на різних моделях (CRM і вітрина), підключу Linear/GitHub/Figma MCP, додам логіку бонусів, тести, зустріч у Календар, рутину й нотатку.'
        : ru
          ? 'Соберу сайт кофейни и мини-CRM: зафиксирую план, запущу 2 помощников на разных моделях (CRM и витрина), подключу Linear/GitHub/Figma MCP, допишу логику бонусов, прогоню тесты, добавлю встречу в Календарь, рутину и заметку.'
          : 'Building the coffee shop website + mini-CRM: create a 3-step plan, launch 2 parallel helpers on distinct models (CRM & storefront), sync Linear/GitHub/Figma via MCP, patch loyalty logic, run tests, add Calendar demo, Routine & Notes.',
      steps: [
        {
          reply: [uk
            ? 'Беру **Roast & Desk (сайт + міні-CRM)** у роботу. Спочатку зафіксую план із 3 етапів, щоб прогрес був перед очима.'
            : ru
              ? 'Беру **Roast & Desk (сайт + мини-CRM)** в работу. Сначала зафиксирую план из 3 этапов, чтобы прогресс был перед глазами.'
              : 'Starting **Roast & Desk (Website + Mini-CRM)**. First I’ll set a 3-step plan at the top so you can track every milestone.'],
          call: { name: 'plan', args: { action: 'start', steps: stepsPlan } },
          after: 'peekPlan',
        },
        {
          reply: [uk
            ? 'Розділю розробку на двох паралельних помічників — можна обрати кожному свою модель перед запуском:'
            : ru
              ? 'Разделю разработку на двух параллельных помощников — можно выбрать каждому свою модель перед запуском:'
              : 'Splitting the build across two parallel helpers — pick a model & effort for each before launch:'],
          calls: [
            {
              name: 'spawn_agent',
              args: {
                task_name: h1,
                message: uk ? 'Зібрати міні-CRM гостей: профіль, улюблений напій, штампи «6-та кава безкоштовно» і тести.' : ru ? 'Собрать мини-CRM гостей: карточка, любимый напиток, штампы «6-й кофе бесплатно» и тесты.' : 'Build the barista mini-CRM: guest cards, favourite drink, 6th-coffee-free stamps, and unit tests.',
                model: 'openai:gpt-5.2',
                effort: 'medium',
              },
            },
            {
              name: 'spawn_agent',
              args: {
                task_name: h2,
                message: uk ? 'Зверстати вітрину кав’ярні й кошик передзамовлення в теплій палітрі фото.' : ru ? 'Сверстать витрину кофейни и корзину предзаказа в тёплой палитре фото.' : 'Build the warm minimal coffee storefront and pickup pre-order drawer matching the photo.',
                model: 'anthropic:claude-sonnet-5-5',
                effort: 'medium',
              },
            },
          ],
          after: 'peekHelpers',
        },
        {
          reply: [uk
            ? 'Помічники завершують — синхронізую спринт через **Linear MCP**, створюю гілку в **GitHub MCP**, вношу логіку бонусів і CSV-експорту в `src/crm-loyalty.js` та проганяю автотести.'
            : ru
              ? 'Помощники отрабатывают — синхронизирую спринт через **Linear MCP**, создаю ветку в **GitHub MCP**, обновляю логику бонусов и CSV-экспорта в `src/crm-loyalty.js` и прогоняю тесты.'
              : 'Helpers are wrapping up — syncing the sprint via **Linear MCP**, branching via **GitHub MCP**, updating loyalty & CSV export in `src/crm-loyalty.js`, and running the test suite.'],
          calls: [
            { name: 'mcp__linear__create_issue', args: { title: 'Roast & Desk · Storefront pre-order + Barista CRM', team: 'ROAST', priority: 2 } },
            { name: 'edit_file', args: { path: 'src/crm-loyalty.js', old_string: 'return { stamps: guest.stamps + 1, freeDrink: false };', new_string: 'return addLoyaltyStamp(guest, { rewardAt: 6, csvExport: true });', description: 'Add 6th-coffee-free loyalty rule & CSV export' } },
            { name: 'run_zsh', args: { command: 'npm test', description: 'Run storefront & CRM test suite' } },
            { name: 'plan', args: { action: 'done', step: 1, proof: 'Storefront menu & pickup pre-order verified (mobile + desktop)' } },
            { name: 'mcp__github__create_branch', args: { repo: 'roast-desk/app', branch: 'feat/site-and-crm' } },
            { name: 'plan', args: { action: 'done', step: 2, proof: 'npm test: 24/24 CRM loyalty & CSV export tests passed on feat/site-and-crm' } },
          ],
        },
        {
          reply: [uk
            ? 'Усі **24/24** тести зелені, обидва помічники відзвітували. Додаю п’ятничне демо з бариста в **Календар**, ставлю ранкову **рутину** звіту виручки й зберігаю чек-лист у **Нотатки**.'
            : ru
              ? 'Все **24/24** теста зелёные, оба помощника отчитались. Добавляю пятничное демо с бариста в **Календарь**, ставлю утреннюю **рутину** сводки выручки и сохраняю чек-лист запуска в **Заметки**.'
              : 'All **24/24** tests pass and both helpers reported back. Adding Friday’s barista launch demo to **Calendar**, setting a daily revenue **Routine**, and saving the checklist to **Notes**.'],
          calls: [
            { name: 'calendar', args: { action: 'add', kind: 'event', title: uk ? 'Демо сайту і CRM із бариста' : ru ? 'Демо сайта и CRM с бариста' : 'Barista demo · Site & CRM launch', date: fri, weekday: 'fri', time: '16:00', duration: 45, remind: 15, note: 'Test live QR pre-order and loyalty stamps at the counter' } },
            { name: 'routine', args: { action: 'add', text: uk ? 'Зібрати ранкову виручку з CRM, топ напоїв і повторних гостей' : ru ? 'Собрать утреннюю сводку выручки CRM, топ напитков и повторных гостей' : 'Send morning CRM summary: revenue, top drinks & returning guests', when: { kind: 'daily', time: '09:00' } } },
            { name: 'notepad', args: { action: 'add', text: uk ? 'Roast & Desk · Запуск сайту і CRM\n- [x] Вітрина меню + передзамовлення (Claude Sonnet 5.5)\n- [x] Міні-CRM гостей + штампи + експорт CSV (24/24 тестів)\n- [x] Linear `ROAST-14`, гілка GitHub і токени Figma\n- [ ] Тест на касі з бариста у п’ятницю о 16:00' : ru ? 'Roast & Desk · Запуск сайта и CRM\n- [x] Витрина меню + предзаказ (Claude Sonnet 5.5)\n- [x] Мини-CRM гостей + штампы + экспорт CSV (24/24 тестов)\n- [x] Linear `ROAST-14`, ветка GitHub и токены Figma\n- [ ] Прогон на кассе с бариста в пятницу в 16:00' : 'Roast & Desk · Launch Checklist\n- [x] Storefront menu + pickup pre-order (Claude Sonnet 5.5)\n- [x] Mini-CRM + 6th-free stamps + CSV export (24/24 tests)\n- [x] Linear `ROAST-14`, GitHub branch & Figma tokens synced\n- [ ] Counter walkthrough with baristas Friday 16:00' } },
            { name: 'mcp__figma__sync_tokens', args: { file: 'roast-desk-brand', palette: 'warm-espresso' } },
            { name: 'plan', args: { action: 'done', step: 3, proof: 'Linear ROAST-14, GitHub branch, Figma tokens, Calendar Fri 16:00, daily 09:00 Routine & Notes saved' } },
          ],
        },
        {
          before: 'notes',
          reply: uk ? [
            '**Roast & Desk (сайт + міні-CRM)** зібрано, протестовано (`24/24`) і синхронізовано через **Linear**, **GitHub** та **Figma MCP**.',
            '```mermaid\nflowchart LR\n  A["Сайт · Меню"] --> B["Передзамовлення"]\n  B --> C["Міні-CRM · Гості"]\n  C --> D["6-та кава безкоштовно + CSV"]\n  C -.-> E["Linear · GitHub MCP"]\n```',
            'Покрокова логіка бонусів у `src/crm-loyalty.js` (натисніть Play або гортайте кроки):',
            '```widget\n{"kind":"code","title":"src/crm-loyalty.js · 6-та кава безкоштовно","lang":"js","code":"function addStamp(guest, drink) {\\n  guest.lastDrink = drink;\\n  guest.stamps += 1;\\n  if (guest.stamps < 6) return { free: false, left: 6 - guest.stamps };\\n  guest.stamps = 0;\\n  guest.freeCoffees += 1;\\n  return { free: true, note: \'Подарунковий напій готовий!\' };\\n}","steps":[{"line":2,"note":"Запам’ятовуємо улюблений напій гостя в CRM","vars":{"guest":"Аліна","drink":"Flat White"}},{"line":3,"note":"Додаємо штамп за ранкове передзамовлення","vars":{"stamps":"6","visit":"#6"}},{"line":4,"note":"Досягнуто поріг 6 штампів — спрацьовує бонус","vars":{"stamps":"6","free":"true"}},{"line":6,"note":"Обнуляємо картку й нараховуємо безкоштовну каву","vars":{"stamps":"0","freeCoffees":"1"}},{"line":7,"note":"Бариста бачить бейдж подарунка на екрані замовлення","vars":{"free":"true","csv":"synced"}}]}\n```',
            '```widget\n{"kind":"checklist","title":"Запуск Roast & Desk","items":[{"text":"Міні-CRM + бонуси + CSV (DeepSeek Reasoner)","done":true},{"text":"Вітрина й передзамовлення (Claude Sonnet 5.5)","done":true},{"text":"Linear ROAST-14 + гілка GitHub + Figma","done":true},{"text":"Демо на касі з бариста · п’ятниця 16:00","done":false}]}\n```',
          ] : ru ? [
            '**Roast & Desk (сайт кофейни + мини-CRM)** собран, протестирован (`24/24`) и синхронизирован через **Linear**, **GitHub** и **Figma MCP**.',
            '```mermaid\nflowchart LR\n  A["Сайт · Меню"] --> B["Предзаказ"]\n  B --> C["Мини-CRM · Гости"]\n  C --> D["6-й кофе бесплатно + CSV"]\n  C -.-> E["Linear · GitHub MCP"]\n```',
            'Вот как работает начисление бонусов в `src/crm-loyalty.js` (нажмите Play или листайте шаги):',
            '```widget\n{"kind":"code","title":"src/crm-loyalty.js · 6-й кофе бесплатно","lang":"js","code":"function addStamp(guest, drink) {\\n  guest.lastDrink = drink;\\n  guest.stamps += 1;\\n  if (guest.stamps < 6) return { free: false, left: 6 - guest.stamps };\\n  guest.stamps = 0;\\n  guest.freeCoffees += 1;\\n  return { free: true, note: \'Подарочный кофе готов!\' };\\n}","steps":[{"line":2,"note":"Сохраняем любимый напиток гостя в карточку CRM","vars":{"guest":"Алина","drink":"Flat White"}},{"line":3,"note":"Начисляем штамп за утренний предзаказ","vars":{"stamps":"6","visit":"#6"}},{"line":4,"note":"Собрано 6 штампов — срабатывает награда","vars":{"stamps":"6","free":"true"}},{"line":6,"note":"Сбрасываем шкалу и начисляем бесплатный напиток","vars":{"stamps":"0","freeCoffees":"1"}},{"line":7,"note":"Бариста видит бейдж подарка на экране заказа","vars":{"free":"true","csv":"synced"}}]}\n```',
            '```widget\n{"kind":"checklist","title":"Запуск сайта и CRM","items":[{"text":"Мини-CRM + бонусы + CSV (DeepSeek Reasoner)","done":true},{"text":"Витрина и предзаказ (Claude Sonnet 5.5)","done":true},{"text":"Linear ROAST-14 + ветка GitHub + Figma","done":true},{"text":"Демо на кассе с бариста · пятница 16:00","done":false}]}\n```',
          ] : [
            '**Roast & Desk (Coffee Shop Website + Mini-CRM)** is built, verified (`24/24` tests), and synced through **Linear**, **GitHub**, and **Figma MCP**.',
            '```mermaid\nflowchart LR\n  A["Storefront Menu"] --> B["Pre-order"]\n  B --> C["Mini-CRM · Guests"]\n  C --> D["6th Coffee Free + CSV"]\n  C -.-> E["Linear · GitHub MCP"]\n```',
            'Step through the loyalty logic in `src/crm-loyalty.js` live (press Play or step):',
            '```widget\n{"kind":"code","title":"src/crm-loyalty.js · 6th coffee free","lang":"js","code":"function addStamp(guest, drink) {\\n  guest.lastDrink = drink;\\n  guest.stamps += 1;\\n  if (guest.stamps < 6) return { free: false, left: 6 - guest.stamps };\\n  guest.stamps = 0;\\n  guest.freeCoffees += 1;\\n  return { free: true, note: \'Free coffee unlocked!\' };\\n}","steps":[{"line":2,"note":"Save the guest’s go-to drink in their CRM card","vars":{"guest":"Alina","drink":"Flat White"}},{"line":3,"note":"Add a loyalty stamp on morning pre-order","vars":{"stamps":"6","visit":"#6"}},{"line":4,"note":"Threshold reached — 6th coffee reward triggers","vars":{"stamps":"6","free":"true"}},{"line":6,"note":"Reset stamp card and credit 1 free drink","vars":{"stamps":"0","freeCoffees":"1"}},{"line":7,"note":"Barista sees the free-drink badge on the order ticket","vars":{"free":"true","csv":"synced"}}]}\n```',
            '```widget\n{"kind":"checklist","title":"Roast & Desk Launch","items":[{"text":"Mini-CRM + loyalty + CSV (DeepSeek Reasoner)","done":true},{"text":"Storefront & pre-order UI (Claude Sonnet 5.5)","done":true},{"text":"Linear ROAST-14 + GitHub branch + Figma","done":true},{"text":"Barista counter walkthrough · Friday 16:00","done":false}]}\n```',
          ],
        },
      ],
    };
  };
  return {
    intro: 'showcase',
    match: /roast\s*&\s*desk|сайт\s+кофейни|сайт\s+кав|мини-?crm|міні-?crm|coffee\s+shop.*crm|kite\s*roast/i,
    en: make('en'),
    ru: make('ru'),
    uk: make('uk'),
  };
})();

const EXTRA_SHOWCASE_SCENARIOS = [
  // Intermediate follow-up (triggers real Tab next-message recommendation!)
  {
    match: /vip\s+regulars|vip-гостей|фильтр\s+постоянных|фільтр\s+постійних/i,
    en: {
      title: 'VIP regulars filter',
      thinking: 'Adding a one-click VIP regulars segment (10+ visits/month) to the CRM guest list.',
      reply: ['Added a **VIP Regulars** tab to the CRM (`≥ 10 visits/month`), showing each guest’s usual drink, milk preference, and one-tap reorder history.'],
    },
    ru: {
      title: 'Фильтр VIP-гостей в CRM',
      thinking: 'Добавляю быстрый фильтр постоянных гостей (10+ визитов в месяц) в список CRM.',
      reply: ['Добавил вкладку **VIP-гости** в CRM (`≥ 10 заказов/мес`): сразу видно любимый напиток, молоко, баланс штампов и повтор заказа в один клик.'],
    },
    uk: {
      title: 'Фільтр VIP-гостей у CRM',
      thinking: 'Додаю швидкий фільтр постійних гостей (10+ візитів на місяць) до списку CRM.',
      reply: ['Додав вкладку **VIP-гості** в CRM (`≥ 10 замовлень/міс`): одразу видно улюблений напій, молоко, баланс штампів і повтор замовлення в один клік.'],
    },
  },
  // Mini Chat side question
  {
    match: /loyalty\s+stamps|бонусные\s+штампы|бонусні\s+штампи|plastic\s+cards|пластиковых\s+карт|пластикових\s+карток/i,
    en: {
      title: 'Cardless loyalty stamps',
      thinking: 'Picking the lowest-friction phone + Wallet flow for a busy morning coffee queue.',
      reply: ['Use **last 4 digits of phone** at the bar + auto-updated **Apple/Google Wallet pass** via QR receipt. Zero app downloads, takes 2 seconds per guest.'],
    },
    ru: {
      title: 'Бонусы без пластиковых карт',
      thinking: 'Подбираю самый быстрый сценарий для утренней очереди без установки приложения.',
      reply: ['По **последним 4 цифрам телефона** на кассе + авто-карта в **Apple / Google Wallet** по QR с чека. Без скачивания приложения — 2 секунды на гостя.'],
    },
    uk: {
      title: 'Бонуси без пластикових карток',
      thinking: 'Підбираю найшвидший сценарій для ранкової черги без встановлення застосунку.',
      reply: ['За **останніми 4 цифрами телефону** на касі + авто-картка в **Apple / Google Wallet** через QR із чека. Без завантаження застосунку — 2 секунди на гостя.'],
    },
  },
  // 4-Model Chat Research: Stripe vs Paddle vs Square POS for Coffee Shop + CRM + Fuse
  {
    match: /stripe.*paddle|paddle.*square|square\s*pos|онлайн-предзаказ|онлайн-передзамовлен|lemon\s*squeezy/i,
    en: {
      title: 'Stripe vs Paddle vs Square POS',
      thinking: 'Comparing online pre-order checkout, counter POS hardware, and CRM sync for a coffee shop.',
      reply: ['**Claude Opus 5.5:** For a physical coffee shop with online pre-order + CRM, **Square POS** wins on counter + web unification, while **Stripe** wins if you build a bespoke web storefront with custom loyalty.'],
      variants: {
        claude: {
          thinking: 'Comparing unified counter POS vs bespoke web checkout.',
          reply: ['**Best all-in-one for a café — Square POS**\n\n- **Strength:** single order queue for walk-in counter + web pre-order, built-in tap-to-pay & kitchen ticket printing.\n- **Fee:** ~2.6% + $0.10 in-person, 2.9% + $0.30 online.\n- **Watch out:** CRM custom fields are narrower than a custom Stripe backend.'],
        },
        gpt: {
          thinking: 'Weighing developer control, Apple Pay speed, and custom CRM webhooks.',
          reply: ['**Best custom web + CRM control — Stripe + Terminal**\n\n- **Strength:** 1-tap Apple Pay web pre-order, clean webhooks directly into your mini-CRM, and lowest online margin.\n- **Fee:** 2.9% + $0.30 online, 2.7% + $0.05 on Terminal.\n- **Trade-off:** ~1 extra day to wire receipt printer & bar display.'],
        },
        deepseek: {
          thinking: 'Checking whether Paddle fits physical food & beverage at all.',
          reply: ['**Important catch on Paddle:**\n\n- Paddle is a **Merchant of Record for digital software/SaaS only** — it does **not** allow physical coffee or local pickup orders.\n- Use Paddle only if you later sell digital barista courses or a SaaS version of your CRM to other cafés.'],
        },
        alt: {
          thinking: 'Recommending the cleanest phased stack for day one vs multi-location.',
          reply: ['**Stage pick (Gemini 3 Pro):**\n\n1. **1 café, launch this week:** Square POS + Square Online API synced to your mini-CRM.\n2. **Custom brand / multi-location chain:** Stripe Checkout + Stripe Terminal — full ownership of guest data & loyalty.'],
        },
      },
      fuse: {
        thinking: 'Synthesizing all 4 models — including DeepSeek’s key compliance catch on Paddle — into one clear recommendation.',
        reply: [
          '**Unified verdict across all 4 models:**\n- **Skip Paddle for coffee orders** — it’s strictly for digital SaaS (save it only if you productize your CRM later).\n- **Fastest launch for 1 café → Square POS** (shared counter + online queue, instant hardware, 2.6% + $0.10).\n- **Full custom storefront & CRM ownership → Stripe + Terminal** (1-tap Apple Pay, clean webhooks into your guest CRM).',
          '```mermaid\nradar-beta\n  title Coffee Shop + CRM Payments (4 Models)\n  axis CounterPOS, CustomCRM, ApplePayUX, SpeedToShip, Margin\n  curve square["Square POS"]{96, 74, 88, 96, 84}\n  curve stripe["Stripe + Terminal"]{86, 98, 96, 80, 92}\n  curve paddle["Paddle (SaaS only)"]{15, 72, 82, 65, 70}\n```',
        ],
      },
    },
    ru: {
      title: 'Stripe vs Paddle vs Square POS',
      thinking: 'Сравниваю онлайн-предзаказ, кассу в кофейне и интеграцию с мини-CRM.',
      reply: ['**Claude Opus 5.5:** Для живой кофейни с предзаказом и CRM лучше всего **Square POS** (единая очередь кассы и сайта) или **Stripe + Terminal**, если нужна полная кастомизация CRM.'],
      variants: {
        claude: {
          thinking: 'Сравниваю единую кассу против кастомного веб-чекаута.',
          reply: ['**Лучшее решение «всё в одном» — Square POS**\n\n- **Плюсы:** единая очередь для кассы и онлайн-предзаказа, терминал и печать чеков из коробки.\n- **Комиссия:** ~2.6% + $0.10 в зале, 2.9% + $0.30 онлайн.\n- **Минус:** меньше гибкости для нестандартных полей в своей CRM.'],
        },
        gpt: {
          thinking: 'Оцениваю скорость Apple Pay, вебхуки в CRM и контроль над витриной.',
          reply: ['**Максимум контроля под свою CRM — Stripe + Terminal**\n\n- **Плюсы:** предзаказ в 1 тап через Apple Pay, чистые вебхуки прямо в вашу базу гостей и штампов.\n- **Комиссия:** 2.9% + $0.30 онлайн, 2.7% + $0.05 на терминале.\n- **Нюанс:** +1 день на связку с экраном бариста и принтером.'],
        },
        deepseek: {
          thinking: 'Проверяю ограничения Paddle для офлайн-кофеен.',
          reply: ['**Важный подводный камень про Paddle:**\n\n- Paddle — Merchant of Record **только для цифрового софта/SaaS**, продавать физический кофе и самовывоз через него **нельзя**.\n- Он пригодится, только если потом решите продавать свою CRM другим кофейням по подписке.'],
        },
        alt: {
          thinking: 'Раскладываю выбор по масштабу кофейни.',
          reply: ['**Выбор по стадии (Gemini 3 Pro):**\n\n1. **1 точка, запуск за неделю:** Square POS + вебхуки в вашу мини-CRM.\n2. **Свой бренд / сеть кофеен:** Stripe Checkout + Terminal — полный контроль над базой гостей и программой лояльности.'],
        },
      },
      fuse: {
        thinking: 'Объединяю выводы всех 4 моделей — включая важную проверку DeepSeek про Paddle — и рисую радар.',
        reply: [
          '**Единый вывод из 4 моделей:**\n- **Paddle для кофе не подходит** — он разрешает только цифровой SaaS (пригодится, если продавать CRM другим кофейням).\n- **Быстрый запуск для 1 кофейни → Square POS** (единая очередь кассы и предзаказа, 2.6% + $0.10).\n- **Полный контроль витрины и CRM → Stripe + Terminal** (Apple Pay в 1 тап и прямые вебхуки в вашу базу гостей).',
          '```mermaid\nradar-beta\n  title Оплата для кофейни + CRM (4 модели)\n  axis КассаPOS, СвояCRM, ApplePay, Старт, Маржа\n  curve square["Square POS"]{96, 74, 88, 96, 84}\n  curve stripe["Stripe + Terminal"]{86, 98, 96, 80, 92}\n  curve paddle["Paddle (только SaaS)"]{15, 72, 82, 65, 70}\n```',
        ],
      },
    },
    uk: {
      title: 'Stripe vs Paddle vs Square POS',
      thinking: 'Порівнюю онлайн-передзамовлення, касу в кав’ярні й інтеграцію з міні-CRM.',
      reply: ['**Claude Opus 5.5:** Для кав’ярні з передзамовленням і CRM найкраще **Square POS** або **Stripe + Terminal** для повного контролю над CRM.'],
      variants: {
        claude: {
          thinking: 'Порівнюю єдину касу проти кастомного чекаута.',
          reply: ['**Найкраще «все в одному» — Square POS**\n\n- **Плюси:** єдина черга для каси й сайту, термінал і друк чеків із коробки.\n- **Комісія:** ~2.6% + $0.10 у залі, 2.9% + $0.30 онлайн.'],
        },
        gpt: {
          thinking: 'Оцінюю Apple Pay, вебхуки в CRM і контроль над вітриною.',
          reply: ['**Максимум контролю для CRM — Stripe + Terminal**\n\n- **Плюси:** передзамовлення в 1 тап через Apple Pay і чисті вебхуки просто у вашу базу гостей.\n- **Комісія:** 2.9% + $0.30 онлайн, 2.7% + $0.05 на терміналі.'],
        },
        deepseek: {
          thinking: 'Перевіряю обмеження Paddle для фізичної кав’ярні.',
          reply: ['**Важливий нюанс щодо Paddle:**\n\n- Paddle працює **лише для цифрового SaaS** — продавати фізичну каву через нього **не можна**.\n- Знадобиться, тільки якщо потім продаватимете свою CRM іншим кав’ярням.'],
        },
        alt: {
          thinking: 'Розкладаю вибір за масштабом.',
          reply: ['**Вибір за стадією (Gemini 3 Pro):**\n\n1. **1 кав’ярня, швидкий запуск:** Square POS + синхронізація з міні-CRM.\n2. **Мережа / свій бренд:** Stripe Checkout + Terminal — повне володіння базою гостей.'],
        },
      },
      fuse: {
        thinking: 'Зводжу висновки 4 моделей — включно з важливим зауваженням DeepSeek про Paddle — у радар.',
        reply: [
          '**Єдиний висновок із 4 моделей:**\n- **Paddle для кави не підходить** — лише для цифрового SaaS.\n- **Швидкий запуск для 1 кав’ярні → Square POS** (єдина черга каси й сайту).\n- **Повний контроль вітрини й CRM → Stripe + Terminal** (Apple Pay і прямі вебхуки в базу гостей).',
          '```mermaid\nradar-beta\n  title Оплата для кав’ярні + CRM (4 моделі)\n  axis КасаPOS, СвояCRM, ApplePay, Старт, Маржа\n  curve square["Square POS"]{96, 74, 88, 96, 84}\n  curve stripe["Stripe + Terminal"]{86, 98, 96, 80, 92}\n  curve paddle["Paddle (лише SaaS)"]{15, 72, 82, 65, 70}\n```',
        ],
      },
    },
  },
];

// Put the new flagship showcase + supporting scenarios first so they match immediately.
SCENARIOS.unshift(SHOWCASE_SCENARIO, ...EXTRA_SHOWCASE_SCENARIOS);

window.DemoScenarios = { seed, SCENARIOS, FALLBACK, INTRO_SCRIPT, IMPROVE, SHOWCASE_SCRIPT };
})();
