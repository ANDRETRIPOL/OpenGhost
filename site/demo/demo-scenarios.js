// What is in the website's demo: the ready chats with their notes, the routines, the calendar and the memory, and the
// answers given when something is asked. English, Russian and Ukrainian. It is the workspace of someone who builds a
// first robot at home and is into AI. The tour (demo.js) shows one evening of theirs: a scheme of attention from 2017 and
// two models asked about it, a note, a chat beside with a video and a song, and then GPT-2 on a server of their own.
(() => {
'use strict';

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const LANGS = ['en', 'ru', 'uk'];
const wordsOf = lang => { const k = Math.max(0, LANGS.indexOf(lang)); return (...all) => all[k] ?? all[0]; };
const widget = value => '```widget\n' + JSON.stringify(value) + '\n```';
const drawing = lines => '```mermaid\n' + lines.join('\n') + '\n```';
const isoDate = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function nextAt(now, time, weekday = null) {
  const d = new Date(now), [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  if (weekday !== null) d.setDate(d.getDate() + (weekday - d.getDay() + 7) % 7);
  if (d.getTime() <= now) d.setDate(d.getDate() + (weekday === null ? 1 : 7));
  return d.getTime();
}

const CLAUDE = 'anthropic:claude-opus-5-5', GPT = 'openai:gpt-5.2', GROK = 'openrouter:x-ai/grok-4';
const slot = (id, model, effort) => ({ id, model, effort, speed: 'standard' });
const TRIO = [slot('s1', CLAUDE, 'high'), slot('s2', GPT, 'medium'), slot('s3', GROK, 'high')];
const NAMES = { [CLAUDE]: 'Claude Opus 5.5', [GPT]: 'GPT-5.2', [GROK]: 'Grok 4' };

// ---- The tour: what is typed in it, in its order
const TOUR = {
  en: {
    tips: { two: 'Add a second model', best: 'The best of both in one answer', note: 'A note of your own', side: 'A second chat beside', mini: 'Ask aside, in a mini chat', music: 'And now a model for music', ghost: 'To Ghost: now the agent works', edit: 'Drawings can be edited', marks: 'Marks right on the picture', plan: 'The plan of the work', helpers: 'Two helpers at work' },
    ask: 'Explain the attention on this scheme in plain words', note: ['Try GPT-2 at home', 'It has 12 layers, 12 heads of attention in each'],
    video: 'A walk through Tokyo in the evening, neon and wet asphalt', song: 'A song for the road, with a banjo', mini: 'How big is GPT-2?',
    edit: '12 heads of attention', marks: ['Here I type the beginning', 'And here I see what it thinks of'],
    serve: 'Run GPT-2 from Hugging Face on my server and make a page for it as in my drawing', thanks: 'Thank you! I would have forgotten the server for sure',
  },
  ru: {
    tips: { two: 'Добавляем вторую модель', best: 'Лучшее из двух в один ответ', note: 'Своя заметка', side: 'Второй чат рядом', mini: 'Спросить попутно в мини-чате', music: 'Теперь модель для музыки', ghost: 'В Ghost: дальше работает агент', edit: 'Рисунок можно править', marks: 'Пометки прямо на картинке', plan: 'План работы', helpers: 'Два помощника за работой' },
    ask: 'Объясни внимание на этой схеме простыми словами', note: ['Попробовать GPT-2 у себя', 'В ней 12 слоёв, в каждом 12 голов внимания'],
    video: 'Прогулка по вечернему Токио, неон и мокрый асфальт', song: 'Песня в дорогу, под банджо', mini: 'Сколько весит GPT-2?',
    edit: '12 голов внимания', marks: ['Сюда я пишу начало', 'А тут видно, о чём она думает'],
    serve: 'Запусти GPT-2 с Hugging Face на моём сервере и сделай к ней страницу, как на моём рисунке', thanks: 'Спасибо! Про сервер и правда легко забыть',
  },
  uk: {
    tips: { two: 'Додаємо другу модель', best: 'Найкраще з двох в одну відповідь', note: 'Своя нотатка', side: 'Другий чат поруч', mini: 'Запитати побіжно в міні-чаті', music: 'Тепер модель для музики', ghost: 'У Ghost: далі працює агент', edit: 'Малюнок можна правити', marks: 'Позначки просто на картинці', plan: 'План роботи', helpers: 'Два помічники за роботою' },
    ask: 'Поясни увагу на цій схемі простими словами', note: ['Спробувати GPT-2 у себе', 'У ній 12 шарів, у кожному 12 голів уваги'],
    video: 'Прогулянка вечірнім Токіо, неон і мокрий асфальт', song: 'Пісня в дорогу, під банджо', mini: 'Скільки важить GPT-2?',
    edit: '12 голів уваги', marks: ['Сюди я пишу початок', 'А тут видно, про що вона думає'],
    serve: 'Запусти GPT-2 з Hugging Face на моєму сервері й зроби до неї сторінку, як на моєму малюнку', thanks: 'Дякую! Про сервер і справді легко забути',
  },
};

// What one word takes from another, in per cent; the example is made simple.
const lookTable = w => drawing(['heatmap', `  title ${w('Which word looks at which, %', 'Кто на кого смотрит, %', 'Хто на кого дивиться, %')}`, `  cols ${w('cat, tired, it, slept', 'кошка, устала, она, уснула', 'кішка, втомилася, вона, заснула')}`, `  ${w('cat', 'кошка', 'кішка')} | 58 | 19 | 9 | 14`, `  ${w('tired', 'устала', 'втомилася')} | 46 | 31 | 12 | 11`, `  ${w('it', 'она', 'вона')} | 67 | 18 | 6 | 9`, `  ${w('slept', 'уснула', 'заснула')} | 39 | 28 | 17 | 16`]);
const scheme = w => drawing(['graph LR', `  A[${w('Your text', 'Ваш текст', 'Ваш текст')}] --> B[${w('Numbers', 'Числа', 'Числа')}]`, `  B --> C[${w('Attention', 'Внимание', 'Увага')}]`, `  C --> D((${w('Next word', 'Следующее слово', 'Наступне слово')}))`]);
// The sum itself, a step at a time: how alike the words are, then shares of one whole.
const softmax = w => widget({
  kind: 'code', lang: 'python', title: w('Attention in five lines', 'Внимание в пять строк', 'Увага в п’ять рядків'), idea: w('How much of each word does “it” take?', 'Сколько «она» берёт от каждого слова?', 'Скільки «вона» бере від кожного слова?'),
  code: ['from math import exp', w('words = ["cat", "tired", "slept"]', 'words = ["кошка", "устала", "уснула"]', 'words = ["кішка", "втомилася", "заснула"]'), 'alike = [2.0, 0.7, 0.0]', 'total = sum(exp(a) for a in alike)', 'share = [exp(a) / total for a in alike]'],
  steps: [
    { line: 2, read: w('three words', 'три слова', 'три слова'), say: w('The words “it” can look at.', 'Слова, на которые может смотреть «она».', 'Слова, на які може дивитися «вона».') },
    { line: 3, read: w('how alike they are', 'насколько они похожи', 'наскільки вони схожі'), say: w('The network has found that “cat” suits best.', 'Сеть нашла, что лучше всего подходит «кошка».', 'Мережа знайшла, що найкраще пасує «кішка».') },
    { line: 4, read: w('all together', 'всё вместе', 'усе разом'), calc: ['sum(exp(a) for a in alike)', '7.39 + 2.01 + 1.0', '10.4'], say: w('What is large becomes much larger.', 'Большое становится намного больше.', 'Велике стає набагато більшим.') },
    { line: 5, read: w('a share for each', 'доля для каждого', 'частка для кожного'), calc: ['exp(a) / total', '7.39 / 10.4', '0.71'], say: w('“It” takes 71% from the cat. So it knows who slept.', '«Она» берёт 71% от кошки. Так сеть понимает, кто уснул.', '«Вона» бере 71% від кішки. Так мережа розуміє, хто заснув.'), set: { share: [0.71, 0.19, 0.1] } },
  ],
});

// Two answers to the scheme, and one made of them.
const answerOf = {
  claude: w => [
    w('### Every word looks at the others', '### Каждое слово смотрит на другие', '### Кожне слово дивиться на інші'),
    w('*The cat was tired, so **it** slept.* Who is “it”? Attention finds out:', '*Кошка устала, и **она** уснула.* Кто «она»? Это выясняет внимание:', '*Кішка втомилася, і **вона** заснула.* Хто «вона»? Це з’ясовує увага:'),
    drawing(['bars', `  title ${w('What “it” looks at', 'На что смотрит «она»', 'На що дивиться «вона»')}`, `  ${w('cat', 'кошка', 'кішка')} | 67%`, `  ${w('tired', 'устала', 'втомилася')} | 18%`, `  ${w('slept', 'уснула', 'заснула')} | 9%`]),
  ],
  gpt: w => [
    w('### Three roles: Q, K and V', '### Три роли: Q, K и V', '### Три ролі: Q, K і V'),
    w('It is like a search in a library:', 'Это как поиск в библиотеке:', 'Це як пошук у бібліотеці:'),
    drawing(['graph LR', `  Q[${w('Q: I look for', 'Q: что ищу', 'Q: що шукаю')}] --> M((${w('Alike?', 'Похоже?', 'Схоже?')}))`, `  K[${w('K: on the spine', 'K: корешок', 'K: корінець')}] --> M`, `  M --> V[${w('V: I take', 'V: что беру', 'V: що беру')}]`]),
  ],
  best: w => [
    w('### Attention in plain words', '### Внимание простыми словами', '### Увага простими словами'),
    w('**Each word looks at the others and takes the most from those that matter to it.** This was described in 2017, and nearly every language model has been built on it since.', '**Каждое слово смотрит на остальные и берёт больше от тех, что для него важны.** Это описали в 2017 году, и с тех пор на этом стоят почти все языковые модели.', '**Кожне слово дивиться на інші й бере більше від тих, що для нього важливі.** Це описали 2017 року, і відтоді на цьому стоять майже всі мовні моделі.'),
    scheme(w),
    lookTable(w),
    w('And here is the whole sum. Go through it step by step:', 'А вот и весь расчёт. Пройдите по шагам:', 'А ось і весь розрахунок. Пройдіть крок за кроком:'),
    softmax(w),
  ],
};
function attention(lang) {
  const w = wordsOf(lang);
  return {
    title: w('Attention, 2017', 'Внимание, 2017', 'Увага, 2017'),
    thinking: w('A scheme of attention: Q, K, V.', 'Схема внимания: Q, K, V.', 'Схема уваги: Q, K, V.'),
    reply: answerOf.best(w),
    variants: {
      claude: { thinking: w('One sentence will show it.', 'Покажу на одной фразе.', 'Покажу на одному реченні.'), reply: answerOf.claude(w) },
      gpt: { thinking: w('What the three letters are.', 'Что значат три буквы.', 'Що означають три літери.'), reply: answerOf.gpt(w) },
    },
    fuse: { thinking: w('Putting the two together.', 'Собираю два ответа в один.', 'Збираю дві відповіді в одну.'), reply: answerOf.best(w) },
  };
}
const mini = lang => {
  const w = wordsOf(lang);
  return { title: 'GPT-2', thinking: '', reply: [w('**548 MB.** It has 124 million parameters: it will run even on a laptop.', '**548 МБ.** В ней 124 миллиона параметров: пойдёт даже на ноутбуке.', '**548 МБ.** У ній 124 мільйони параметрів: піде навіть на ноутбуці.')] };
};

// GPT-2 on the user's server: a plan, two helpers, the proof, and a routine that turns the server off.
function serve(lang) {
  const w = wordsOf(lang);
  return {
    title: w('GPT-2 on my server', 'GPT-2 на моём сервере', 'GPT-2 на моєму сервері'),
    thinking: w('A model, a page for it, and the server costs money by the hour.', 'Модель, страница к ней, и сервер берёт деньги за каждый час.', 'Модель, сторінка до неї, і сервер бере гроші за кожну годину.'),
    steps: [
      {
        reply: [w('First a plan, so that you see how it goes.', 'Сначала план, чтобы вы видели, как идёт дело.', 'Спершу план, щоб ви бачили, як іде справа.')],
        calls: [{ name: 'plan', args: { action: 'start', steps: w(['Download GPT-2 and start it', 'Make the page from the drawing', 'Check the answer', 'Turn the server off in time'], ['Скачать GPT-2 и запустить', 'Сделать страницу по рисунку', 'Проверить ответ', 'Вовремя выключить сервер'], ['Завантажити GPT-2 і запустити', 'Зробити сторінку за малюнком', 'Перевірити відповідь', 'Вчасно вимкнути сервер']) } }],
      },
      {
        wait: 'plan',
        reply: [w('Two helpers will be quicker: one brings the model up, the other makes the page.', 'Вдвоём быстрее: один помощник поднимет модель, другой сделает страницу.', 'Удвох швидше: один помічник підніме модель, другий зробить сторінку.')],
        calls: [
          { name: 'spawn_agent', args: { task_name: w('Model', 'Модель', 'Модель'), message: w('Download openai-community/gpt2 from Hugging Face and start it on the server, port 8000.', 'Скачать openai-community/gpt2 с Hugging Face и запустить на сервере, порт 8000.', 'Завантажити openai-community/gpt2 з Hugging Face і запустити на сервері, порт 8000.'), model: GPT, effort: 'medium' } },
          { name: 'spawn_agent', args: { task_name: w('Page', 'Страница', 'Сторінка'), message: w('Make the page as in the user’s drawing: a line to type in, and five bars with the next words under it.', 'Сделать страницу по рисунку: строка для ввода, а под ней пять полосок со следующими словами.', 'Зробити сторінку за малюнком: рядок для введення, а під ним п’ять смужок із наступними словами.'), model: CLAUDE, effort: 'medium' } },
        ],
      },
      {
        wait: 'helpers',
        reply: [w('Both are ready. I will ask the model something myself.', 'Оба готовы. Спрошу модель сам.', 'Обидва готові. Запитаю модель сам.')],
        calls: [
          { name: 'run_zsh', args: { command: './check', description: w('See if it answers', 'Проверить, отвечает ли', 'Перевірити, чи відповідає') } },
          { name: 'plan', args: { action: 'done', step: 1, proof: w('It answers on port 8000', 'Отвечает на порту 8000', 'Відповідає на порту 8000') } },
          { name: 'read_file', args: { path: 'gpt-2/page.html' } },
          { name: 'plan', args: { action: 'done', step: 2, proof: w('The line and five bars are in place, as in the drawing', 'Строка и пять полосок на месте, как на рисунке', 'Рядок і п’ять смужок на місці, як на малюнку') } },
          { name: 'run_zsh', args: { command: './ask', description: w('Ask GPT-2', 'Спросить GPT-2', 'Запитати GPT-2') } },
          { name: 'plan', args: { action: 'done', step: 3, proof: w('Five next words with their shares came back', 'Вернулись пять следующих слов с долями', 'Повернулися п’ять наступних слів із частками') } },
        ],
      },
      {
        reply: [w('The server is paid by the hour, so I will not leave it on.', 'Сервер платный, поэтому не оставлю его включённым.', 'Сервер платний, тому не лишу його ввімкненим.')],
        calls: [
          { name: 'routine', args: { action: 'add', text: w('Turn off the server with GPT-2 and say that it is off', 'Выключить сервер с GPT-2 и сказать об этом', 'Вимкнути сервер із GPT-2 і сказати про це'), when: { kind: 'once', in_minutes: 30 } } },
          { name: 'plan', args: { action: 'done', step: 4, proof: w('The routine is set for 30 minutes from now', 'Рутина стоит, сработает через 30 минут', 'Рутина стоїть, спрацює за 30 хвилин') } },
        ],
      },
      {
        reply: [
          w('### GPT-2 is answering', '### GPT-2 отвечает', '### GPT-2 відповідає'),
          drawing(['metrics', `  ${w('Parameters', 'Параметров', 'Параметрів')} | ${w('124 M', '124 млн', '124 млн')}`, `  ${w('Size', 'Размер', 'Розмір')} | ${w('548 MB', '548 МБ', '548 МБ')}`, `  ${w('Off in', 'Выключится через', 'Вимкнеться за')} | ${w('30 min', '30 мин', '30 хв')}`]),
          w('I began for it: *The capital of France is…* These are its next words:', 'Я начал за неё: *Столица Франции это…* Вот её следующие слова в переводе:', 'Я почав за неї: *Столиця Франції це…* Ось її наступні слова в перекладі:'),
          drawing(['bars', `  ${w('the', 'эта', 'ця')} | 8.5%`, `  ${w('now', 'теперь', 'тепер')} | 4.8%`, `  ${w('a', 'одна', 'одна')} | 4.6%`, `  ${w('France', 'Франция', 'Франція')} | 3.2%`, `  ${w('Paris', 'Париж', 'Париж')} | 3.2%`]),
          w('Paris is only fifth. That is how language models were in 2019. **In 30 minutes I will turn the server off**, so that it does not eat your money. If you need it longer, just say so.', 'Париж только пятый. Такими были языковые модели в 2019 году. **Через 30 минут я выключу сервер**, чтобы он не ел ваши деньги. Нужен дольше, просто скажите.', 'Париж лише п’ятий. Такими були мовні моделі 2019 року. **За 30 хвилин я вимкну сервер**, щоб він не їв ваші гроші. Потрібен довше, просто скажіть.'),
        ],
      },
    ],
  };
}
const thanks = lang => {
  const w = wordsOf(lang);
  return { title: '', thinking: '', reply: [w('Glad to help. I will write here as soon as it is off. Good luck with GPT-2!', 'Рад помочь. Как только выключу, напишу сюда. Удачи с GPT-2!', 'Радий допомогти. Щойно вимкну, напишу сюди. Успіхів із GPT-2!')] };
};

// ---- The workspace itself
// `stage`: how far the tour has come when the workspace is made: '' its first chat is empty, 'chat' it is answered, 'ghost'
// it is in Ghost already.
function seed(lang = 'en', now = Date.now(), stage = '') {
  const w = wordsOf(lang);
  const home = '~/Home', projects = '~/Projects';
  const text = (body, at) => ({ role: 'user', text: body, at, content: body });
  const photo = (body, at, { name, url, size, width, height }) => ({ role: 'user', text: body, at, attachments: [{ name, size, image: true, width, height }], content: [{ type: 'text', text: `Image ${name}` }, { type: 'image_url', image_url: { url } }, { type: 'text', text: body }] });
  const reply = (parts, at, extra = {}) => ({ role: 'assistant', content: parts.join('\n\n'), steps: [], at, ...extra });
  const wrote = body => ({ role: 'noted', note: 'n1', text: body });
  const answered = (id, model, effort, content, at, dur, out) => ({ slot: id, model, name: NAMES[model], effort, speed: 'standard', content, steps: [], at, doneAt: at + dur, status: 'done', error: '', errorCode: '', errorStatus: 0, finish: 'stop', compacted: 0, context: 4200 + out, usage: { input: 3100, cached: 2400, written: 0, output: out, requests: 1 } });
  const note = (id, at, title, html, { by = 'agent', pinned = false } = {}) => ({ id, text: title, html: `<h1>${title}</h1>${html}`, done: false, at, edited: at, by, reminded: 0, pinned });

  // Every ready chat in one place: `row` is how it stands in the list, the rest is what is in it.
  const all = [
    {
      id: 'demo-robot', title: w('Robot: the build diary', 'Робот: дневник сборки', 'Робот: щоденник складання'), pinned: true, age: 9 * DAY, at: 22 * MIN,
      preview: w('It reached the door for the first time', 'Впервые доехал до двери', 'Уперше доїхав до дверей'),
      messages: [
        text(w('It turns left by itself when it should go straight. What is wrong?', 'Он сам забирает влево, хотя должен ехать прямо. В чём дело?', 'Він сам забирає ліворуч, хоча має їхати прямо. У чому річ?'), now - 26 * MIN),
        wrote(w('Robot: the build diary', 'Робот: дневник сборки', 'Робот: щоденник складання')),
        reply([
          w('### The motors are not alike', '### Моторы неодинаковые', '### Мотори неоднакові'),
          w('At the same power the right one turns a little faster. Measure both, and let the code hold back the quicker one.', 'При одинаковой мощности правый крутится чуть быстрее. Измерьте оба, а код пусть придерживает тот, что спешит.', 'За однакової потужності правий крутиться трохи швидше. Виміряйте обидва, а код нехай притримує той, що поспішає.'),
          drawing(['graph LR', `  A[${w('Power', 'Мощность', 'Потужність')}] --> B[${w('Wheels turn', 'Колёса крутятся', 'Колеса крутяться')}]`, `  B --> C[${w('Sensor counts', 'Датчик считает', 'Датчик рахує')}]`, `  C --> D{${w('Alike?', 'Одинаково?', 'Однаково?')}}`, `  D -->|${w('no', 'нет', 'ні')}| A`, `  D -->|${w('yes', 'да', 'так')}| E((${w('Straight on', 'Едет прямо', 'Їде прямо')}))`]),
          w('I have put the measurements in the **Notes**.', 'Замеры записал в **Заметки**.', 'Виміри записав у **Нотатки**.'),
        ], now - 22 * MIN),
      ],
      notes: [
        note('n1', now - 22 * MIN, w('Robot: the build diary', 'Робот: дневник сборки', 'Робот: щоденник складання'), [
          `<p>${w('The task: <mark data-tone="blue">reach the door</mark> and bump into nothing.', 'Задача: <mark data-tone="blue">доехать до двери</mark> и ни во что не врезаться.', 'Задача: <mark data-tone="blue">доїхати до дверей</mark> і ні в що не врізатися.')}</p>`,
          `<h2>${w('Motors', 'Моторы', 'Мотори')}</h2>`,
          `<pre>${w('Power │ Left  │ Right\n──────┼───────┼──────\n 40 % │ 1.9 s │ 1.8 s\n 60 % │ 1.3 s │ 1.2 s\n 80 % │ 1.0 s │ 0.9 s', 'Мощность │ Левый │ Правый\n─────────┼───────┼───────\n    40 % │ 1,9 с │  1,8 с\n    60 % │ 1,3 с │  1,2 с\n    80 % │ 1,0 с │  0,9 с', 'Потужність │ Лівий │ Правий\n───────────┼───────┼───────\n      40 % │ 1,9 с │  1,8 с\n      60 % │ 1,3 с │  1,2 с\n      80 % │ 1,0 с │  0,9 с')}</pre>`,
          `<h2>${w('To do', 'Сделать', 'Зробити')}</h2>`,
          `<ul class="notepad-checks"><li data-done="true">${w('Put the base together', 'Собрать базу', 'Зібрати базу')}</li><li data-done="true">${w('Even out the motors', 'Выровнять моторы', 'Вирівняти мотори')}</li><li>${w('Fix the camera in place', 'Закрепить камеру', 'Закріпити камеру')}</li><li>${w('A drive to the kitchen', 'Заезд на кухню', 'Заїзд на кухню')}</li></ul>`,
        ].join(''), { pinned: true }),
        note('n2', now - 20 * MIN, w('What it bumped into', 'Во что он врезался', 'У що він врізався'), `<ul class="notepad-checks"><li data-done="true">${w('Chair leg: the sensor sat too high', 'Ножка стула: датчик стоял высоко', 'Ніжка стільця: датчик стояв високо')}</li><li data-done="true">${w('Glass door: it does not see glass', 'Стеклянная дверь: стекла он не видит', 'Скляні двері: скла він не бачить')}</li><li>${w('Carpet: gets stuck', 'Ковёр: застревает', 'Килим: застрягає')}</li></ul>`),
        note('n3', now - 18 * MIN, w('Name', 'Имя', 'Ім’я'), `<p>${w('<mark data-tone="orange">Bolt</mark>, or let it choose for itself.', '<mark data-tone="orange">Болт</mark>, или пусть сам выберет.', '<mark data-tone="orange">Болт</mark>, або нехай сам обере.')}</p>`, { by: 'user' }),
      ],
    },
    {
      id: 'demo-local', title: w('A model on my laptop', 'Модель на моём ноутбуке', 'Модель на моєму ноутбуці'), pinned: true, age: 6 * DAY, at: 3 * HOUR,
      preview: w('16 GB is enough for a good one', '16 ГБ хватит на хорошую', '16 ГБ вистачить на добру'),
      messages: [
        text(w('I have a laptop with 16 GB of memory. Which model can I run at home?', 'У меня ноутбук с 16 ГБ памяти. Какую модель можно запустить дома?', 'У мене ноутбук із 16 ГБ пам’яті. Яку модель можна запустити вдома?'), now - 3 * HOUR - 4 * MIN),
        reply([
          w('### Up to 14 billion parameters', '### До 14 миллиардов параметров', '### До 14 мільярдів параметрів'),
          w('Models come packed to four bits. The whole model has to fit into memory, with some room left for the system.', 'Модели приходят сжатыми до четырёх бит. Модель должна поместиться в память целиком, и ещё немного надо оставить системе.', 'Моделі приходять стиснутими до чотирьох бітів. Модель має вміститися в пам’ять цілком, і ще трохи треба лишити системі.'),
          window.SITE_ANSWERS.make('memory', lang),
          drawing(['steps', `  ${w('Install Ollama', 'Поставить Ollama', 'Поставити Ollama')} | ${w('5 min', '5 мин', '5 хв')}`, `  ${w('Download an 8 billion model', 'Скачать модель на 8 млрд', 'Завантажити модель на 8 млрд')} | 5 ${w('GB', 'ГБ', 'ГБ')}`, `  ${w('Choose it in OpenGhost', 'Выбрать её в OpenGhost', 'Обрати її в OpenGhost')} | ${w('Settings, Providers', 'Настройки, Провайдеры', 'Налаштування, Провайдери')}`]),
        ], now - 3 * HOUR),
      ],
      notes: [note('n1', now - 3 * HOUR, w('What I tried', 'Что пробовал', 'Що пробував'), `<ul class="notepad-checks"><li data-done="true">${w('8 billion: quick', '8 млрд: быстро', '8 млрд: швидко')}</li><li data-done="true">${w('14 billion: slower, but cleverer', '14 млрд: медленнее, но умнее', '14 млрд: повільніше, але розумніше')}</li><li>${w('With pictures', 'С картинками', 'З картинками')}</li></ul>`, { by: 'user', pinned: true })],
    },
    {
      id: 'demo-rt-morning', title: w('Training overnight', 'Обучение за ночь', 'Навчання за ніч'), age: 18 * DAY, at: 5 * HOUR, own: true,
      preview: w('91 runs of 100 reached the goal', '91 заезд из 100 доехал до цели', '91 заїзд зі 100 доїхав до цілі'),
      messages: [
        { role: 'routine', kind: 'set', routine: 'demo-r1', say: w('every day at 08:30', 'каждый день в 08:30', 'щодня о 08:30'), text: w('See how the robot trained overnight in the simulator and tell me in short', 'Посмотреть, как робот тренировался ночью в симуляторе, и коротко рассказать', 'Подивитися, як робот тренувався вночі в симуляторі, і коротко розповісти'), at: now - 18 * DAY },
        { role: 'routine', kind: 'ran', routine: 'demo-r1', text: w('Training overnight', 'Обучение за ночь', 'Навчання за ніч'), at: now - 5 * HOUR },
        reply([
          w('### It has learned the corner', '### Угол он освоил', '### Кут він освоїв'),
          w('**91 runs of 100** reached the goal, against 76 yesterday. It no longer gets stuck between the sofa and the wall.', '**91 заезд из 100** доехал до цели, вчера было 76. Между диваном и стеной больше не застревает.', '**91 заїзд зі 100** доїхав до цілі, вчора було 76. Між диваном і стіною більше не застрягає.'),
          window.SITE_ANSWERS.make('progress', lang),
          w('After the sixth hour it hardly gets better. Tonight I would train it in **another room**.', 'После шестого часа почти не растёт. На эту ночь я бы дал ему **другую комнату**.', 'Після шостої години майже не росте. На цю ніч я б дав йому **іншу кімнату**.'),
        ], now - 5 * HOUR),
      ],
      notes: [note('n1', now - 5 * HOUR, w('Rooms', 'Комнаты', 'Кімнати'), `<ul class="notepad-checks"><li data-done="true">${w('Living room', 'Гостиная', 'Вітальня')}</li><li data-done="true">${w('Corridor', 'Коридор', 'Коридор')}</li><li>${w('Kitchen, with chairs', 'Кухня со стульями', 'Кухня зі стільцями')}</li></ul>`)],
    },
    {
      id: 'demo-rt-friday', title: w('The week in short', 'Неделя коротко', 'Тиждень коротко'), age: 25 * DAY, at: 2 * DAY, own: true,
      preview: w('Three things done, one left', 'Три дела сделаны, одно осталось', 'Три справи зроблено, одна лишилася'),
      messages: [
        { role: 'routine', kind: 'set', routine: 'demo-r2', say: w('Fridays at 17:30', 'по пятницам в 17:30', 'щоп’ятниці о 17:30'), text: w('Gather what was done in the week and what is left', 'Собрать, что сделано за неделю и что осталось', 'Зібрати, що зроблено за тиждень і що лишилося'), at: now - 25 * DAY },
        { role: 'routine', kind: 'ran', routine: 'demo-r2', text: w('The week in short', 'Неделя коротко', 'Тиждень коротко'), at: now - 2 * DAY },
        reply([
          drawing(['metrics', `  ${w('Done', 'Сделано', 'Зроблено')} | 3 | ${w('of 4', 'из 4', 'з 4')}`, `  ${w('Drives', 'Заездов', 'Заїздів')} | 42 | +17 good`, `  ${w('Bumps', 'Столкновений', 'Зіткнень')} | 4 | -9 good`]),
          w('Left for next week: **fix the camera in place**. The holder is printed and lies on the table.', 'На следующую неделю осталось **закрепить камеру**. Держатель напечатан и лежит на столе.', 'На наступний тиждень лишилося **закріпити камеру**. Тримач надруковано, він лежить на столі.'),
        ], now - 2 * DAY),
      ],
    },
    {
      id: 'demo-voice', title: w('A voice assistant for home', 'Голосовой помощник для дома', 'Голосовий помічник для дому'), folder: home, age: 5 * DAY, at: 8 * HOUR,
      preview: w('Works without the internet', 'Работает без интернета', 'Працює без інтернету'),
      messages: [
        text(w('I want an assistant at home that hears me and answers, but sends nothing to the internet.', 'Хочу дома помощника, который слышит и отвечает, но ничего не отправляет в интернет.', 'Хочу вдома помічника, який чує й відповідає, але нічого не надсилає в інтернет.'), now - 8 * HOUR - 3 * MIN),
        reply([
          w('### Three small models in a row', '### Три маленькие модели подряд', '### Три маленькі моделі поспіль'),
          w('One turns speech into text, another thinks, the third speaks. All of them fit on one computer at home.', 'Одна превращает речь в текст, вторая думает, третья говорит. Все помещаются на одном домашнем компьютере.', 'Одна перетворює мову на текст, друга думає, третя говорить. Усі вміщуються на одному домашньому комп’ютері.'),
          drawing(['graph LR', `  A((${w('Your voice', 'Ваш голос', 'Ваш голос')})) --> B[${w('Speech to text', 'Речь в текст', 'Мова в текст')}]`, `  B --> C[${w('Model thinks', 'Модель думает', 'Модель думає')}]`, `  C --> D[${w('Text to speech', 'Текст в речь', 'Текст у мову')}]`, `  D --> E((${w('Answer', 'Ответ', 'Відповідь')}))`]),
        ], now - 8 * HOUR),
      ],
      notes: [note('n1', now - 8 * HOUR, w('To buy', 'Купить', 'Купити'), `<ul class="notepad-checks"><li data-done="true">${w('Microphone', 'Микрофон', 'Мікрофон')}</li><li>${w('Speaker', 'Колонка', 'Колонка')}</li></ul>`)],
    },
    {
      id: 'demo-site', title: w('A page about the robot', 'Страница о роботе', 'Сторінка про робота'), folder: projects, age: 9 * DAY, at: 1 * DAY,
      preview: w('A video, the parts and the code', 'Видео, детали и код', 'Відео, деталі й код'),
      messages: [
        text(w('Sketch a page where I could show the robot to friends.', 'Набросай страницу, где я покажу робота друзьям.', 'Накидай сторінку, де я покажу робота друзям.'), now - 1 * DAY - 6 * MIN),
        reply([
          drawing(['wireframe', `  title ${w('Bolt', 'Болт', 'Болт')}`, `  nav ${w('Bolt', 'Болт', 'Болт')}`, `    links ${w('Video, Parts, Code', 'Видео, Детали, Код', 'Відео, Деталі, Код')}`, `  hero ${w('A robot that finds the door', 'Робот, который находит дверь', 'Робот, який знаходить двері')}`, `    text ${w('Built at home in a month.', 'Собран дома за месяц.', 'Зібраний удома за місяць.')}`, `    button ${w('See how it drives', 'Смотреть, как едет', 'Дивитися, як їде')}`, '    image']),
          w('One screen, one video, one button. If you like it, I will build it.', 'Один экран, одно видео, одна кнопка. Если нравится, соберу.', 'Один екран, одне відео, одна кнопка. Якщо подобається, зберу.'),
        ], now - 1 * DAY),
      ],
    },

    // ---- Chat
    {
      id: 'demo-ai', chat: stage !== 'ghost', mode: 'full', title: w('Attention, 2017', 'Внимание, 2017', 'Увага, 2017'), pinned: true, age: 12 * HOUR, at: 1 * MIN,
      preview: stage ? w('Each word looks at the others', 'Каждое слово смотрит на другие', 'Кожне слово дивиться на інші') : w('A scheme from the paper', 'Схема из статьи', 'Схема зі статті'), photo: 'demo-photos/attention-2017.jpg',
      messages: stage ? [
        photo(TOUR[LANGS.includes(lang) ? lang : 'en'].ask, now - 3 * MIN, { name: 'attention-2017.jpg', url: 'demo-photos/attention-2017.jpg', size: 55265, width: 1200, height: 800 }),
        reply(answerOf.best(w), now - 2 * MIN, { turn: 't-ai', model: CLAUDE, modelName: NAMES[CLAUDE], effort: 'high', speed: 'standard', chosen: true, fused: true, context: 4120, usage: { input: 3100, cached: 2400, written: 0, output: 420, requests: 1 }, extraUsage: [{ model: GPT, usage: { input: 3100, cached: 2400, written: 0, output: 200, requests: 1 } }] }),
      ] : [],
    },
    {
      id: 'demo-chat-learn', chat: true, title: w('3 models: learning Python', '3 модели: выучить Python', '3 моделі: вивчити Python'), pinned: true, age: 1 * DAY, at: 9 * MIN, models: TRIO,
      preview: w('Which way is the quickest?', 'Какой путь быстрее?', 'Який шлях швидший?'),
      messages: [
        text(w('What is the quickest way to learn Python for robots?', 'Как быстрее выучить Python для роботов?', 'Як швидше вивчити Python для роботів?'), now - 10 * MIN),
        { role: 'multi', turn: 't-learn', at: now - 9 * MIN, picked: '', second: false, responses: [
          answered('s1', CLAUDE, 'high', w('### Through your own robot\n\nMake a light blink on the first day, turn a wheel on the second. Learn only what the next step needs.\n\n- one small result a day\n- theory when you get stuck', '### Через своего робота\n\nВ первый день мигните лампочкой, во второй крутните колесо. Учите только то, что нужно для следующего шага.\n\n- один маленький результат в день\n- теория, когда застряли', '### Через свого робота\n\nПершого дня блимніть лампочкою, другого крутніть колесо. Вчіть лише те, що треба для наступного кроку.\n\n- один маленький результат на день\n- теорія, коли застрягли'), now - 9 * MIN, 4600, 160),
          answered('s2', GPT, 'medium', w('### By the plan\n\nTwo weeks of basics, half an hour a day. After that robots will be much easier.\n\n- variables, loops, functions\n- then a library for motors', '### По плану\n\nДве недели основ по полчаса в день. После этого с роботами будет намного легче.\n\n- переменные, циклы, функции\n- потом библиотека для моторов', '### За планом\n\nДва тижні основ по пів години на день. Після цього з роботами буде набагато легше.\n\n- змінні, цикли, функції\n- потім бібліотека для моторів'), now - 9 * MIN, 3100, 150),
          answered('s3', GROK, 'high', w('### From other people’s code\n\nTake a working project and change one thing at a time. You will see at once what it does.\n\n- break it, then mend it\n- ask an AI about every line', '### По чужому коду\n\nВозьмите рабочий проект и меняйте по одной вещи. Сразу видно, что она делает.\n\n- сломать и починить\n- про каждую строку спрашивать ИИ', '### За чужим кодом\n\nВізьміть робочий проєкт і змінюйте по одній речі. Одразу видно, що вона робить.\n\n- зламати й полагодити\n- про кожен рядок питати ШІ'), now - 9 * MIN, 5200, 150),
        ] },
      ],
    },
    {
      id: 'demo-chat-ask', chat: true, title: w('How to ask an AI', 'Как просить ИИ', 'Як просити ШІ'), age: 2 * DAY, at: 36 * MIN, models: TRIO,
      preview: w('Made of three answers', 'Собрано из трёх ответов', 'Зібрано з трьох відповідей'),
      messages: [
        text(w('How do I ask an AI so that it understands the first time?', 'Как просить ИИ, чтобы он понял с первого раза?', 'Як просити ШІ, щоб він зрозумів із першого разу?'), now - 40 * MIN),
        reply([
          w('### Tell it as you would a new colleague', '### Объясняйте, как новому коллеге', '### Пояснюйте, як новому колезі'),
          drawing(['steps', `  ${w('What you want in the end', 'Что должно получиться', 'Що має вийти')}`, `  ${w('Who it is for', 'Для кого это', 'Для кого це')}`, `  ${w('What is there already', 'Что уже есть', 'Що вже є')}`, `  ${w('An example you like', 'Пример, который нравится', 'Приклад, який подобається')}`]),
          w('And let it **ask you**: “if something is not clear, ask before you begin.”', 'И разрешите ему **спрашивать**: «если что-то непонятно, спроси до начала».', 'І дозвольте йому **питати**: «якщо щось незрозуміло, запитай до початку».'),
        ], now - 36 * MIN, { turn: 't-ask', model: CLAUDE, modelName: NAMES[CLAUDE], effort: 'high', speed: 'standard', chosen: true, fused: true, context: 4120, usage: { input: 3100, cached: 2400, written: 0, output: 240, requests: 1 }, extraUsage: [GPT, GROK].map(model => ({ model, usage: { input: 3100, cached: 2400, written: 0, output: 200, requests: 1 } })) }),
      ],
    },
    {
      id: 'demo-chat-board', chat: true, title: w('Arduino or Raspberry Pi', 'Arduino или Raspberry Pi', 'Arduino чи Raspberry Pi'), age: 3 * DAY, at: 3 * HOUR, model: 'anthropic:claude-sonnet-5-5',
      preview: w('The camera decides', 'Решает камера', 'Вирішує камера'),
      messages: [
        text(w('What do I take for a robot, an Arduino or a Raspberry Pi?', 'Что взять для робота, Arduino или Raspberry Pi?', 'Що взяти для робота, Arduino чи Raspberry Pi?'), now - 3 * HOUR - 2 * MIN),
        reply([
          w('### If there will be a camera, a Raspberry Pi', '### Если будет камера, то Raspberry Pi', '### Якщо буде камера, то Raspberry Pi'),
          drawing(['heatmap', '  cols Arduino, Raspberry Pi', `  ${w('Motors and sensors', 'Моторы и датчики', 'Мотори й датчики')} | x | x`, `  ${w('Camera and AI', 'Камера и ИИ', 'Камера й ШІ')} | - | x`, `  ${w('Starts at once', 'Включается сразу', 'Вмикається одразу')} | x | -`, `  ${w('Long on a battery', 'Долго на батарее', 'Довго на батареї')} | x | -`]),
          w('Many take both: the Arduino turns the wheels, the Raspberry Pi looks and decides.', 'Многие берут оба: Arduino крутит колёса, а Raspberry Pi смотрит и решает.', 'Багато хто бере обидва: Arduino крутить колеса, а Raspberry Pi дивиться й вирішує.'),
          w('*Press **“Compare with…”** under this reply to hear another model.*', '*Нажмите **«Сравнить с…»** под ответом, чтобы услышать другую модель.*', '*Натисніть **«Порівняти з…»** під відповіддю, щоб почути іншу модель.*'),
        ], now - 3 * HOUR, { model: 'anthropic:claude-sonnet-5-5', modelName: 'Claude Sonnet 5.5', effort: 'medium', speed: 'standard' }),
      ],
    },
  ];

  const index = {
    version: 1,
    home: { collapsed: false },
    folders: [
      { path: home, name: w('Home', 'Дом', 'Дім'), collapsed: false, added: now - 12 * DAY },
      { path: projects, name: w('Projects', 'Проекты', 'Проєкти'), collapsed: false, added: now - 9 * DAY },
    ],
    chats: all.map(one => ({
      id: one.id, title: one.title, folder: one.folder || '', space: one.title, ...(one.chat ? { kind: 'chat' } : {}),
      created: now - one.age, updated: now - one.at, pinned: !!one.pinned, named: true, model: one.model || CLAUDE, effort: 'high', speed: 'standard', mode: one.mode || (one.own ? 'auto' : 'ask'),
      ...(one.models ? { models: one.models } : {}),
      preview: { text: one.preview, mine: false, ...(one.photo ? { photo: one.photo } : {}) },
    })),
  };
  const chats = Object.fromEntries(all.map(one => [one.id, { version: 1, tokens: one.messages.length ? 2400 : 0, messages: one.messages }]));
  const notes = Object.fromEntries(all.filter(one => one.notes).map(one => [one.id, { version: 1, next: one.notes.length + 1, items: one.notes }]));

  const memory = {
    version: 1, on: true, next: 6,
    items: [
      [w('Is building a first robot at home; its task is to reach the door', 'Собирает дома первого робота; его задача доехать до двери', 'Збирає вдома першого робота; його задача доїхати до дверей'), 22 * MIN, 'agent'],
      [w('Has a laptop with 16 GB of memory and runs models on it', 'Ноутбук с 16 ГБ памяти, запускает на нём модели', 'Ноутбук із 16 ГБ пам’яті, запускає на ньому моделі'), 3 * HOUR, 'agent'],
      [w('Is learning Python', 'Учит Python', 'Вчить Python'), 1 * DAY, 'agent'],
      [w('Likes a drawing first and words after it', 'Любит, когда сначала рисунок, потом слова', 'Любить, коли спершу малюнок, потім слова'), 10 * DAY, 'user'],
      [w('Wants short answers', 'Просит отвечать коротко', 'Просить відповідати коротко'), 11 * DAY, 'user'],
    ].map(([body, ago, by], k) => ({ id: `m${k + 1}`, text: body, at: now - ago, by })),
  };

  const routine = (id, body, chat, rule, by, created, last, runs) => ({ id, text: body, chat, own: true, effort: 'medium', rule, paused: false, by, created: now - created, next: nextAt(now, rule.time, rule.days ? rule.days[0] : null), last: now - last, runs });
  const routines = [
    routine('demo-r1', w('How the robot trained overnight', 'Как робот тренировался ночью', 'Як робот тренувався вночі'), 'demo-rt-morning', { kind: 'daily', time: '08:30' }, 'user', 18 * DAY, 5 * HOUR, 18),
    routine('demo-r2', w('What was done in the week and what is left', 'Что сделано за неделю и что осталось', 'Що зроблено за тиждень і що лишилося'), 'demo-rt-friday', { kind: 'weekly', days: [5], time: '17:30' }, 'agent', 25 * DAY, 2 * DAY, 4),
  ];

  const plan = (id, kind, title, on, time, dur, tag, chat, more = {}) => ({ id, kind, title, note: '', place: '', date: isoDate(now + on * DAY), time, dur, days: null, zone: 'local', rule: null, exdates: [], moved: {}, done: false, doneKeys: [], remind: time ? 30 : null, tag, priority: 1, by: 'agent', chat, created: now - 2 * DAY, updated: now - 2 * DAY, ...more });
  const calendar = {
    zone: 'local', feeds: [],
    tags: [{ id: 't-robot', name: w('Robot', 'Робот', 'Робот'), tone: 'blue' }, { id: 't-learn', name: w('Learning', 'Учёба', 'Навчання'), tone: 'green' }, { id: 't-home', name: w('Home', 'Дом', 'Дім'), tone: 'orange' }],
    items: [
      plan('cal-1', 'event', w('Fix the camera in place', 'Закрепить камеру', 'Закріпити камеру'), 0, '18:00', 60, 't-robot', 'demo-robot'),
      plan('cal-2', 'event', w('Python: functions', 'Python: функции', 'Python: функції'), 1, '19:00', 30, 't-learn', 'demo-chat-learn', { by: 'user' }),
      plan('cal-3', 'event', w('First drive to the kitchen', 'Первый заезд на кухню', 'Перший заїзд на кухню'), 3, '12:00', 60, 't-robot', 'demo-robot', { by: 'user' }),
      plan('cal-4', 'task', w('Buy a speaker for the assistant', 'Купить колонку для помощника', 'Купити колонку для помічника'), 2, null, null, 't-home', 'demo-voice'),
    ],
  };
  return { index, chats, notes, memory, routines, calendar };
}

// ---- What is answered when something is asked
const byLang = make => Object.fromEntries(LANGS.map(lang => [lang, make(lang)]));
const SCENARIOS = [
  { match: /attention on this scheme|внимание на этой схеме|увагу на цій схемі/i, ...byLang(attention) },
  { match: /how big is gpt-2|сколько весит gpt-2|скільки важить gpt-2/i, ...byLang(mini) },
  { match: /run gpt-2 from hugging|запусти gpt-2 с hugging|запусти gpt-2 з hugging/i, ...byLang(serve) },
  { match: /forgotten the server|про сервер и правда|про сервер і справді/i, ...byLang(thanks) },
  // The twelve questions of the website (answers.js).
  ...window.SITE_ANSWERS.names.map(name => ({ match: window.SITE_ANSWERS.all[name].match, ...byLang(lang => ({ title: window.SITE_ANSWERS.ask(name, lang), thinking: '', reply: [window.SITE_ANSWERS.say(name, lang), window.SITE_ANSWERS.make(name, lang)] })) })),
];
const FALLBACK = byLang(lang => {
  const w = wordsOf(lang), some = ['train', 'model', 'budget', 'history'];
  return {
    title: w('In the demo', 'В показе', 'У показі'),
    thinking: '',
    reply: [
      w('This is the app itself, but on this page its answers are written in advance, so I cannot answer that here. At home your own model will.', 'Это само приложение, но на этой странице ответы записаны заранее, и на такой вопрос их нет. Дома вам ответит ваша модель.', 'Це сам застосунок, але на цій сторінці відповіді записані заздалегідь, і на таке запитання їх немає. Удома вам відповість ваша модель.'),
      w('Here you can ask, for example:', 'Здесь можно спросить, например:', 'Тут можна запитати, наприклад:'),
      some.map(name => `- ${window.SITE_ANSWERS.ask(name, lang)}`).join('\n'),
    ],
  };
});

// The lines of an empty chat, in the app's own form «Do this with {something}», a dozen for each space.
function lines(lang) {
  const w = wordsOf(lang), names = window.SITE_ANSWERS.names;
  const chat = ['explain', 'weak', 'check', 'widget', 'teach', 'table', 'if', 'choose', 'argue', 'plan', 'simple', 'week'];
  const ghost = ['site', 'report', 'folder', 'app', 'prices', 'game', 'gather', 'morning', 'why', 'slides', 'rename', 'watch'];
  const work = [
w('Run a model from {Hugging Face}', 'Запусти модель {с Hugging Face}', 'Запусти модель {з Hugging Face}'),
    w('Every morning tell me {how the training went overnight}', 'Каждое утро рассказывай, {как прошло обучение за ночь}', 'Щоранку розповідай, {як минуло навчання за ніч}'),
    w('Make a page {about my robot}', 'Сделай страницу {о моём роботе}', 'Зроби сторінку {про мого робота}'),
    w('Tidy up the folder {with the robot’s photos}', 'Наведи порядок в папке {с фото робота}', 'Наведи лад у теці {з фото робота}'),
  ];
  return Object.fromEntries([...chat.map((key, k) => [`scenario.chat.${key}`, window.SITE_ANSWERS.line(names[k], lang)]), ...ghost.map((key, k) => [`scenario.ghost.${key}`, work[k % work.length]])]);
}

window.DemoScenarios = { TOUR, seed, SCENARIOS, FALLBACK, lines };
})();
