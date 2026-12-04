// Renders real interactive OpenGhost widgets (```widget) and SVG drawings (```mermaid) inside the website showcase.
(() => {
'use strict';

const now = Date.now();
const iso = days => {
  const d = new Date(now + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const ITEMS = {
  // ---- 8 Flagship Live Widgets ----
  pitch: {
    ru: '```widget\n{"kind":"pitch","title":"Ловушка 4-3-3 на бровке","meta":"Перетягивайте игроков · Play","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Ловушка","say":"Отдаём пас на правого защитника и захлопываем бровку втроём.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"ЦЗ переводит на правого защитника — вингер стартует по дуге.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"Форвард отсекает пас назад, «восьмёрка» накрывает опорника.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
    en: '```widget\n{"kind":"pitch","title":"4-3-3 Touchline Trap","meta":"Drag players · hit Play","formation":"4-3-3","against":"4-2-3-1","phases":[{"name":"Trap","say":"Bait the switch to their right-back, then snap shut.","ball":"them:RCB","us":{"ST":[75,38],"LW":[67,16],"LCM":[56,22],"CM":[48,34]},"passes":[["them:RCB","them:RB"]],"runs":[["ST",[80,26]],["LW",[74,11]]],"steps":[{"say":"RCB switches wide; LW jumps the touchline lane.","them":{"RB":[76,10]},"pass":["them:RCB","them:RB"],"us":{"LW":[73,12],"LCM":[64,18]}},{"say":"ST bends the run to kill the pass back.","us":{"ST":[80,24],"LCM":[68,20],"CM":[54,30]}}]}]}\n```',
  },
  code: {
    ru: '```widget\n{"kind":"code","lang":"python","title":"Поиск максимума","idea":"Держим лучший результат и обновляем его только когда находим больше.","code":["peaks = [12, 29, 18, 34]","best = peaks[0]","for h in peaks[1:]:","    if h > best:","        best = h","print(best)"],"steps":[{"line":1,"read":"сохраняем 4 высоты","say":"Список лежит в памяти.","set":{"peaks":[12,29,18,34]}},{"line":2,"read":"best начинается с 12","say":"Стартовый рекорд — первый элемент.","set":{"best":12},"at":{"peaks":0}},{"line":3,"read":"берём h = 29","say":"Смотрим следующий элемент.","set":{"h":29},"at":{"peaks":1}},{"line":4,"read":"29 > 12?","calc":["29 > 12","True"],"say":"Да — рекорд побит!"},{"line":5,"read":"best становится 29","say":"12 уходит, сохраняем 29.","set":{"best":29}},{"line":3,"read":"берём h = 18","say":"Двигаемся к индексу 2.","set":{"h":18},"at":{"peaks":2}},{"line":4,"read":"18 > 29?","calc":["18 > 29","False"],"say":"Нет — пропускаем строку.","ask":{"q":"Что станет с best при h = 18?","options":[{"t":"Заменится на 18","ok":false,"why":"18 меньше 29, условие if ложно."},{"t":"Останется 29","ok":true,"why":"Точно! Перезаписываем только большим числом."}]}},{"line":3,"read":"берём h = 34","say":"Последний элемент.","set":{"h":34},"at":{"peaks":3}},{"line":5,"read":"best становится 34","calc":["34 > 29","True"],"say":"Новый максимум найден!","set":{"best":34}},{"line":6,"read":"печатаем best","say":"Выводим 34.","out":"34"}]}\n```',
    en: '```widget\n{"kind":"code","lang":"python","title":"Find the highest peak","idea":"Hold the best number seen so far and swap only when a bigger one arrives.","code":["peaks = [12, 29, 18, 34]","best = peaks[0]","for h in peaks[1:]:","    if h > best:","        best = h","print(best)"],"steps":[{"line":1,"read":"store 4 heights","say":"Keep the list in memory.","set":{"peaks":[12,29,18,34]}},{"line":2,"read":"best starts at 12","say":"Seed best with the first item.","set":{"best":12},"at":{"peaks":0}},{"line":3,"read":"check h = 29","say":"Compare the next peak.","set":{"h":29},"at":{"peaks":1}},{"line":4,"read":"is 29 > 12?","calc":["29 > 12","True"],"say":"Yes — update best!"},{"line":5,"read":"best becomes 29","say":"12 drops out, 29 stays.","set":{"best":29}},{"line":3,"read":"check h = 18","say":"Move to index 2.","set":{"h":18},"at":{"peaks":2}},{"line":4,"read":"is 18 > 29?","calc":["18 > 29","False"],"say":"No — skip assignment.","ask":{"q":"What happens to best on h = 18?","options":[{"t":"Changes to 18","ok":false,"why":"18 is smaller than 29."},{"t":"Stays 29","ok":true,"why":"Exactly — only overwrite when larger."}]}},{"line":3,"read":"check h = 34","say":"Final element.","set":{"h":34},"at":{"peaks":3}},{"line":5,"read":"best becomes 34","calc":["34 > 29","True"],"say":"New highest peak!","set":{"best":34}},{"line":6,"read":"print best","say":"Output 34.","out":"34"}]}\n```',
  },
  text: {
    ru: '```widget\n{"kind":"text","title":"Перенести встречу за кофе","meta":"3 оттенка тона · кликните ниже","text":"Привет, Саш!\\n\\nУтром прилетела срочная задача — давай перенесём наш кофе с сегодняшнего дня на четверг в 10:00? Первый фильтр с меня.","variants":[{"label":"Естественнее","text":"Привет, Саш!\\n\\nУ меня утро немного поехало из-за срочной штуки — реально сдвинуть кофе на четверг в 10:00? Первый V60 с меня!"},{"label":"Короче","text":"Привет, Саш! Срочный завал утром — перенесём кофе на четверг в 10:00? Угощаю."},{"label":"Теплее","text":"Привет, Саш!\\n\\nОчень хотел спокойно увидеться сегодня, но неожиданно прилетела срочная задача. Получится перенести кофе на четверг в 10:00? С удовольствием угощу тебя первой воронкой!"}]}\n```',
    en: '```widget\n{"kind":"text","title":"Reschedule coffee politely","meta":"3 live tones · try switching below","text":"Hi Alex,\\n\\nSomething urgent landed on my desk this morning — could we move our coffee from today to Thursday at 10:00? First round of V60 is on me.","variants":[{"label":"More natural","text":"Hi Alex,\\n\\nMy morning just blew up a bit — any chance we could shift coffee to Thursday at 10:00? First V60 is on me!"},{"label":"Shorter","text":"Hi Alex — crazy morning here. Can we move coffee to Thursday at 10:00? My treat."},{"label":"Warmer","text":"Hi Alex,\\n\\nI was really looking forward to catching up today, but an urgent task just popped up. Would Thursday at 10:00 still work? First pour-over is on me!"}]}\n```',
  },
  weather: {
    ru: '```widget\n{"kind":"weather","place":"Лиссабон","now":{"day":0,"hour":14},"days":[{"name":"Пятница","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,26,25,24,23,21,19,18,17,16,16],"cond":"Ясно","wind":"14 км/ч"},{"name":"Суббота","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Бриз","wind":"19 км/ч"},{"name":"Воскресенье","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Солнечно","wind":"11 км/ч"}],"pills":[{"label":"Рассвет 07:12","tone":"day"},{"label":"Закат 19:46","tone":"sunset"},{"label":"Океан 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
    en: '```widget\n{"kind":"weather","place":"Lisbon","now":{"day":0,"hour":14},"days":[{"name":"Friday","hours":[15,15,14,14,14,14,15,16,18,20,22,23,24,25,26,25,24,23,21,19,18,17,16,16],"cond":"Sunny","wind":"14 km/h"},{"name":"Saturday","hours":[14,14,13,13,13,14,15,16,18,19,21,22,23,24,24,23,22,21,19,18,17,16,15,15],"cond":"Breezy","wind":"19 km/h"},{"name":"Sunday","hours":[15,14,14,14,14,14,15,17,19,21,23,24,25,26,26,25,24,22,20,19,18,17,16,16],"cond":"Clear","wind":"11 km/h"}],"pills":[{"label":"Sunrise 07:12","tone":"day"},{"label":"Sunset 19:46","tone":"sunset"},{"label":"Ocean 18°","tone":"sea"}],"source":"Open-Meteo.com"}\n```',
  },
  recipe: {
    ru: '```widget\n{"kind":"recipe","title":"Рамен сёю (база + тарэ)","meta":"45 мин · прозрачный бульон","servings":4,"ingredients":[{"name":"Куриный бульон даси","amount":1400,"unit":"мл"},{"name":"Лапша для рамена свежая","amount":520,"unit":"г"},{"name":"Соевый соус сёю (тарэ)","amount":120,"unit":"мл"},{"name":"Свинина тясю слайсами","amount":320,"unit":"г"},{"name":"Яйца категории C1","amount":4,"unit":"шт"}]}\n```\n\n```widget\n{"kind":"timer","id":"pv-egg","label":"Яйцо адзитама (в кипяток)","seconds":390,"started":' + now + ',"paused":' + now + '}\n```',
    en: '```widget\n{"kind":"recipe","title":"Shoyu ramen (broth & tare)","meta":"45 min · clear dashi","servings":4,"ingredients":[{"name":"Chicken-kombu dashi","amount":1400,"unit":"ml"},{"name":"Fresh wavy noodles","amount":520,"unit":"g"},{"name":"Shoyu soy sauce","amount":120,"unit":"ml"},{"name":"Sliced pork chashu","amount":320,"unit":"g"},{"name":"Large cold eggs","amount":4,"unit":"pcs"}]}\n```\n\n```widget\n{"kind":"timer","id":"pv-egg","label":"Ajitsuke egg (rolling boil)","seconds":390,"started":' + now + ',"paused":' + now + '}\n```',
  },
  split: {
    ru: '```widget\n{"kind":"split","title":"Пятничная пицца и вино","total":148,"currency":"EUR","people":5,"tip":12,"tips":[0,10,12,15,20]}\n```',
    en: '```widget\n{"kind":"split","title":"Friday pizza & wine","total":148,"currency":"EUR","people":5,"tip":12,"tips":[0,10,12,15,20]}\n```',
  },
  loan: {
    ru: '```widget\n{"kind":"loan","title":"Ипотека · расчёт","currency":"EUR","amount":240000,"years":20,"rate":3.8,"min":80000,"max":600000,"step":5000,"maxYears":30,"maxRate":12}\n```',
    en: '```widget\n{"kind":"loan","title":"Apartment mortgage","currency":"EUR","amount":240000,"years":20,"rate":3.8,"min":80000,"max":600000,"step":5000,"maxYears":30,"maxRate":12}\n```',
  },
  workout: {
    ru: '```widget\n{"kind":"workout","title":"Силовая с гирей · 35 мин","rest":75,"exercises":[{"name":"Присед с гирей у груди","sets":3,"reps":"10","weight":"16 кг"},{"name":"Тяга в наклоне","sets":3,"reps":"12","weight":"свой вес"},{"name":"Жим гири вверх","sets":3,"reps":"8 / рука","weight":"12 кг"}]}\n```',
    en: '```widget\n{"kind":"workout","title":"Kettlebell session · 35 min","rest":75,"exercises":[{"name":"Goblet squat","sets":3,"reps":"10","weight":"16 kg"},{"name":"Incline / ring row","sets":3,"reps":"12","weight":"BW"},{"name":"Overhead press","sets":3,"reps":"8 / side","weight":"12 kg"}]}\n```',
  },

  // ---- 8 Flagship Drawings ----
  route: {
    ru: '```mermaid\nroute\n  title Выходные в Лиссабоне\n  День 1 · Алфама и Шиаду\n  Трамвай 28E (Martim Moniz) | 07:15 | Пустой вагон до Graça\n    пешком | 18 мин | тихие лестницы вниз\n  Fábrica Coffee Roasters | 09:10 | Кения V60 и паштел-де-ната\n    пешком | 22 мин | через площадь Шиаду\n  Senhora do Monte | 19:15 | Мягкий свет на закате\n  День 2 · Синтра\n  Quinta da Regaleira | 08:40 | Первый поезд с Rossio\n    поезд | 40 мин | 28 км\n```',
    en: '```mermaid\nroute\n  title Weekend in Lisbon\n  Day 1 · Alfama & Chiado\n  Tram 28E (Martim Moniz) | 07:15 | Empty car up to Graça\n    walk | 18 min | quiet tiled stairs\n  Fábrica Coffee Roasters | 09:10 | Kenya V60 & warm nata\n    walk | 22 min | across Chiado\n  Senhora do Monte | 19:15 | Golden sunset overlook\n  Day 2 · Sintra\n  Quinta da Regaleira | 08:40 | First train from Rossio\n    train | 40 min | 28 km\n```',
  },
  candlestick: {
    ru: '```mermaid\ncandlestick\n  title BTC/USD · Дневные свечи\n  ma 5\n  2026-11-24, 86400, 88200, 85900, 87900, 1420\n  2026-11-25, 87900, 89500, 87200, 89100, 1680\n  2026-11-26, 89100, 89800, 87800, 88600, 1190\n  2026-11-27, 88600, 91300, 88400, 90900, 1890\n  2026-11-28, 90900, 91900, 89900, 90400, 1340\n  2026-11-29, 90400, 92600, 90100, 92400, 1760\n  2026-11-30, 92400, 93100, 91200, 91800, 1280\n  2026-12-01, 91800, 93900, 91600, 93500, 1940\n  2026-12-02, 93500, 94700, 92900, 94280, 2110\n```',
    en: '```mermaid\ncandlestick\n  title BTC/USD · Daily candles\n  ma 5\n  2026-11-24, 86400, 88200, 85900, 87900, 1420\n  2026-11-25, 87900, 89500, 87200, 89100, 1680\n  2026-11-26, 89100, 89800, 87800, 88600, 1190\n  2026-11-27, 88600, 91300, 88400, 90900, 1890\n  2026-11-28, 90900, 91900, 89900, 90400, 1340\n  2026-11-29, 90400, 92600, 90100, 92400, 1760\n  2026-11-30, 92400, 93100, 91200, 91800, 1280\n  2026-12-01, 91800, 93900, 91600, 93500, 1940\n  2026-12-02, 93500, 94700, 92900, 94280, 2110\n```',
  },
  wireframe: {
    ru: '```mermaid\nwireframe\n  title Пекарня «Корка и Соль»\n  nav Корка и Соль\n    links Хлеб, Часы, Предзаказ\n    button Выпечка дня\n  hero Тёплый хлеб к 07:30\n    text Ремесленные буханки на закваске, узелки с кардамоном и фильтр-кофе.\n    button Отложить буханку\n    image\n  features Сегодня из печи\n    Тартин: 36 ч расстойки · 5.50 €\n    Кардамон: топлёное масло · 3.80 €\n    Фильтр: мытая Эфиопия · 3.50 €\n```',
    en: '```mermaid\nwireframe\n  title Crumb & Salt Bakery\n  nav Crumb & Salt\n    links Loaves, Hours, Order\n    button Today’s bake\n  hero Warm sourdough at 07:30\n    text Long-fermented country loaves, cardamom buns and washed filter coffee.\n    button Reserve a loaf\n    image\n  features Fresh from stone deck\n    Country rye: 36h cold proof · €5.50\n    Cardamom knot: brown butter · €3.80\n    Morning V60: washed Ethiopia · €3.50\n```',
  },
  sankey: {
    ru: '```mermaid\nsankey-beta\nЗарплата,База,2100\nЗарплата,Сбережения,1250\nЗарплата,Радости,850\nПет-проект,Сбережения,480\nПет-проект,Радости,220\nБаза,Аренда,1280\nБаза,Еда,540\nБаза,Счета,280\nСбережения,Индекс ETF,1200\nСбережения,Подушка,530\nРадости,Поездки,620\nРадости,Кофе и ужины,450\n```',
    en: '```mermaid\nsankey-beta\nSalary,Essentials,2100\nSalary,Savings,1250\nSalary,Joy & travel,850\nSide app,Savings,480\nSide app,Joy & travel,220\nEssentials,Rent,1280\nEssentials,Groceries,540\nEssentials,Bills,280\nSavings,Index ETF,1200\nSavings,Cash buffer,530\nJoy & travel,Trips,620\nJoy & travel,Dining,450\n```',
  },
  invoice: {
    ru: '```mermaid\ninvoice\n  title Счёт за октябрь\n  currency EUR\n  locale en-US\n  number INV-2026-104 | 2026-10-31\n  from Atelier Kite | EU 408192\n  to Studio Nord GmbH | DE 29844102\n  due 2026-11-15\n  status paid\n  Дизайн системы экранов | 18 | 95 | 1710\n  Интерактивный прототип | 12 | 95 | 1140\n  Ревью вёрстки | 6 | 95 | 570\n  tax VAT 19% | 649.80\n  total 4069.80\n  payable 4069.80\n```',
    en: '```mermaid\ninvoice\n  title October invoice\n  currency EUR\n  locale en-US\n  number INV-2026-104 | 2026-10-31\n  from Atelier Kite | EU 408192\n  to Studio Nord GmbH | DE 29844102\n  due 2026-11-15\n  status paid\n  Design system screens | 18 | 95 | 1710\n  Interactive prototype | 12 | 95 | 1140\n  Motion & UI review | 6 | 95 | 570\n  tax VAT 19% | 649.80\n  total 4069.80\n  payable 4069.80\n```',
  },
  files: {
    ru: '```mermaid\nfiles\n  title kite-app\n  path ~/Code/kite-app\n  src/ | 9 файлов | сегодня 11:20\n    forecast.ts | 14.2 KB | сегодня 11:20\n    rain-curve.tsx | 9.8 KB | сегодня 10:42\n    palette.css | 4.1 KB | вчера\n  assets/ | 18 файлов | 2 дня назад\n    icon-1024.png | 412 KB | 2 дня назад\n  package.json | 1.3 KB | 5 дней назад\n  README.md | 2.8 KB | вчера\n```',
    en: '```mermaid\nfiles\n  title kite-app\n  path ~/Code/kite-app\n  src/ | 9 items | today 11:20\n    forecast.ts | 14.2 KB | today 11:20\n    rain-curve.tsx | 9.8 KB | today 10:42\n    palette.css | 4.1 KB | yesterday\n  assets/ | 18 items | 2 days ago\n    icon-1024.png | 412 KB | 2 days ago\n  package.json | 1.3 KB | 5 days ago\n  README.md | 2.8 KB | yesterday\n```',
  },
  radar: {
    ru: '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Тишина, Порты, Цена/RAM, Мобильность, Стол\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
    en: '```mermaid\nradar-beta\n  title Mac mini M4 vs MacBook Air 15\n  axis Silence, Ports, Value/RAM, Mobility, Desk\n  curve mini["Mac mini M4"]{92, 95, 94, 25, 96}\n  curve air["MacBook Air 15"]{100, 58, 72, 96, 78}\n```',
  },
  plan: {
    ru: '```mermaid\nplan\n  title Финальный спринт Kite\n  Готово\n    График осадков | плавная кривая\n    Тёмная тема | матовый графит\n  В работе\n    Виджет на экран | 2 размера\n    Скриншоты стора | EN + RU\n  Перед релизом\n    Страница приватности | 1 абзац\n    Сборка TestFlight | прогон iOS\n```',
    en: '```mermaid\nplan\n  title Kite final sprint\n  Done\n    Rain curve | smooth stroke\n    Dark theme | matte graphite\n  In progress\n    Home widget | 2 sizes\n    Store screens | EN + RU\n  Before release\n    Privacy note | 1 paragraph\n    TestFlight RC | iOS smoke\n```',
  },

  // ---- Bonus Live Interactive Pills ----
  clocks: {
    ru: '```widget\n{"kind":"clocks","title":"Мировые часы (±12 ч слайдер)","cities":[{"name":"Лиссабон","tz":"Europe/Lisbon"},{"name":"Берлин","tz":"Europe/Berlin"},{"name":"Нью-Йорк","tz":"America/New_York"},{"name":"Киото","tz":"Asia/Tokyo"}]}\n```',
    en: '```widget\n{"kind":"clocks","title":"World clocks (±12 h slider)","cities":[{"name":"Lisbon","tz":"Europe/Lisbon"},{"name":"Berlin","tz":"Europe/Berlin"},{"name":"New York","tz":"America/New_York"},{"name":"Kyoto","tz":"Asia/Tokyo"}]}\n```',
  },
  currency: {
    ru: '```widget\n{"kind":"currency","title":"Конвертер валют","base":"EUR","amount":1250,"rates":{"EUR":1,"USD":1.085,"GBP":0.842,"CHF":0.941},"names":{"EUR":"Евро","USD":"Доллар США","GBP":"Фунт","CHF":"Франк"}}\n```',
    en: '```widget\n{"kind":"currency","title":"Currency converter","base":"EUR","amount":1250,"rates":{"EUR":1,"USD":1.085,"GBP":0.842,"CHF":0.941},"names":{"EUR":"Euro","USD":"US Dollar","GBP":"Pound","CHF":"Swiss Franc"}}\n```',
  },
  flight: {
    ru: '```widget\n{"kind":"flight","airline":"TAP Air Portugal","number":"TP 571","from":{"code":"FRA","city":"Франкфурт","time":"09:15"},"to":{"code":"LIS","city":"Лиссабон","time":"11:25"},"status":"В воздухе · вовремя","state":"air","progress":0.64,"gate":"A24","terminal":"T1","baggage":"Лента 7","note":"До посадки 1 ч 08 мин"}\n```',
    en: '```widget\n{"kind":"flight","airline":"TAP Air Portugal","number":"TP 571","from":{"code":"FRA","city":"Frankfurt","time":"09:15"},"to":{"code":"LIS","city":"Lisbon","time":"11:25"},"status":"In the air · on time","state":"air","progress":0.64,"gate":"A24","terminal":"T1","baggage":"Belt 7","note":"1 h 08 m remaining"}\n```',
  },
  players: {
    ru: '```widget\n{"kind":"players","title":"Сравнение «восьмёрок»","meta":"Сезон 2025/26","players":[{"name":"Педри","meta":"Барселона · ЦП","rating":89,"stats":{"Скорость":79,"Удар":73,"Пас":89,"Дриблинг":91,"Отбор":72,"Физика":74}},{"name":"Витинья","meta":"ПСЖ · ЦП","rating":88,"stats":{"Скорость":80,"Удар":79,"Пас":87,"Дриблинг":89,"Отбор":77,"Физика":73}}]}\n```',
    en: '```widget\n{"kind":"players","title":"Midfield #8 comparison","meta":"2025/26","players":[{"name":"Pedri","meta":"Barcelona · CM","rating":89,"stats":{"Pace":79,"Shooting":73,"Passing":89,"Dribbling":91,"Defending":72,"Physical":74}},{"name":"Vitinha","meta":"PSG · CM","rating":88,"stats":{"Pace":80,"Shooting":79,"Passing":87,"Dribbling":89,"Defending":77,"Physical":73}}]}\n```',
  },
  budget: {
    ru: '```widget\n{"kind":"budget","title":"Бюджет на 3 дня","currency":"EUR","people":2,"items":[{"name":"Отель (2 ночи)","amount":290,"min":160,"max":520,"step":10},{"name":"Кофе и ужины","amount":210,"min":120,"max":420,"step":10},{"name":"Транспорт","amount":46,"min":20,"max":110,"step":2},{"name":"Билеты и мелочи","amount":74,"min":20,"max":200,"step":5}]}\n```',
    en: '```widget\n{"kind":"budget","title":"3-day trip budget","currency":"EUR","people":2,"items":[{"name":"Boutique stay (2 nights)","amount":290,"min":160,"max":520,"step":10},{"name":"Coffee & dinners","amount":210,"min":120,"max":420,"step":10},{"name":"Transit","amount":46,"min":20,"max":110,"step":2},{"name":"Tickets & gifts","amount":74,"min":20,"max":200,"step":5}]}\n```',
  },
  spending: {
    ru: '```widget\n{"kind":"spending","title":"Траты за неделю","meta":"Лимит €380","currency":"EUR","budget":380,"categories":[{"name":"Продукты","amount":128},{"name":"Кофейни","amount":74},{"name":"Транспорт","amount":38},{"name":"Дом","amount":52},{"name":"Подписки","amount":26}]}\n```',
    en: '```widget\n{"kind":"spending","title":"Weekly spending","meta":"Target €380","currency":"EUR","budget":380,"categories":[{"name":"Groceries","amount":128},{"name":"Coffee & dining","amount":74},{"name":"Transit","amount":38},{"name":"Home","amount":52},{"name":"Subscriptions","amount":26}]}\n```',
  },
  poll: {
    ru: '```widget\n{"kind":"poll","question":"Что смотрим вечером?","options":[{"text":"Достать ножи","note":"уютный детектив","votes":4},{"text":"Прошлые жизни","note":"тихое красивое кино","votes":3},{"text":"Классика Ghibli","note":"Порко Россо или Кики","votes":2}]}\n```',
    en: '```widget\n{"kind":"poll","question":"What are we watching tonight?","options":[{"text":"Knives Out","note":"cozy whodunit","votes":4},{"text":"Past Lives","note":"quiet & gorgeous","votes":3},{"text":"Studio Ghibli","note":"Porco Rosso or Kiki","votes":2}]}\n```',
  },
  market: {
    ru: '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91200,91680,91420,92250,92940,92600,93480,94280],"1W":[86400,87900,89100,88600,90900,92400,94280],"1M":[78200,80400,79900,83500,85800,88900,91200,94280]},"source":"Demo feed"}\n```',
    en: '```widget\n{"kind":"market","name":"Bitcoin","symbol":"BTC/USD","currency":"USD","series":{"1D":[91200,91680,91420,92250,92940,92600,93480,94280],"1W":[86400,87900,89100,88600,90900,92400,94280],"1M":[78200,80400,79900,83500,85800,88900,91200,94280]},"source":"Demo feed"}\n```',
  },
  countdown: {
    ru: '```widget\n{"kind":"countdown","title":"Релиз Kite 1.0","meta":"App Store & TestFlight","from":"' + iso(-6) + '","to":"' + iso(14) + '"}\n```',
    en: '```widget\n{"kind":"countdown","title":"Kite 1.0 launch","meta":"App Store & TestFlight","from":"' + iso(-6) + '","to":"' + iso(14) + '"}\n```',
  },
  metrics: {
    ru: '```mermaid\nmetrics\n  title Сводка на утро\n  Сон | 7ч 42м | +28м good | 6.8, 7.1, 7.2, 7.7\n  Фокус-окно | 3.5 ч | до 13:00 | good\n  Непрочитанные | 4 письма | -11 good\n  Вода вчера | 2.1 л | of 2.4\n```',
    en: '```mermaid\nmetrics\n  title Morning snapshot\n  Sleep | 7h 42m | +28m good | 6.8, 7.1, 7.2, 7.7\n  Focus block | 3.5 h | until 13:00 | good\n  Unread mail | 4 threads | -11 good\n  Hydration | 2.1 L | of 2.4\n```',
  },
  parts: {
    ru: '```mermaid\nparts\n  title Апгрейд дубового стола\n  Кронштейн | Ergotron LX Silver | +22 см глубины | 139 € | good\n  Подставки | Kanto S2 Tilted | наклон +16° | 34 € | good\n  Кабель-лоток | Felt Under-desk | без сверления | 38 € | good\n  Лампа | Quntis Pro+ Remote | 3000K без бликов | 79 € | good\n  total\n```',
    en: '```mermaid\nparts\n  title Calm oak desk upgrade\n  Monitor arm | Ergotron LX Silver | +22 cm depth | €139 | good\n  Speaker stands | Kanto S2 Tilted | +16° tilt | €34 | good\n  Cable tray | Felt Under-desk | no drilling | €38 | good\n  Light bar | Quntis Pro+ Remote | warm 3000K | €79 | good\n  total\n```',
  },
};

const stage = document.getElementById('pv-stage');
const params = new URLSearchParams(location.search);
let currentKey = params.get('key') || 'pitch';
let currentLang = params.get('lang') === 'ru' ? 'ru' : 'en';
let currentTheme = params.get('theme') === 'dark' ? 'dark' : 'light';
const isShot = params.get('shot') === '1';

function reportSize() {
  if (window.parent === window) return;
  const h = Math.ceil(stage.getBoundingClientRect().height + 44);
  try { window.parent.postMessage({ type: 'og-preview-size', key: currentKey, height: Math.max(240, Math.min(620, h)) }, '*'); } catch {}
}

function render(key, lang, theme, animate = false) {
  currentKey = ITEMS[key] ? key : 'pitch';
  currentLang = lang === 'ru' ? 'ru' : 'en';
  currentTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = currentTheme;
  document.documentElement.lang = currentLang;
  if (window.I18n && window.I18n.lang !== currentLang) {
    try { window.I18n.set?.(currentLang); } catch {}
  }

  const paint = () => {
    stage.textContent = '';
    const md = ITEMS[currentKey][currentLang] || ITEMS[currentKey].en;
    window.StreamView.render(stage, md);
    requestAnimationFrame(() => {
      stage.classList.remove('is-swap');
      reportSize();
      setTimeout(reportSize, 180);
    });
  };

  if (animate && !isShot) {
    stage.classList.add('is-swap');
    setTimeout(paint, 140);
  } else {
    paint();
  }
}

window.addEventListener('message', event => {
  const d = event.data;
  if (!d || d.type !== 'og-preview') return;
  const nextKey = d.key || currentKey;
  const nextLang = d.lang || currentLang;
  const nextTheme = d.theme || currentTheme;
  const animate = nextKey !== currentKey || nextLang !== currentLang;
  render(nextKey, nextLang, nextTheme, animate);
});

if ('ResizeObserver' in window) {
  new ResizeObserver(reportSize).observe(stage);
}
window.addEventListener('DOMContentLoaded', () => render(currentKey, currentLang, currentTheme, false));
document.addEventListener('touchstart', () => {}, { passive: true });
if (document.readyState !== 'loading') render(currentKey, currentLang, currentTheme, false);
})();
