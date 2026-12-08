(root => {
'use strict';

// What the user types into the calendar's field means: «завтра в 9 пробежка», «звонок маме в пт 18:30 #семья»,
// «по пн, ср, пт в 7 зарядка», «meeting tomorrow 10-11», «cena venerdì alle 20», «dentiste mardi à 14h30», «біг щодня
// о 7». Russian, Ukrainian, English, Italian, French, Portuguese and Chinese are read at once (people mix them). Only
// what is sure is taken: a word that may be part of the title stays in it. What was understood is shown under the field before it is kept (calendar.js), so nothing the
// app misread is ever kept unseen.
//
// read(text, { now }) → { title, kind, date, time, dur, days, allDay, rule, remind, tag, priority, spans }
//   date 'YYYY-MM-DD' or null, time 'HH:MM' or null, dur in minutes or null, rule as calendar-core.js has it or null,
//   remind in minutes before or null, tag the word after # or null, priority 0..3, spans [{ from, to, what }] — the
//   parts of the text that were read as a time, a day and so on (the field shows them marked).

const Core = root.CalendarCore || (typeof require === 'function' ? require('./calendar-core.js') : null);

const MONTHS = [
 ['январ', 'янв', 'january', 'jan', 'gennaio', 'gen', 'janvier', 'janv', 'janeiro', 'січ(?:ня|ень)'],
 ['феврал', 'фев', 'february', 'feb', 'febbraio', 'febbr', 'février', 'fevrier', 'févr', 'fevereiro', 'fev', 'лют(?:ого|ий)'],
 ['март', 'мар', 'march', 'mar', 'marzo', 'mars', 'março', 'marco', 'берез(?:ня|ень)'],
 ['апрел', 'апр', 'april', 'apr', 'aprile', 'avril', 'avr', 'abril', 'abr', 'квіт(?:ня|ень)'],
 ['ма[йя]', 'may', 'maggio', 'mag', 'mai', 'maio', 'трав(?:ня|ень)'],
 ['июн', 'june', 'jun', 'giugno', 'giu', 'juin', 'junho', 'черв(?:ня|ень)'],
 ['июл', 'july', 'jul', 'luglio', 'lug', 'juillet', 'juil', 'julho', 'лип(?:ня|ень)'],
 ['август', 'авг', 'august', 'aug', 'agosto', 'ago', 'août', 'aout', 'серп(?:ня|ень)'],
 ['сентябр', 'сен', 'сент', 'september', 'sep', 'sept', 'settembre', 'set', 'septembre', 'setembro', 'верес(?:ня|ень)'],
 ['октябр', 'окт', 'october', 'oct', 'ottobre', 'ott', 'octobre', 'outubro', 'out', 'жовт(?:ня|ень)'],
 ['ноябр', 'нояб', 'ноя', 'november', 'nov', 'novembre', 'novembro', 'листопад[а]?'],
 ['декабр', 'дек', 'december', 'dec', 'dicembre', 'dic', 'décembre', 'decembre', 'déc', 'dezembro', 'dez', 'груд(?:ня|ень)'],
];
// Days of the week, 0 for Sunday. Short forms only where they cannot be a word of the title.
const WEEKDAYS = [
 ['воскресень[еяю]', 'вс', 'sunday', 'sun', 'domenica', 'dimanche', 'domingo', 'неділ[яію]', 'нд'],
 ['понедельник[аи]?', 'пн', 'monday', 'mon', 'lunedì', 'lunedi', 'lundi', 'segunda-feira', 'segunda', 'понеділ(?:ок|ка)'],
 ['вторник[аи]?', 'вт', 'tuesday', 'tue', 'tues', 'martedì', 'martedi', 'mardi', 'terça-feira', 'terca-feira', 'terça', 'terca', 'вівтор(?:ок|ка)'],
 ['сред[аыуе]', 'ср', 'wednesday', 'wed', 'mercoledì', 'mercoledi', 'mercredi', 'quarta-feira', 'quarta', 'серед[аиуі]'],
 ['четверг[аи]?', 'чт', 'thursday', 'thu', 'thur', 'thurs', 'giovedì', 'giovedi', 'jeudi', 'quinta-feira', 'quinta', 'четвер'],
 ['пятниц[аыуе]', 'пт', 'friday', 'fri', 'venerdì', 'venerdi', 'vendredi', 'sexta-feira', 'sexta', 'п[\'’ʼ]ятниц[яіюе]'],
 ['суббот[аыуе]', 'сб', 'saturday', 'sat', 'sabato', 'samedi', 'sábado', 'sabado', 'субот[аиуі]'],
];
const PLURAL_DAYS = [
 ['воскресеньям', 'domingos', 'неділях'],
 ['понедельникам', 'segundas-feiras', 'segundas', 'понеділках'],
 ['вторникам', 'terças-feiras', 'tercas-feiras', 'terças', 'tercas', 'вівторках'],
 ['средам', 'quartas-feiras', 'quartas', 'середах'],
 ['четвергам', 'quintas-feiras', 'quintas', 'четвергах'],
 ['пятницам', 'sextas-feiras', 'sextas', 'п\'ятницях', 'п’ятницях', 'пʼятницях'],
 ['субботам', 'sábados', 'sabados', 'суботах'],
];
const EN_PLURAL = ['sundays', 'mondays', 'tuesdays', 'wednesdays', 'thursdays', 'fridays', 'saturdays'];
const FR_PLURAL = ['dimanches', 'lundis', 'mardis', 'mercredis', 'jeudis', 'vendredis', 'samedis'];
// Words that make an entry an event (something to be at) rather than a task (something to do).
const EVENT_WORDS = /(?:(^|[^\p{L}])(встреч\p{L}*|созвон\p{L}*|ужин\p{L}*|обед\p{L}*|завтрак\p{L}*|свидани\p{L}*|вечеринк\p{L}*|день рождения|концерт\p{L}*|приём|прием|конференци\p{L}*|урок\p{L}*|лекци\p{L}*|рейс|поезд|зустріч\p{L}*|дзвін(?:ок|ки)|дзвінк\p{L}*|вечер(?:я|і|ю|ею)|обід|обіди|сніданок|сніданк\p{L}*|побачення|вечірк\p{L}*|день народження|прийом|конференці\p{L}*|лекці\p{L}*|потяг\p{L}*|поїзд\p{L}*|meeting|call|dinner|lunch|breakfast|party|birthday|concert|appointment|conference|class|lecture|flight|riunione|cena|pranzo|festa|compleanno|appuntamento|volo|réunion|reunion|dîner|diner|déjeuner|dejeuner|fête|fete|anniversaire|rendez-vous|rdv|vol|reuni[aã]o|chamada|liga[cç][aã]o|jantar|almo[cç]o|caf[eé] da manh[aã]|anivers[aá]rio|consulta|confer[eê]ncia|aula|palestra|voo|encontro)(?=$|[^\p{L}])|(?:会议|开会|例会|站会|聚餐|晚饭|晚餐|午饭|午餐|早饭|早餐|约会|派对|生日|演唱会|音乐会|预约|讲座|课程|航班|面试))/iu;

const ZH_DAYS = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
const ZH_NUM = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10, '十一': 11, '十二': 12 };
const zhNum = s => ZH_NUM[s] ?? (parseInt(s, 10) || 1);
const zhUnitMinutes = u => /周/.test(u) ? 10080 : /天|日/.test(u) ? 1440 : /小时|时/.test(u) ? 60 : 1;
const zhClock = (h, mi, period) => {
 h = zhNum(h);
 mi = mi === '半' ? 30 : +(mi || 0);
 if (/下午|傍晚|晚上|晚/.test(period || '') && h < 12) h += 12;
 if (/中午/.test(period || '') && h < 11) h += 12;
 if (/凌晨/.test(period || '') && h === 12) h = 0;
 return h <= 23 && mi <= 59 ? { h, mi } : null;
};

// Signs of Ukrainian words in a text with none of its own letters («вечеря з Петром о 7 вечора»).
const UK_APOSTROPHE = /[а-яіїєґ]['’ʼ][а-яіїєґ]/iu;
const UK_WORDS = /(?<![\p{L}])(?:з|із|від|вечора|ранку|нагадай|нагадати|нагадування|хв|хвилин\p{L}*|годин[уиа]?|щодня|щотижня|щомісяця|щороку|щобудня|зранку|тиждень|тижн[яіь]|тижнів|кожен|кожні|кожну|кожного|кожне|наступн(?:ого|ої|ий|у|е)|цього|цієї)(?![\p{L}])/iu;

const L = '\\p{L}';
const B = `(?<![${L}\\p{N}])`, E = `(?![${L}\\p{N}])`;
const alt = words => words.join('|');
const NUM_WORDS = { 'один': 1, 'одну': 1, 'одна': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'дві': 2, 'чотири': 4, 'п\'ять': 5, 'п’ять': 5,'a': 1, 'an': 1, 'one': 1, 'two': 2, 'three': 3, 'un': 1, 'una': 1, 'uno': 1, 'due': 2, 'tre': 3, 'une': 1, 'deux': 2, 'trois': 3, 'um': 1, 'uma': 1, 'dois': 2, 'duas': 2, 'três': 3, 'tres': 3, 'quatro': 4, 'cinco': 5 };
const number = text => NUM_WORDS[String(text || '').toLowerCase()] ?? (parseInt(text, 10) || 1);
const UNIT = [
 [/^(мин|минут|minute|min|minuti|minuto|хв)/i, 1],
 [/^(час|ч|hour|hr|h|or[ae]|heure|hora|годин)/i, 60],
 [/^(д(е|н)|day|giorn|jour|dia)/i, 1440],
 [/^(недел|week|settiman|semaine|seman|тиж)/i, 10080],
];
const unitMinutes = word => (UNIT.find(([test]) => test.test(word)) || [null, 1])[1];
const UNITS = '(?:хв(?:илин[уи]?|\\.)?|годин[уиа]?|дн(?:ів|і)|тижн(?:ів|і)|тиждень|мин(?:ут[уы]?|\\.)?|минуты|час(?:а|ов)?|ч\\.?|дн(?:я|ей)|день|недел[юиь]|minutes?|mins?|hours?|hrs?|h|days?|weeks?|minut[oi]s?|or[ae]|giorn[oi]|settiman[ae]|heures?|jours?|semaines?|horas?|dias?|semanas?)';
const NUMBER = '(\\d+|один|одну|одна|два|две|три|четыре|пять|дві|чотири|п[\'’]ять|an?|one|two|three|un[ae]?|uno|due|tre|deux|trois|uma?|dois|duas|tr[eê]s|quatro|cinco)';
// Parts of the day, for a day named with no time: the hour they mean.
const PARTS = [
 [/^(утр|morning|mattin|matin|manh[aã]|вранц|уранц|зранк)/i, 9], [/^(дн[ёе]м|днем|afternoon|pomeriggio|après-midi|apres-midi|tarde|вдень|удень)/i, 14],
 [/^(вечер|evening|tonight|sera|stasera|soir|noite|ввечер|увечер|вечір)/i, 19], [/^(ноч|night|notte|вноч|уноч|ніч)/i, 22],
];

function read(text, { now = Date.now() } = {}) {
 const source = String(text || '');
 let rest = source;
 const spans = [];
 const out = { title: '', kind: 'task', date: null, time: null, dur: null, days: null, allDay: false, rule: null, remind: null, tag: null, priority: 0, spans };
 const today = Core.toWall(now);
 const todayDay = { y: today.y, m: today.m, d: today.d };
 let part = null, relative = null, end = null, explicitKind = null;
 // Takes the first match of a pattern out of what is left, marking where it was.
 const take = (pattern, what, handle) => {
  const regex = new RegExp(pattern, 'iu');
  const match = regex.exec(rest);
  if (!match) return false;
  if (handle(match) === false) return false;
  spans.push({ from: match.index, to: match.index + match[0].length, what });
  rest = rest.slice(0, match.index) + ' '.repeat(match[0].length) + rest.slice(match.index + match[0].length);
  return true;
 };
 const dayIndex = word => WEEKDAYS.findIndex(names => new RegExp(`^(?:${alt(names)})$`, 'iu').test(word));
 const pluralIndex = word => {
  const lower = word.toLowerCase();
  let k = PLURAL_DAYS.findIndex(names => names.includes(lower));
  if (k < 0) k = EN_PLURAL.indexOf(lower);
  if (k < 0) k = FR_PLURAL.indexOf(lower);
  return k >= 0 ? k : dayIndex(word);
 };
 const weekdayWord = `(?:${WEEKDAYS.map(alt).join('|')})`;
 const pluralWord = `(?:${[...PLURAL_DAYS.flat(), ...EN_PLURAL, ...FR_PLURAL].join('|')}|${weekdayWord})`;
 const clock = (h, mi, mark) => {
  h = +h; mi = +(mi || 0);
  const lower = String(mark || '').trim().toLowerCase().replace(/\./g, '');
  if (/^(pm|вечера|дня|вечора|di sera|del pomeriggio|du soir|de l'après-midi|de l'apres-midi|da tarde|da noite)$/.test(lower) && h < 12) h += 12;
  if (/^(am|утра|ночи|ранку|ночі|di mattina|du matin|da manhã|da manha)$/.test(lower) && h === 12) h = 0;
  return h <= 23 && mi <= 59 ? { h, mi } : null;
 };
 const MARK = "(\\s*(?:a\\.?m\\.?|p\\.?m\\.?)|\\s+(?:утра|дня|вечера|ночи|ранку|вечора|ночі|di mattina|di sera|del pomeriggio|du matin|du soir|de l'après-midi|de l'apres-midi|da manh[aã]|da tarde|da noite))?";
 // «о 9» is how Ukrainian says a time; in Russian «о 2 вариантах» is «about», so «о» is read only in Ukrainian words (a
 // letter or a word only Ukrainian has, an apostrophe inside a word, or the app speaking it).
 const ukrainian = /[іїєґ]/iu.test(source) || UK_APOSTROPHE.test(source) || UK_WORDS.test(source) || root.I18n?.lang === 'uk';
 const AT = `(?:в|во|к|на|${ukrainian ? 'об|о|' : ''}at|@|alle|all'|ore|à|às|a|vers)`;

 // Repeats: whole phrases first, so their words are not read as single days.
 take(`${B}(?:каждый|каждую|каждое|кожні|кожен|кожну|кожного|every|ogni|chaque|tous les|toutes les|a cada|todo|toda)\\s+(\\d+|other|second[oa]?|segund[oa])\\s*(${UNITS})${E}`, 'repeat', match => {
  const n = /other|second|segund/i.test(match[1]) ? 2 : number(match[1]);
  const unit = unitMinutes(match[2]);
  const freq = unit >= 10080 ? 'weekly' : unit >= 1440 ? 'daily' : null;
  if (!freq) return false;
  out.rule = { freq, interval: n };
 });
 take(`${B}(?:каждый день|ежедневно|щодня|щоденно|кожного дня|кожен день|every ?day|daily|ogni giorno|tutti i giorni|tous les jours|chaque jour|todo dia|todos os dias|diariamente)${E}`, 'repeat', () => { out.rule = { freq: 'daily' }; });
 take(`${B}(?:по будням|в будни|каждый будний день|по буднях|у будні|в будні|щобудня|кожного буднього дня|у робочі дні|в робочі дні|on weekdays|every weekday|weekdays|nei giorni feriali|dal lunedì al venerdì|en semaine|du lundi au vendredi|(?:nos\\s+)?dias [úu]teis|de segunda a sexta)${E}`, 'repeat', () => { out.rule = { freq: 'weekly', byday: [1, 2, 3, 4, 5].map(day => ({ n: 0, day })) }; });
 take(`${B}(?:по выходным|в выходные|по вихідних|у вихідні|в вихідні|on weekends|every weekend|weekends|nel weekend|le week-end|les week-ends|(?:nos\\s+)?(?:fins|finais) de semana|todo (?:fim|final) de semana)${E}`, 'repeat', () => { out.rule = { freq: 'weekly', byday: [6, 0].map(day => ({ n: 0, day })) }; });
 // «по понедельникам и средам», «каждый пн, ср и пт», «every monday and friday», «tous les lundis», «toda segunda e quarta».
 take(`${B}(?:по|каждый|каждую|каждое|кожен|кожну|кожного|кожне|every|on|ogni|il|chaque|tous les|le|todo|toda|todos os|todas as|aos|às)\\s+(${pluralWord}(?:\\s*(?:,|и|і|та|and|e|et|&)\\s*${pluralWord})*)${E}`, 'repeat', match => {
  const words = match[1].split(/\s*(?:,|\s+и\s+|\s+і\s+|\s+та\s+|\s+and\s+|\s+e\s+|\s+et\s+|&)\s*/iu).filter(Boolean);
  const days = [...new Set(words.map(pluralIndex))].filter(k => k >= 0);
  if (!days.length) return false;
  // «on monday» alone is a day, not a repeat; «on mondays» is a repeat.
  if (/^(on|il|le|aos|às)\s/i.test(match[0]) && !words.some(word => EN_PLURAL.includes(word.toLowerCase()) || FR_PLURAL.includes(word.toLowerCase()) || PLURAL_DAYS.some(group => group.includes(word.toLowerCase())))) return false;
  out.rule = { freq: 'weekly', byday: days.map(day => ({ n: 0, day })) };
 });
 take(`${B}(?:каждую неделю|еженедельно|щотижня|щотижнево|кожного тижня|кожен тиждень|every week|weekly|ogni settimana|chaque semaine|toutes les semaines|toda semana|todas as semanas|semanalmente)${E}`, 'repeat', () => { out.rule = { freq: 'weekly' }; });
 take(`${B}(?:каждый месяц|ежемесячно|щомісяця|щомісячно|кожного місяця|кожен місяць|every month|monthly|ogni mese|chaque mois|tous les mois|todo m[eê]s|todos os meses|mensalmente)${E}`, 'repeat', () => { out.rule = { freq: 'monthly' }; });
 take(`${B}(?:каждый год|ежегодно|щороку|щорічно|кожного року|кожен рік|every year|yearly|annually|ogni anno|chaque année|chaque annee|tous les ans|todo ano|todos os anos|anualmente)${E}`, 'repeat', () => { out.rule = { freq: 'yearly' }; });

 // Chinese repeats (no word spaces needed).
 take(`每(?:隔)?(\\d+|两|二|三|四|五)\\s*(个?周|天)`, 'repeat', match => {
  const n = zhNum(match[1]);
  out.rule = { freq: /周/.test(match[2]) ? 'weekly' : 'daily', interval: n };
 });
 take(`(?:每天|每日)`, 'repeat', () => { out.rule = { freq: 'daily' }; });
 take(`(?:每个?工作日|工作日|周一[到至]周五)`, 'repeat', () => { out.rule = { freq: 'weekly', byday: [1, 2, 3, 4, 5].map(day => ({ n: 0, day })) }; });
 take(`(?:每个?周末|每逢周末)`, 'repeat', () => { out.rule = { freq: 'weekly', byday: [6, 0].map(day => ({ n: 0, day })) }; });
 take(`每(?:周|星期|礼拜)([一二三四五六日天](?:\\s*[、,，和与及]\\s*(?:周|星期|礼拜)?[一二三四五六日天])*)`, 'repeat', match => {
  const days = [...new Set([...match[1].matchAll(/[一二三四五六日天]/g)].map(m => ZH_DAYS[m[0]]))];
  if (!days.length) return false;
  out.rule = { freq: 'weekly', byday: days.map(day => ({ n: 0, day })) };
 });
 take(`(?:每周|每星期|每礼拜)`, 'repeat', () => { out.rule = { freq: 'weekly' }; });
 take(`(?:每个?月)`, 'repeat', () => { out.rule = { freq: 'monthly' }; });
 take(`(?:每年)`, 'repeat', () => { out.rule = { freq: 'yearly' }; });

 // A reminder: «напомни за 15 минут», «за час», «remind me 30 min before», «avvisami 10 minuti prima», «lembrar 15 min antes».
 take(`${B}(?:(?:напомни(?:ть)?|напоминание|нагадай|нагадати|нагадування)\\s+)?за\\s+(?:${NUMBER}\\s*)?(полчаса|півгодини|пів години|${UNITS})(?:\\s+до)?${E}`, 'remind', match => {
  out.remind = /полчаса|пів/i.test(match[2]) ? 30 : number(match[1] || '1') * unitMinutes(match[2]);
 });
 take(`${B}(?:remind(?: me)?|alert(?: me)?|avvisami|ricordami|rappelle(?:-moi)?|lembrar|lembre(?:-me)?|me lembre|avisar|avise(?:-me)?)\\s+(?:${NUMBER}\\s*)?(half an hour|meia hora|${UNITS})\\s+(?:before|earlier|prima|avant|antes)${E}`, 'remind', match => {
  out.remind = /half|meia/i.test(match[2]) ? 30 : number(match[1] || '1') * unitMinutes(match[2]);
 });
 take(`${B}(?:напомни(?:ть)?|нагадай|нагадати|remind me|avvisami|ricordami|rappelle-moi|lembrar|lembre-me|me lembre|avisar|avise-me)${E}`, 'remind', () => { if (out.remind == null) out.remind = 0; });
 take(`提前\\s*(半|\\d+|一|二|两|三|四|五)?\\s*(个?小时|分钟|分|天|周)(?:提醒我?)?`, 'remind', match => {
  out.remind = match[1] === '半' && /小时/.test(match[2]) ? 30 : zhNum(match[1] || '1') * zhUnitMinutes(match[2]);
 });
 take(`提醒我`, 'remind', () => { if (out.remind == null) out.remind = 0; });

 // A tag and how much it matters.
 // A Ukrainian tag keeps the apostrophe inside its word (#сім'я).
 take(ukrainian ? `(?:^|\\s)#([${L}\\p{N}](?:[${L}\\p{N}_-]|['’ʼ](?=${L}))*)` : `(?:^|\\s)#([${L}\\p{N}][${L}\\p{N}_-]*)`, 'tag', match => { out.tag = match[1]; });
 take(`(?:^|\\s)(!{1,3})(?=\\s|$)`, 'priority', match => { out.priority = match[1].length; });
 take(`${B}(?:важно|срочно|важливо|терміново|urgent|important|urgente|importante)${E}`, 'priority', () => { out.priority = Math.max(out.priority, 2); });
 take(`(?:紧急|重要)`, 'priority', () => { out.priority = Math.max(out.priority, 2); });
 take(`${B}(?:весь день|целый день|цілий день|увесь день|all ?day|tutto il giorno|toute la journée|toute la journee|(?:o\\s+)?dia todo|(?:o\\s+)?dia inteiro)${E}`, 'time', () => { out.allDay = true; explicitKind = 'event'; });
 take(`(?:一整天|全天)`, 'time', () => { out.allDay = true; explicitKind = 'event'; });

 // Times from … to: «с 10 до 11:30», «10-11», «from 3pm to 4pm», «dalle 9 alle 10», «de 14h à 15h», «das 10 às 11:30».
 const T = `(\\d{1,2})(?:[:.h](\\d{2}))?h?${MARK}`;
 take(`${B}(?:с|з|із|від|from|dalle|de|das)?\\s*${T}\\s*(?:-|–|—|до|to|till|until|alle|à|às|a)\\s*${T}${E}`, 'time', match => {
  const a = clock(match[1], match[2], match[3] || match[6]), b = clock(match[4], match[5], match[6]);
  if (!a || !b) return false;
  // «с 10 до 11» needs no mark; a bare «10-11» could be a date range or a number: only with times of day around.
  if (!/^(с|з|із|від|from|dalle|de|das)\s/i.test(match[0].trim()) && !match[2] && !match[5] && !match[3] && !match[6] && !/\d\s*[-–—]\s*\d/.test(match[0])) return false;
  out.time = Core.timeKey(a);
  let minutes = (b.h * 60 + b.mi) - (a.h * 60 + a.mi);
  // «с 7 до 9 вечера»: the mark of the end belongs to the start too.
  if (minutes < 0 && match[6] && !match[3] && a.h + 12 <= 23) { a.h += 12; out.time = Core.timeKey(a); minutes = (b.h * 60 + b.mi) - (a.h * 60 + a.mi); }
  if (minutes <= 0) minutes += 1440;
  out.dur = minutes;
  explicitKind = 'event';
 });
 // How long: «на час», «на 30 минут», «for 2 hours», «per un'ora», «pendant 45 minutes», «por 2 horas».
 take(`${B}(?:на|for|per|pendant|durant|por|durante)\\s+(?:${NUMBER}\\s*)?(полчаса|півгодини|пів години|half an hour|mezz'ora|une demi-heure|meia hora|${UNITS})${E}`, 'time', match => {
  const unit = match[2];
  if (/полчаса|пів|half|mezz|demi|meia/i.test(unit)) out.dur = 30;
  else { const minutes = number(match[1] || '1') * unitMinutes(unit); if (minutes >= 1440) return false; out.dur = minutes; }
  explicitKind = 'event';
 });
 // In a while: «через 2 часа», «через 15 минут», «in 3 days», «tra 2 ore», «dans 10 minutes», «daqui a 2 horas».
 take(`${B}(?:через|in|tra|fra|dans|em|daqui a)\\s+(?:${NUMBER}\\s*)?(полчаса|півгодини|пів години|half an hour|mezz'ora|une demi-heure|meia hora|${UNITS})${E}`, 'date', match => {
  const unit = match[2];
  const minutes = /полчаса|пів|half|mezz|demi|meia/i.test(unit) ? 30 : number(match[1] || '1') * unitMinutes(unit);
  relative = minutes;
 });
 // Chinese time range, duration, and relative time ("上午10点到11点半", "持续15分钟", "2小时后").
 if (!out.time) take(`从?\\s*(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上)?\\s*(\\d{1,2}|十二|十一|[一二三四五六七八九十])(?:[:：](\\d{2})|[点时](?:(\\d{1,2})分?|(半))?)\\s*(?:到|至|~|[-–—])\\s*(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上)?\\s*(\\d{1,2}|十二|十一|[一二三四五六七八九十])(?:[:：](\\d{2})|[点时](?:(\\d{1,2})分?|(半))?)`, 'time', match => {
  const hasZh = /[点时到至早上下午傍晚凌晨中午半]/.test(match[0]);
  if (!hasZh) return false;
  const a = zhClock(match[2], match[3] || match[4] || match[5], match[1] || match[6]);
  const b = zhClock(match[7], match[8] || match[9] || match[10], match[6] || match[1]);
  if (!a || !b) return false;
  out.time = Core.timeKey(a);
  let minutes = (b.h * 60 + b.mi) - (a.h * 60 + a.mi);
  if (minutes < 0 && match[6] && !match[1] && a.h + 12 <= 23) { a.h += 12; out.time = Core.timeKey(a); minutes = (b.h * 60 + b.mi) - (a.h * 60 + a.mi); }
  if (minutes <= 0) minutes += 1440;
  out.dur = minutes;
  explicitKind = 'event';
 });
 if (out.dur == null) take(`(?:持续|时长|共|用时)\\s*(半|\\d+|一|二|两|三|四|五)\\s*(个?小时|分钟)`, 'time', match => {
  const minutes = match[1] === '半' && /小时/.test(match[2]) ? 30 : zhNum(match[1]) * zhUnitMinutes(match[2]);
  if (minutes >= 1440) return false;
  out.dur = minutes;
  explicitKind = 'event';
 });
 if (relative == null) take(`(半|\\d+|一|二|两|三|四|五)\\s*(个?小时|分钟|分|天|周)(?:后|之后|以后)`, 'date', match => {
  relative = match[1] === '半' && /小时/.test(match[2]) ? 30 : zhNum(match[1]) * zhUnitMinutes(match[2]);
 });

 // Days by date: «25.11», «25/11/2026», «2026-11-25», «25 ноября», «nov 25», «3 de dezembro», «25-го», «the 25th», «il 25», «le 25».
 const monthWord = `(${MONTHS.map(names => `(?:${alt(names)})`).join('|')})\\p{L}*\\.?`;
 const monthOf = word => MONTHS.findIndex(names => new RegExp(`^(?:${alt(names)})`, 'iu').test(word)) + 1;
 const setDate = (y, m, d, yearGiven) => {
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= Core.daysIn(y, m))) return false;
  // A day with no year that has passed this year is next year's.
  if (!yearGiven && Core.dayNumber(y, m, d) < Core.dayNumber(todayDay.y, todayDay.m, todayDay.d)) { y += 1; if (d > Core.daysIn(y, m)) return false; }
  out.date = Core.dayKey({ y, m, d });
 };
 take(`${B}(\\d{4})-(\\d{2})-(\\d{2})${E}`, 'date', match => setDate(+match[1], +match[2], +match[3], true));
 take(`${B}(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?${E}`, 'date', match => {
  const year = match[3] ? (match[3].length === 2 ? 2000 + +match[3] : +match[3]) : todayDay.y;
  return setDate(year, +match[2], +match[1], !!match[3]);
 });
 take(`${B}(\\d{1,2})(?:-?(?:го|е|ое)|st|nd|rd|th|er)?\\s+(?:de\\s+)?${monthWord}(?:\\s+(?:de\\s+)?(\\d{4}))?${E}`, 'date', match => {
  const k = monthOf(match[0].replace(/^\d{1,2}\S*\s+(?:de\s+)?/iu, ''));
  return setDate(match[match.length - 1] ? +match[match.length - 1] : todayDay.y, k, +match[1], !!match[match.length - 1]);
 });
 take(`${B}${monthWord}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?${E}`, 'date', match => {
  const k = monthOf(match[0]);
  const nums = match[0].match(/\d+/g);
  return setDate(nums[1] ? +nums[1] : todayDay.y, k, +nums[0], !!nums[1]);
 });
 take(`${B}(?:(?:the|il|le)\\s+)?(\\d{1,2})(?:-?(?:го|ое)|st|nd|rd|th|er)${E}`, 'date', match => {
  let { y, m } = todayDay;
  const d = +match[1];
  if (d < todayDay.d) { m += 1; if (m > 12) { m = 1; y += 1; } }
  return setDate(y, m, d, true);
 });
 if (!out.date) take(`${B}dia\\s+(\\d{1,2})${E}`, 'date', match => {
  let { y, m } = todayDay;
  const d = +match[1];
  if (d < todayDay.d) { m += 1; if (m > 12) { m = 1; y += 1; } }
  return setDate(y, m, d, true);
 });
 // Chinese explicit date: «12月3日», «2026年12月3号».
 if (!out.date) take(`(?:(\\d{4})年)?\\s*(\\d{1,2})月(\\d{1,2})[日号]`, 'date', match => {
  return setDate(match[1] ? +match[1] : todayDay.y, +match[2], +match[3], !!match[1]);
 });

 // Days by name: «сегодня», «завтра», «послезавтра», «today», «tonight», «domani», «après-demain», «hoje», «amanhã».
 const WORD_DAYS = [
  [`послезавтра|післязавтра|day after tomorrow|dopodomani|après-demain|apres-demain|depois de amanh[aã]`, 2],
  [`завтра|tomorrow|domani|demain|amanh[aã]`, 1],
  [`сегодня|сьогодні|today|tonight|oggi|stasera|aujourd'hui|aujourd’hui|ce soir|hoje [àa] noite|hoje`, 0],
 ];
 for (const [words, shift] of WORD_DAYS) {
  if (out.date) break;
  take(`${B}(?:${words})${E}`, 'date', match => {
   out.date = Core.dayKey(Core.addDays(todayDay, shift));
   if (/tonight|stasera|ce soir|hoje [àa] noite/i.test(match[0])) part = 19;
  });
 }
 if (!out.date) {
  for (const [words, shift, p] of [['后天', 2, null], ['明早', 1, 9], ['明晚', 1, 19], ['明天', 1, null], ['今早', 0, 9], ['今晚', 0, 19], ['今天', 0, null]]) {
   if (out.date) break;
   take(words, 'date', () => {
    out.date = Core.dayKey(Core.addDays(todayDay, shift));
    if (p != null) part = p;
   });
  }
 }
 // «в пятницу», «on friday», «next friday», «в следующий вторник», «venerdì», «vendredi prochain», «na próxima sexta».
 if (!out.date) take(`${B}(?:(?:в|во|у|on|this|этот|эту|в эту|в этот|цього|цієї|цю|цей|у цю|у цей|в цю|в цей|na|no|nesta|neste|esta|este)\\s+)?(?:(следующ\\p{L}*|наступн\\p{L}*|next|prossim[oa]|prochain|pr[óo]xim[oa])\\s+)?(${weekdayWord})(?:\\s+(prossim[oa]|prochain|pr[óo]xim[oa]|que vem))?${E}`, 'date', match => {
  const k = dayIndex(match[2]);
  if (k < 0) return false;
  let shift = (k - weekday(todayDay) + 7) % 7;
  if (match[1] || match[3]) { const daysToSunday = (7 - weekday(todayDay)) % 7; if (shift <= daysToSunday) shift += 7; }
  out.date = Core.dayKey(Core.addDays(todayDay, shift));
  if (out.rule?.freq === 'weekly' && !out.rule.byday) out.rule.byday = [{ n: 0, day: k }];
 });
 // Chinese weekday: «周五», «下周三», «星期二», «下个礼拜五».
 if (!out.date) take(`(下个?|这个?|本)?(?:周|星期|礼拜)([一二三四五六日天])`, 'date', match => {
  const k = ZH_DAYS[match[2]];
  if (k == null) return false;
  let shift = (k - weekday(todayDay) + 7) % 7;
  if (/^下/.test(match[1] || '')) { const daysToSunday = (7 - weekday(todayDay)) % 7; if (shift <= daysToSunday) shift += 7; }
  out.date = Core.dayKey(Core.addDays(todayDay, shift));
  if (out.rule?.freq === 'weekly' && !out.rule.byday) out.rule.byday = [{ n: 0, day: k }];
 });

 // A time of day: «в 9», «в 9:30», «9:30», «18.30», «9am», «at 7 pm», «alle 20», «à 14h30», «às 14h30», «9h», «в 7 вечера».
 const takeTime = () => take(`${B}${AT}\\s*(\\d{1,2})(?:[:.h](\\d{2}))?h?(?:\\s*час\\p{L}*)?${MARK}${E}`, 'time', match => {
  const time = clock(match[1], match[2], match[3]);
  if (!time) return false;
  // «на 5» is not a time; «в 2026» is a year.
  if (/^на/i.test(match[0]) && !match[2]) return false;
  out.time = Core.timeKey(time);
 }) || take(`${B}(\\d{1,2})(?:[:.](\\d{2})|h(\\d{2})?)${MARK}${E}`, 'time', match => {
  const time = clock(match[1], match[2] || match[3], match[4]);
  if (!time) return false;
  out.time = Core.timeKey(time);
 }) || take(`${B}(\\d{1,2})\\s*(a\\.?m\\.?|p\\.?m\\.?)${E}`, 'time', match => {
  const time = clock(match[1], 0, match[2]);
  if (!time) return false;
  out.time = Core.timeKey(time);
 });
 if (!out.time) takeTime();
 // Chinese time: «下午3点», «晚上7点半», «早上9点», «14点30分», «18:30» (even adjacent to Han chars).
 if (!out.time) take(`(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上)?\\s*(\\d{1,2}|十二|十一|[一二三四五六七八九十])(?:[:：](\\d{2})|[点时](?:(\\d{1,2})分?|(半))?)`, 'time', match => {
  if (!match[3] && !/[点时]/.test(match[0])) return false;
  const time = zhClock(match[2], match[3] || match[4] || match[5], match[1]);
  if (!time) return false;
  out.time = Core.timeKey(time);
 });
 if (!out.time) take(`${B}(?:(?:в|ao|à|о)\\s+)?(полдень|опівдні|полудень|noon|midday|mezzogiorno|midi|meio[- ]dia|полночь|опівночі|midnight|mezzanotte|minuit|meia[- ]noite)${E}`, 'time', match => { out.time = /пол[дн]ень|опівдні|полудень|noon|midday|mezzogiorno|midi|meio/i.test(match[1]) ? '12:00' : '00:00'; });
 if (!out.time) take(`(中午|午夜|半夜)`, 'time', match => { out.time = match[1] === '中午' ? '12:00' : '00:00'; });
 // A part of the day stands for an hour only when no time was given.
 take(`${B}(?:(?:с|по|in the|di|du|le|de|pela|à)\\s+)?(утр\\p{L}*|дн[ёе]м|днем|${ukrainian ? 'вечер(?![яіюе])' : 'вечер'}\\p{L}*|ноч\\p{L}*${ukrainian ? '|вранці|уранці|зранку|вдень|удень|ввечері|увечері|вечір|вечора|вночі|уночі|ніч' : ''}|morning|afternoon|evening|night|mattin[ao]|pomeriggio|sera|notte|matin|après-midi|apres-midi|soir|manh[aã]|tarde|noite)${E}`, 'time', match => {
  const hour = (PARTS.find(([test]) => test.test(match[1])) || [null, null])[1];
  if (hour == null) return false;
  if (!out.time) part = hour;
 });
 if (!out.time && part == null) take(`(早上|早晨|清晨|上午|下午|傍晚|晚上)`, 'time', match => {
  part = /早|清|上午/.test(match[1]) ? 9 : /下午/.test(match[1]) ? 14 : 19;
 });

 // In a while: a moment from now, its day and its time.
 if (relative != null && !out.date) {
  const wall = Core.toWall(now + relative * 60000);
  out.date = Core.dayKey(wall);
  if (relative < 1440 && !out.time) out.time = Core.timeKey({ h: wall.h, mi: wall.mi });
 }
 if (!out.time && part != null && out.date) out.time = Core.timeKey({ h: part, mi: 0 });
 // No day: the first one it can be from now — today if its time is still ahead (or it has none), else the next; for a
 // repeat on days of the week, the first of those days.
 if (!out.date && (out.time || out.rule)) {
  const days = out.rule?.byday?.map(item => item.day);
  const [h, mi] = out.time ? out.time.split(':').map(Number) : [24, 0];
  for (let shift = 0; shift < 8; shift++) {
   const day = Core.addDays(todayDay, shift);
   if (days?.length && !days.includes(weekday(day))) continue;
   if (shift === 0 && out.time && h * 60 + mi <= today.h * 60 + today.mi) continue;
   out.date = Core.dayKey(day);
   break;
  }
 }
 if (out.rule) out.rule = Core.clean(out.rule);

 // The title: what is left, without the little words that went with what was taken.
 const DANGLING = /^(?:в|во|на|к|с|до|по|и|з|із|від|і|at|on|in|by|to|for|and|alle|all'|il|la|le|à|às|a|de|du|das|da|do|na|no|em|por|para|ao|aos|et|e|在|于|的|,|，|。|-|–|—|:|：)$/iu;
 // Ukrainian «о», «у», «та» are words of a Russian title too, so they go only from Ukrainian words.
 const dangling = word => DANGLING.test(word) || (ukrainian && /^(?:о|об|у|та)$/iu.test(word));
 let words = rest.split(/\s+/).filter(Boolean);
 while (words.length && dangling(words[0])) words.shift();
 while (words.length && dangling(words[words.length - 1])) words.pop();
 // Inner leftovers like «встреча в с Анной» lose the lone preposition that belonged to a taken time.
 words = words.filter((word, k) => !(dangling(word) && k + 1 < words.length && dangling(words[k + 1])));
 out.title = words.join(' ').replace(/\s+([,.!?;:，。！？；：])/g, '$1').replace(/^[,.;:，。；：\s]+|[,;:，。；：\s]+$/g, '').trim();
 if (out.title) out.title = out.title[0].toUpperCase() + out.title.slice(1);
 out.kind = explicitKind || (EVENT_WORDS.test(out.title) && out.time ? 'event' : 'task');
 if (out.kind === 'event' && out.time && out.dur == null) out.dur = 60;
 if (out.allDay) out.time = null;
 spans.sort((a, b) => a.from - b.from);
 return out;
}

function weekday(day) {
 return Core.weekday(day);
}

const CalendarWords = { read };
if (typeof module === 'object' && module.exports) module.exports = CalendarWords;
else root.CalendarWords = CalendarWords;
})(typeof window === 'undefined' ? globalThis : window);
