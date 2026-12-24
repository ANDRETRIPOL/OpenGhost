// Twelve questions with their answers, in the site's three languages. The page lets them pass by as the app's own live
// widgets and drawings (strip.html), and the demo gives them when they are asked there (demo/demo-scenarios.js).
// What stands between the braces of a question, at its end, is the part another word could take the place of.
(() => {
'use strict';
const widget = value => '```widget\n' + JSON.stringify(value) + '\n```';
const drawing = lines => '```mermaid\n' + lines.join('\n') + '\n```';

const ANSWERS = {
 train: {
  ask: ['Show me {how a neural network learns}', 'Покажи, {как учится нейросеть}', 'Покажи, {як вчиться нейромережа}'],
  match: /how a neural network learns|как учится нейросеть|як вчиться нейромережа/i,
  say: ['It guesses, sees how far off it was, and shifts its weight a little. Go through it step by step.', 'Она угадывает, видит, насколько ошиблась, и чуть сдвигает вес. Пройдите по шагам.', 'Вона вгадує, бачить, наскільки помилилася, і трохи зсуває вагу. Пройдіть крок за кроком.'],
  make: w => {
   const guess = (weight, out) => ({ line: 5, read: w('guess gets w times x', 'guess получает w умножить на x', 'guess отримує w помножене на x'), calc: ['w * x', `${weight} * 3`, String(out)], say: w(`The network answers ${out}. It should be 6.`, `Сеть отвечает ${out}. А надо 6.`, `Мережа відповідає ${out}. А треба 6.`), set: { guess: out } });
   const err = (out, off) => ({ line: 6, read: w('err gets guess minus y', 'err получает guess минус y', 'err отримує guess мінус y'), calc: ['guess - y', `${out} - 6`, String(off)], say: w('This is how far off it was.', 'Вот насколько она ошиблась.', 'Ось наскільки вона помилилася.'), set: { err: off } });
   const shift = (weight, off, next) => ({ line: 7, read: w('w moves against the error', 'w сдвигается против ошибки', 'w зсувається проти помилки'), calc: ['w - lr * err * x', `${weight} - 0.05 * ${off} * 3`, String(next)], say: w('The weight comes a little closer to 2.', 'Вес чуть ближе к 2.', 'Вага трохи ближче до 2.'), set: { w: next } });
   return widget({ kind: 'code', lang: 'python', title: w('Learning to double', 'Учится умножать на два', 'Вчиться множити на два'), idea: w('Guess, measure the error, correct the weight. And again.', 'Угадать, измерить ошибку, поправить вес. И снова.', 'Вгадати, виміряти помилку, поправити вагу. І знову.'), code: ['x, y = 3, 6', 'w, lr = 0.0, 0.05', '', 'for step in range(2):', '    guess = w * x', '    err = guess - y', '    w = w - lr * err * x'], steps: [{ line: 1, read: w('x is 3, y is 6', 'x это 3, y это 6', 'x це 3, y це 6'), say: w('One example: for 3 the right answer is 6.', 'Один пример: для 3 верный ответ 6.', 'Один приклад: для 3 правильна відповідь 6.'), set: { x: 3, y: 6 } }, { line: 2, read: w('w is 0, the step is 0.05', 'w это 0, шаг 0.05', 'w це 0, крок 0.05'), say: w('The weight knows nothing yet.', 'Вес пока ничего не знает.', 'Вага поки нічого не знає.'), set: { w: 0, lr: 0.05 } }, guess('0.0', 0), err('0', -6), shift('0.0', '-6', 0.9), guess('0.9', 2.7), err('2.7', -3.3), shift('0.9', '-3.3', 1.395)] });
  },
 },
 model: {
  ask: ['Draw {how a language model works}', 'Нарисуй, {как работает языковая модель}', 'Намалюй, {як працює мовна модель}'],
  match: /how a language model works|как работает языковая модель|як працює мовна модель/i,
  say: ['It takes the text apart, sees which words belong together, and picks the next one. Then all over again.', 'Она делит текст на части, смотрит, какие слова связаны, и выбирает следующее. И так по кругу.', 'Вона ділить текст на частини, дивиться, які слова пов’язані, і обирає наступне. І так по колу.'],
  make: w => drawing(['graph LR', `  A[${w('Your text', 'Ваш текст', 'Ваш текст')}] --> B[${w('Pieces', 'Кусочки', 'Шматочки')}]`, `  B --> C[${w('What goes with what', 'Что с чем связано', 'Що з чим пов’язано')}]`, `  C --> D((${w('Next word', 'Следующее слово', 'Наступне слово')}))`, '  D --> A']),
 },
 budget: {
  ask: ['Work out a budget {for a robot}', 'Посчитай бюджет {на робота}', 'Порахуй бюджет {на робота}'],
  match: /budget for a robot|бюджет на робота/i,
  say: ['Move the sliders, and the sum follows. The prices are rough: put in your own.', 'Двигайте ползунки, сумма пересчитается сама. Цены примерные, поставьте свои.', 'Рухайте повзунки, сума перерахується сама. Ціни приблизні, поставте свої.'],
  make: w => widget({ kind: 'budget', title: w('A first robot', 'Первый робот', 'Перший робот'), currency: 'EUR', people: 1, items: [{ name: w('Small computer', 'Мини-компьютер', 'Мінікомп’ютер'), amount: 90, max: 250, step: 5 }, { name: w('Wheels and motors', 'Колёса и моторы', 'Колеса й мотори'), amount: 45, max: 150, step: 5 }, { name: w('Camera', 'Камера', 'Камера'), amount: 30, max: 120, step: 5 }, { name: w('Battery', 'Батарея', 'Батарея'), amount: 25, max: 100, step: 5 }] }),
 },
 history: {
  ask: ['Show the history {of AI}', 'Покажи историю {ИИ}', 'Покажи історію {ШІ}'],
  match: /history of ai|историю ии|історію ші/i,
  say: ['From one question of Turing’s to models one can talk to.', 'От вопроса Тьюринга до моделей, с которыми можно говорить.', 'Від запитання Тюрінга до моделей, з якими можна говорити.'],
  make: w => drawing(['timeline', `  1950 : ${w('Turing: can machines think?', 'Тьюринг: могут ли машины думать?', 'Тюрінг: чи можуть машини думати?')}`, `  1997 : ${w('Deep Blue beats Kasparov', 'Deep Blue обыгрывает Каспарова', 'Deep Blue перемагає Каспарова')}`, `  2016 : ${w('AlphaGo wins at go', 'AlphaGo побеждает в го', 'AlphaGo перемагає в го')}`, `  2017 : ${w('The transformer', 'Появляется трансформер', 'З’являється трансформер')}`, `  2022 : ${w('ChatGPT for everyone', 'ChatGPT для всех', 'ChatGPT для всіх')}`]),
 },
 skill: {
  ask: ['Help me choose {what the robot learns first}', 'Помоги выбрать, {чему робот научится первым}', 'Допоможи обрати, {чого робот навчиться першим}'],
  match: /what the robot learns first|чему робот научится первым|чого робот навчиться першим/i,
  say: ['Three good first skills. Choose one, and we will go through the parts for it.', 'Три хороших первых умения. Выберите одно, и разберём детали под него.', 'Три добрі перші вміння. Оберіть одне, і розберемо деталі під нього.'],
  make: w => widget({ kind: 'poll', question: w('What does it learn first?', 'Чему научить первым?', 'Чого навчити першим?'), options: [{ text: w('Go round obstacles', 'Объезжать препятствия', 'Об’їжджати перешкоди'), note: w('one distance sensor', 'один датчик расстояния', 'один датчик відстані'), votes: 5 }, { text: w('Follow a line', 'Ехать по линии', 'Їхати по лінії'), note: w('the easiest one', 'проще всего', 'найпростіше'), votes: 3 }, { text: w('Know a face', 'Узнавать лицо', 'Упізнавати обличчя'), note: w('needs a camera', 'нужна камера', 'потрібна камера'), votes: 4 }] }),
 },
 memory: {
  ask: ['How much memory does it take {to run a model at home}', 'Сколько памяти нужно {модели на своём компьютере}', 'Скільки пам’яті треба {моделі на своєму комп’ютері}'],
  match: /run a model at home|модели на своём компьютере|моделі на своєму комп/i,
  say: ['About as many gigabytes as here, if the model is packed to four bits.', 'Примерно столько гигабайт, если модель сжата до четырёх бит.', 'Приблизно стільки гігабайтів, якщо модель стиснуто до чотирьох бітів.'],
  make: w => { const gb = w('GB', 'ГБ', 'ГБ'), of = n => w(`${n} billion`, `${n} млрд`, `${n} млрд`); return drawing(['bars', `  title ${w('By the number of parameters', 'По числу параметров', 'За кількістю параметрів')}`, ...[[8, 5], [14, 9], [32, 20], [70, 43]].map(([size, take]) => `  ${of(size)} | ${take} ${gb}`)]); },
 },
 clocks: {
  ask: ['When do we call {Tokyo and New York}', 'Когда созвониться {с Токио и Нью-Йорком}', 'Коли зідзвонитися {з Токіо та Нью-Йорком}'],
  match: /call tokyo and new york|с токио и нью|з токіо та нью/i,
  say: ['Pull the line and look for an hour when nobody is asleep.', 'Потяните линию и найдите час, когда никто не спит.', 'Потягніть лінію і знайдіть годину, коли ніхто не спить.'],
  make: w => widget({ kind: 'clocks', title: w('When do we call?', 'Когда созвон?', 'Коли дзвінок?'), cities: [{ name: w('Kyiv', 'Киев', 'Київ'), tz: 'Europe/Kyiv' }, { name: w('London', 'Лондон', 'Лондон'), tz: 'Europe/London' }, { name: w('New York', 'Нью-Йорк', 'Нью-Йорк'), tz: 'America/New_York' }, { name: w('Tokyo', 'Токио', 'Токіо'), tz: 'Asia/Tokyo' }] }),
 },
 robots: {
  ask: ['What AI gives {to robots}', 'Что ИИ даёт {роботам}', 'Що ШІ дає {роботам}'],
  match: /ai gives to robots|ии даёт роботам|ші дає роботам/i,
  say: ['Eyes, ears, and a way to decide what to do next.', 'Глаза, уши и умение решать, что делать дальше.', 'Очі, вуха й уміння вирішувати, що робити далі.'],
  make: w => drawing(['mindmap', `  ${w('AI in a robot', 'ИИ в роботе', 'ШІ в роботі')}`, `    ${w('Sees', 'Видит', 'Бачить')}`, `      ${w('Things and people', 'Вещи и людей', 'Речі й людей')}`, `    ${w('Hears', 'Слышит', 'Чує')}`, `      ${w('A plain request', 'Обычную просьбу', 'Звичайне прохання')}`, `    ${w('Decides', 'Решает', 'Вирішує')}`, `      ${w('Where to go round', 'Где объехать', 'Де об’їхати')}`, `    ${w('Learns', 'Учится', 'Вчиться')}`, `      ${w('In a simulator first', 'Сначала в симуляторе', 'Спершу в симуляторі')}`]),
 },
 contest: {
  ask: ['How long is it {until the robot contest}', 'Сколько осталось {до соревнований роботов}', 'Скільки лишилося {до змагань роботів}'],
  match: /until the robot contest|до соревнований роботов|до змагань роботів/i,
  say: ['Six weeks. There is time for the camera as well.', 'Шесть недель. Успеете и камеру поставить.', 'Шість тижнів. Встигнете й камеру поставити.'],
  make: w => { const to = new Date(Date.now() + 42 * 864e5); to.setHours(10, 0, 0, 0); return widget({ kind: 'countdown', title: w('Robot contest', 'Соревнования роботов', 'Змагання роботів'), meta: w('the task: reach the door', 'задача: доехать до двери', 'задача: доїхати до дверей'), to: to.toISOString(), from: new Date(Date.now() - 30 * 864e5).toISOString() }); },
 },
 progress: {
  ask: ['Draw a chart {of the training}', 'Построй график {обучения}', 'Побудуй графік {навчання}'],
  match: /chart of the training|график обучения|графік навчання/i,
  say: ['The robot reaches the goal ever more often. After the sixth hour it hardly gets better: one can stop.', 'Робот всё чаще доезжает до цели. После шестого часа почти не растёт: можно останавливать.', 'Робот дедалі частіше доїжджає до цілі. Після шостої години майже не росте: можна зупиняти.'],
  make: w => drawing(['xychart-beta', `  title "${w('Reaches the goal, %', 'Доезжает до цели, %', 'Доїжджає до цілі, %')}"`, `  x-axis "${w('hours', 'часы', 'години')}" [1, 2, 3, 4, 5, 6, 7, 8]`, '  y-axis 0 --> 100', '  line [12, 31, 48, 63, 76, 88, 90, 91]']),
 },
 weather: {
  ask: ['What is the weather {in Tokyo}', 'Какая погода {в Токио}', 'Яка погода {в Токіо}'],
  match: /weather in tokyo|погода в токио|погода в токіо/i,
  say: ['Cool and clear. Move along the day to see every hour.', 'Прохладно и ясно. Ведите по дню и смотрите каждый час.', 'Прохолодно і ясно. Ведіть по дню й дивіться кожну годину.'],
  make: w => widget({ kind: 'weather', place: w('Tokyo', 'Токио', 'Токіо'), now: { day: 0, hour: 14 }, days: [[w('Friday', 'Пятница', 'П’ятниця'), 0], [w('Saturday', 'Суббота', 'Субота'), -1], [w('Sunday', 'Воскресенье', 'Неділя'), 2]].map(([name, more], k) => ({ name, hours: [5, 5, 4, 4, 3, 3, 3, 4, 6, 8, 10, 11, 12, 13, 13, 12, 11, 10, 9, 8, 7, 7, 6, 6].map(t => t + more), cond: [w('Clear', 'Ясно', 'Ясно'), w('Light wind', 'Лёгкий ветер', 'Легкий вітер'), w('Sunny', 'Солнечно', 'Сонячно')][k], wind: ['9', '16', '7'][k] + w(' km/h', ' км/ч', ' км/год') })) }),
 },
 parts: {
  ask: ['Put together a list {of parts for a robot}', 'Собери список {деталей для робота}', 'Збери список {деталей для робота}'],
  match: /list of parts for a robot|список деталей для робота/i,
  say: ['Tick off what you already have.', 'Отмечайте, что уже есть.', 'Позначайте, що вже є.'],
  make: w => widget({ kind: 'checklist', title: w('Parts for the robot', 'Детали для робота', 'Деталі для робота'), items: [[w('Small computer', 'Мини-компьютер', 'Мінікомп’ютер'), true], [w('Two motors with wheels', 'Два мотора с колёсами', 'Два мотори з колесами'), true], [w('Distance sensor', 'Датчик расстояния', 'Датчик відстані'), false], [w('Battery and charger', 'Батарея и зарядка', 'Батарея й зарядка'), false], [w('Camera', 'Камера', 'Камера'), false]].map(([text, done]) => ({ text, done })) }),
 },
};

const LANGS = ['en', 'ru', 'uk'];
const at = lang => Math.max(0, LANGS.indexOf(lang));
window.SITE_ANSWERS = {
 names: Object.keys(ANSWERS),
 all: ANSWERS,
 // The question as a line of the app («Lead {example}»), as plain words, and the answer itself.
 line: (name, lang) => ANSWERS[name].ask[at(lang)],
 ask: (name, lang) => ANSWERS[name].ask[at(lang)].replace(/[{}]/g, ''),
 say: (name, lang) => ANSWERS[name].say[at(lang)],
 make: (name, lang) => ANSWERS[name].make((...words) => words[at(lang)]),
};
})();
