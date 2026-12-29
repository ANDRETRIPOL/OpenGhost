'use strict';

// The days a question names: «вчера», "last week", « en novembre », «3 дня назад», "am 5"… In a search they lift what was
// said then and hide nothing: «ехал домой вчера» may be a chat of yesterday, or one from June where the word was said.
const DAY = 86400000;
const midnight = time => { const d = new Date(time); d.setHours(0, 0, 0, 0); return d.getTime(); };
// A day is moved through the calendar, not by 24 hours: a night when the clocks change is no edge.
const shift = (time, days) => { const d = new Date(time); d.setDate(d.getDate() + days); return d.getTime(); };
const monday = time => shift(midnight(time), -((new Date(time).getDay() + 6) % 7));

const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])';
const say = (source, find) => ({ re: new RegExp(`${B}(?:${source})${E}`, 'iu'), find });
const days = (from, to = from + 1) => now => ({ from: shift(midnight(now), from), to: shift(midnight(now), to) });
const SAID = [
 say('позавчера|позавчора|day before yesterday|avant-hier|l\'altro ieri|ieri l\'altro|anteontem', days(-2)), say('前天', days(-2)),
 say('вчера|вчора|yesterday|hier|ieri|ontem', days(-1)),
 say('сегодня|сьогодні|today|aujourd\'hui|oggi|hoje', days(0)),
 say('(?:на |в )?(?:прошлой|той) неделе|(?:на |в )?прошлую неделю|минулого тижня|(?:на )?минулому тижні|last week|la semaine derni[eè]re|la settimana scorsa|settimana scorsa|(?:na )?semana passada', now => ({ from: shift(monday(now), -7), to: monday(now) })),
 say('(?:на )?этой неделе|(?:на )?цьому тижні|цього тижня|this week|cette semaine|questa settimana|(?:n)?esta semana', now => ({ from: monday(now), to: shift(monday(now), 7) })),
 say('(?:в )?прошлом месяце|минулого місяця|last month|le mois dernier|(?:il )?mese scorso|(?:no )?m[eê]s passado', now => { const d = new Date(now); return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), to: new Date(d.getFullYear(), d.getMonth(), 1).getTime() }; }),
 say('(?:в )?этом месяце|цього місяця|this month|ce mois(?:-ci)?|questo mese|(?:n)?este m[eê]s', now => { const d = new Date(now); return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() }; }),
 say('неделю назад|тиждень тому|a week ago|il y a une semaine|una settimana fa|(?:h[aá] )?uma semana atr[aá]s', days(-9, -5)),
 say('месяц назад|місяць тому|a month ago|il y a un mois|un mese fa|(?:h[aá] )?um m[eê]s atr[aá]s', days(-38, -24)),
];
// Chinese writes no spaces, so its words have no edges.
const HAN = [['昨天', days(-1)], ['今天', days(0)], ['上周', SAID[4].find], ['上星期', SAID[4].find], ['这周', SAID[5].find], ['本周', SAID[5].find], ['上个月', SAID[6].find], ['这个月', SAID[7].find]];
const AGO = [/(\d{1,3}|два|две|дві|три|чотири|четыре|two|three|four|deux|trois|due|tre|dois|duas|tr[eê]s)\s+(день|дня|дней|дні|днів|days?|jours?|giorni|dias|недели|недель|тижні|тижнів|weeks?|semaines?|settimane|semanas|天|месяца|месяцев|місяці|місяців|months?|mois|mesi|meses)\s*(?:назад|тому|ago|fa|atr[aá]s|前)/iu, /(?:il y a|h[aá])\s+(\d{1,3}|deux|trois|dois|duas|tr[eê]s)\s+(jours?|semaines?|mois|dias|semanas|meses)/iu, /(\d{1,3})\s*(天|周|个月)前/u];
const COUNT = { два: 2, две: 2, дві: 2, три: 3, чотири: 4, четыре: 4, two: 2, three: 3, four: 4, deux: 2, trois: 3, due: 2, tre: 3, dois: 2, duas: 2, 'três': 3, tres: 3 };
const MONTHS = ['январ|січ|january|janvier|gennaio|janeiro', 'феврал|лют(?=ий|ого|ому)|february|f[eé]vrier|febbraio|fevereiro', 'март|берез(?=ень|ня|ні)|march|mars|marzo|mar[cç]o', 'апрел|квіт(?=ень|ня|ні)|april|avril|aprile|abril', 'ма(?=й|я|е)|трав(?=ень|ня|ні)|may|mai|maggio|maio', 'июн|черв(?=ень|ня|ні)|june|juin|giugno|junho', 'июл|лип(?=ень|ня|ні)|july|juillet|luglio|julho', 'август|серп(?=ень|ня|ні)|august|ao[uû]t|agosto', 'сентябр|верес(?=ень|ня|ні)|september|septembre|settembre|setembro', 'октябр|жовт(?=ень|ня|ні)|october|octobre|ottobre|outubro', 'ноябр|листопад|november|novembre|novembro', 'декабр|груд(?=ень|ня|ні)|december|d[eé]cembre|dicembre|dezembro'];
const TAIL = '(?:ь|я|е|ю|й|а|у|і|ень|ня|ні|ий|ого|ому)?';
const WEEK = ['воскресень[ея]|неділ[яюі]|sunday|dimanche|domenica|domingo', 'понедельник|понеділ(?:ок|ка)|monday|lundi|luned[iì]|segunda(?:-feira)?', 'вторник|вівтор(?:ок|ка)|tuesday|mardi|marted[iì]|ter[cç]a(?:-feira)?', 'сред[ауые]|серед[ауи]|wednesday|mercredi|mercoled[iì]|quarta(?:-feira)?', 'четверг|четвер|thursday|jeudi|gioved[iì]|quinta(?:-feira)?', 'пятниц[ауые]|п\'ятниц[яюі]|friday|vendredi|venerd[iì]|sexta(?:-feira)?', 'суббот[ауые]|субот[ауи]|saturday|samedi|sabato|s[aá]bado'];

// → { from, to, text } or null; `text` is what in the question named the time.
function when(question, now = Date.now()) {
 const text = String(question || '').toLowerCase().replace(/ё/g, 'е').replace(/[’ʼ`]/g, '\'');
 for (const re of AGO) {
  const m = re.exec(text);
  if (!m) continue;
  const n = Number(m[1]) || COUNT[m[1]] || 0, unit = /^(нед|тиж|week|sem|sett|周)/.test(m[2]) ? 7 : /^(мес|міс|mon|moi|mes|个月)/.test(m[2]) ? 30 : 1;
  if (n) return { ...days(-n * unit - (unit > 1 ? unit / 3 | 0 : 0), -n * unit + 1 + (unit > 1 ? unit / 3 | 0 : 0))(now), text: m[0] };
 }
 for (const { re, find } of SAID) { const m = re.exec(text); if (m) return { ...find(now), text: m[0] }; }
 for (const [word, find] of HAN) if (text.includes(word)) return { ...find(now), text: word };
 for (let k = 0; k < 12; k++) {
  const m = new RegExp(`${B}(?:(\\d{1,2})(?:\\s+de)?\\s+)?(?:(?:в|у|in|en|em|a|nel)\\s+)?(?:${MONTHS[k]})${TAIL}(?:\\s+(\\d{1,2})(?!\\d))?(?:\\s+(?:de\\s+)?(20\\d\\d))?${E}`, 'iu').exec(text);
  // "May" and « mai » are words too: alone, they name no month.
  if (!m || (k === 4 && /^(may|mai|мая?)$/.test(m[0].trim()) && text.trim() !== m[0].trim())) continue;
  const today = new Date(now), day = Number(m[1] || m[2]) || 0;
  let year = Number(m[3]) || today.getFullYear();
  if (!m[3] && new Date(year, k, day || 1) > today) year--;
  return day && day <= 31 ? { from: new Date(year, k, day).getTime(), to: new Date(year, k, day + 1).getTime(), text: m[0] } : { from: new Date(year, k, 1).getTime(), to: new Date(year, k + 1, 1).getTime(), text: m[0] };
 }
 for (let k = 0; k < 7; k++) {
  const m = new RegExp(`${B}(?:(?:в|во|у|on|le|il|la|na)\\s+)?(?:${WEEK[k]})${E}`, 'iu').exec(text);
  if (!m) continue;
  const back = ((new Date(now).getDay() - k + 7) % 7) || 7;
  return { ...days(-back)(now), text: m[0] };
 }
 return null;
}

module.exports = { when };
