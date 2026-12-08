'use strict';

// The app's language, as this side knows it. The page picks it (i18n.js) and says so here; what this side itself puts on
// screen follows: the tray's menu and the menu under the right button in the browser. It is kept in a file of its own,
// so the tray speaks it before any window has opened.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const STRINGS = {
 en: {
  'tray.open': 'Open OpenGhost', 'tray.quick': 'Quick chat', 'tray.quit': 'Quit OpenGhost',
  'menu.openLink': 'Open link in new tab', 'menu.copyLink': 'Copy link address', 'menu.openImage': 'Open image in new tab', 'menu.copyImage': 'Copy image',
  'menu.cut': 'Cut', 'menu.copy': 'Copy', 'menu.paste': 'Paste', 'menu.selectAll': 'Select all',
  'menu.back': 'Back', 'menu.forward': 'Forward', 'menu.reload': 'Reload', 'menu.inspect': 'Inspect',
  'cal.now': 'Now', 'cal.in': 'In {n} min', 'cal.inHours': 'In {n} h', 'cal.today': 'Today', 'cal.tomorrow': 'Tomorrow', 'cal.allDay': 'All day',
 },
 it: {
  'tray.open': 'Apri OpenGhost', 'tray.quick': 'Chat rapida', 'tray.quit': 'Esci da OpenGhost',
  'menu.openLink': 'Apri link in una nuova scheda', 'menu.copyLink': 'Copia indirizzo del link', 'menu.openImage': 'Apri immagine in una nuova scheda', 'menu.copyImage': 'Copia immagine',
  'menu.cut': 'Taglia', 'menu.copy': 'Copia', 'menu.paste': 'Incolla', 'menu.selectAll': 'Seleziona tutto',
  'menu.back': 'Indietro', 'menu.forward': 'Avanti', 'menu.reload': 'Ricarica', 'menu.inspect': 'Ispeziona',
  'cal.now': 'Adesso', 'cal.in': 'Tra {n} min', 'cal.inHours': 'Tra {n} h', 'cal.today': 'Oggi', 'cal.tomorrow': 'Domani', 'cal.allDay': 'Tutto il giorno',
 },
 fr: {
  'tray.open': 'Ouvrir OpenGhost', 'tray.quick': 'Chat rapide', 'tray.quit': 'Quitter OpenGhost',
  'menu.openLink': 'Ouvrir le lien dans un nouvel onglet', 'menu.copyLink': 'Copier l’adresse du lien', 'menu.openImage': 'Ouvrir l’image dans un nouvel onglet', 'menu.copyImage': 'Copier l’image',
  'menu.cut': 'Couper', 'menu.copy': 'Copier', 'menu.paste': 'Coller', 'menu.selectAll': 'Tout sélectionner',
  'menu.back': 'Précédent', 'menu.forward': 'Suivant', 'menu.reload': 'Recharger', 'menu.inspect': 'Inspecter',
  'cal.now': 'Maintenant', 'cal.in': 'Dans {n} min', 'cal.inHours': 'Dans {n} h', 'cal.today': 'Aujourd’hui', 'cal.tomorrow': 'Demain', 'cal.allDay': 'Toute la journée',
 },
 pt: {
  'tray.open': 'Abrir OpenGhost', 'tray.quick': 'Chat rápido', 'tray.quit': 'Sair do OpenGhost',
  'menu.openLink': 'Abrir link em nova aba', 'menu.copyLink': 'Copiar endereço do link', 'menu.openImage': 'Abrir imagem em nova aba', 'menu.copyImage': 'Copiar imagem',
  'menu.cut': 'Recortar', 'menu.copy': 'Copiar', 'menu.paste': 'Colar', 'menu.selectAll': 'Selecionar tudo',
  'menu.back': 'Voltar', 'menu.forward': 'Avançar', 'menu.reload': 'Recarregar', 'menu.inspect': 'Inspecionar',
  'cal.now': 'Agora', 'cal.in': 'Em {n} min', 'cal.inHours': 'Em {n} h', 'cal.today': 'Hoje', 'cal.tomorrow': 'Amanhã', 'cal.allDay': 'Dia todo',
 },
 ru: {
  'tray.open': 'Открыть OpenGhost', 'tray.quick': 'Быстрый чат', 'tray.quit': 'Выйти из OpenGhost',
  'menu.openLink': 'Открыть ссылку в новой вкладке', 'menu.copyLink': 'Копировать адрес ссылки', 'menu.openImage': 'Открыть картинку в новой вкладке', 'menu.copyImage': 'Копировать картинку',
  'menu.cut': 'Вырезать', 'menu.copy': 'Копировать', 'menu.paste': 'Вставить', 'menu.selectAll': 'Выделить всё',
  'menu.back': 'Назад', 'menu.forward': 'Вперёд', 'menu.reload': 'Обновить', 'menu.inspect': 'Просмотреть код',
  'cal.now': 'Сейчас', 'cal.in': 'Через {n} мин', 'cal.inHours': 'Через {n} ч', 'cal.today': 'Сегодня', 'cal.tomorrow': 'Завтра', 'cal.allDay': 'Весь день',
 },
 uk: {
  'tray.open': 'Відкрити OpenGhost', 'tray.quick': 'Швидкий чат', 'tray.quit': 'Вийти з OpenGhost',
  'menu.openLink': 'Відкрити посилання в новій вкладці', 'menu.copyLink': 'Копіювати адресу посилання', 'menu.openImage': 'Відкрити картинку в новій вкладці', 'menu.copyImage': 'Копіювати картинку',
  'menu.cut': 'Вирізати', 'menu.copy': 'Копіювати', 'menu.paste': 'Вставити', 'menu.selectAll': 'Виділити все',
  'menu.back': 'Назад', 'menu.forward': 'Вперед', 'menu.reload': 'Оновити', 'menu.inspect': 'Переглянути код',
  'cal.now': 'Зараз', 'cal.in': 'За {n} хв', 'cal.inHours': 'За {n} год', 'cal.today': 'Сьогодні', 'cal.tomorrow': 'Завтра', 'cal.allDay': 'Увесь день',
 },
 zh: {
  'tray.open': '打开 OpenGhost', 'tray.quick': '快速聊天', 'tray.quit': '退出 OpenGhost',
  'menu.openLink': '在新标签页中打开链接', 'menu.copyLink': '复制链接地址', 'menu.openImage': '在新标签页中打开图片', 'menu.copyImage': '复制图片',
  'menu.cut': '剪切', 'menu.copy': '复制', 'menu.paste': '粘贴', 'menu.selectAll': '全选',
  'menu.back': '后退', 'menu.forward': '前进', 'menu.reload': '刷新', 'menu.inspect': '检查元素',
  'cal.now': '现在', 'cal.in': '{n} 分钟后', 'cal.inHours': '{n} 小时后', 'cal.today': '今天', 'cal.tomorrow': '明天', 'cal.allDay': '全天',
 },
};

let lang = 'en';
const file = () => path.join(app.getPath('userData'), 'lang.json');

function load() {
 try {
  const saved = JSON.parse(fs.readFileSync(file(), 'utf8')).lang;
  if (saved in STRINGS) lang = saved;
 } catch {}
}

// True when the language has changed.
function set(next) {
 if (!Object.hasOwn(STRINGS, next) || next === lang) return false;
 lang = next;
 fs.promises.writeFile(file(), JSON.stringify({ lang })).catch(() => {});
 return true;
}

const t = key => STRINGS[lang][key] ?? STRINGS.en[key] ?? key;

module.exports = { load, set, t, get lang() { return lang; } };
