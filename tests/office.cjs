'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Office = require('../desktop/office');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openghost-office-test-'));

async function main() {
 try {
  // 1. Extension detection
  assert.equal(Office.isOffice('report.docx'), true);
  assert.equal(Office.isOffice('budget.XLSX'), true);
  assert.equal(Office.isOffice('deck.pptx'), true);
  assert.equal(Office.isOffice('notes.odt'), true);
  assert.equal(Office.isOffice('sheet.ods'), true);
  assert.equal(Office.isOffice('slides.odp'), true);
  assert.equal(Office.isOffice('readme.md'), false);
  assert.equal(Office.isWritableOffice('report.docx'), true);
  assert.equal(Office.isWritableOffice('notes.odt'), false);

  // 2. Pure-Node ZIP round-trip with Unicode filenames & deflate
  const zipBuf = Office.writeZip([
   { name: 'hello.txt', data: 'Привет, OpenGhost! R$ 273,00' },
   { name: 'nested/data.json', data: JSON.stringify({ ok: true, items: Array.from({ length: 50 }, (_, i) => i) }) },
  ]);
  const parsed = Office.readZip(zipBuf);
  assert.equal(parsed.get('hello.txt').toString('utf8'), 'Привет, OpenGhost! R$ 273,00');
  assert.equal(JSON.parse(parsed.get('nested/data.json').toString('utf8')).items.length, 50);

  // 3. Native DOCX generation (pt-BR -> A4 + pt-BR language, clean OpenGhost metadata, no thumbnail.jpeg)
  const docxPath = path.join(tmp, 'relatorio.docx');
  const docxRes = await Office.writeOffice(docxPath, {
   title: 'Relatório Trimestral',
   subtitle: 'Resumo financeiro 2026',
   markdown: [
    '## Visão geral',
    'Receita total de **R$ 273,00** com *crescimento* em `Q2`.',
    '',
    '- Café especial',
    '- Assinatura mensal',
    '',
    '1. Primeiro passo',
    '2. Segundo passo',
    '',
    '| Item | Valor |',
    '| --- | --- |',
    '| Espresso | R$ 12,00 |',
    '| Combo | R$ 45,00 |',
   ].join('\n'),
  }, { lang: 'pt' });

  assert.equal(docxRes.format, 'docx');
  assert.equal(docxRes.paper, 'a4');
  assert.equal(docxRes.language, 'pt-BR');
  assert.equal(docxRes.created, true);
  assert.ok(docxRes.bytes > 500);

  const docxZip = Office.readZip(fs.readFileSync(docxPath));
  assert.equal(docxZip.has('docProps/thumbnail.jpeg'), false, 'must not contain stray thumbnail.jpeg');
  const appXml = docxZip.get('docProps/app.xml').toString('utf8');
  assert.ok(appXml.includes('<Application>OpenGhost</Application>'));
  assert.ok(!/Microsoft Macintosh Word|Openpyxl/i.test(appXml));
  const docXml = docxZip.get('word/document.xml').toString('utf8');
  assert.ok(docXml.includes('w:w="11906" w:h="16838"'), 'A4 page size expected for pt locale');
  assert.ok(docXml.includes('w:val="pt-BR"'), 'pt-BR language tag expected');

  // Round-trip read DOCX
  const docxRead = await Office.readOffice(docxPath);
  assert.equal(docxRead.office, 'docx');
  assert.ok(docxRead.text.includes('# Relatório Trimestral'));
  assert.ok(docxRead.text.includes('## Visão geral'));
  assert.ok(docxRead.text.includes('R$ 273,00'));
  assert.ok(docxRead.text.includes('| Espresso | R$ 12,00 |'));
  assert.ok(docxRead.text.includes('- Café especial'));

  // US locale defaults to Letter + title deduplication when markdown starts with same # Heading
  const docxEnPath = path.join(tmp, 'memo.docx');
  const docxEnRes = await Office.writeOffice(docxEnPath, { title: 'US Memo', markdown: '# US Memo\n\nHello world.' }, { lang: 'en' });
  assert.equal(docxEnRes.paper, 'letter');
  assert.equal(docxEnRes.language, 'en-US');
  const docxEnRead = await Office.readOffice(docxEnPath);
  assert.equal(docxEnRead.text.split('# US Memo').length - 1, 1, 'title heading should not be duplicated');

  // 4. Native XLSX generation (multi-sheet, numbers, formulas, booleans, clean metadata)
  const xlsxPath = path.join(tmp, 'budget.xlsx');
  const xlsxRes = await Office.writeOffice(xlsxPath, {
   title: 'Budget 2026',
   sheets: [
    {
     name: 'Расходы',
     headers: ['Статья', 'Сумма', 'Оплачено'],
     rows: [
      ['Аренда', 120000, true],
      ['Зёрна', 45500.5, false],
      ['Итого', '=SUM(B2:B3)', true],
     ],
    },
    {
     name: 'Сводка',
     headers: ['Показатель', 'Значение'],
     rows: [['Точек', 3]],
    },
   ],
  }, { lang: 'ru' });

  assert.equal(xlsxRes.format, 'xlsx');
  assert.equal(xlsxRes.sheets, 2);
  const xlsxZip = Office.readZip(fs.readFileSync(xlsxPath));
  assert.ok(xlsxZip.get('docProps/app.xml').toString('utf8').includes('OpenGhost'));
  assert.ok(!/openpyxl/i.test(xlsxZip.get('docProps/app.xml').toString('utf8')));
  assert.ok(xlsxZip.get('xl/worksheets/sheet1.xml').toString('utf8').includes('<f>SUM(B2:B3)</f>'));

  const xlsxRead = await Office.readOffice(xlsxPath);
  assert.equal(xlsxRead.office, 'xlsx');
  assert.equal(xlsxRead.sheets, 2);
  assert.ok(xlsxRead.text.includes('## Sheet: Расходы'));
  // The headers stand over the rows: they were lost, as the tool names them otherwise than the builder did.
  assert.ok(xlsxRead.text.includes('| Статья | Сумма | Оплачено |'));
  assert.ok(xlsxRead.text.includes('| Показатель | Значение |'));
  assert.ok(xlsxRead.text.includes('| Аренда | 120000 | TRUE |'));
  assert.ok(xlsxRead.text.includes('=SUM(B2:B3)'));
  assert.ok(xlsxRead.text.includes('## Sheet: Сводка'));

  // 5. Native PPTX generation (true 16:9 screen16x9, bullets, table, speaker notes, dark theme)
  const pptxPath = path.join(tmp, 'pitch.pptx');
  const pptxRes = await Office.writeOffice(pptxPath, {
   title: 'Roast & Co Deck',
   theme: 'dark',
   slides: [
    { title: 'Roast & Co', subtitle: 'Specialty coffee + CRM', notes: 'Welcome everyone!' },
    { title: 'Key Metrics', bullets: ['MRR: $18,400', 'Retention: 94%'], notes: 'Emphasize retention.' },
    { title: 'Pricing', table: { headers: ['Plan', 'Price'], rows: [['Starter', '$29'], ['Pro', '$99']] } },
   ],
  }, { lang: 'en' });

  assert.equal(pptxRes.format, 'pptx');
  assert.equal(pptxRes.slides, 3);
  assert.equal(pptxRes.aspect, '16:9');

  const pptxZip = Office.readZip(fs.readFileSync(pptxPath));
  const presXml = pptxZip.get('ppt/presentation.xml').toString('utf8');
  assert.ok(presXml.includes('cx="12192000" cy="6858000" type="screen16x9"'), 'true 16:9 slide size expected');
  assert.equal(pptxZip.has('docProps/thumbnail.jpeg'), false);

  const pptxRead = await Office.readOffice(pptxPath);
  assert.equal(pptxRead.office, 'pptx');
  assert.equal(pptxRead.slides, 3);
  assert.ok(pptxRead.text.includes('## Slide 1'));
  assert.ok(pptxRead.text.includes('Roast & Co'));
  assert.ok(pptxRead.text.includes('Notes: Welcome everyone!'));
  assert.ok(pptxRead.text.includes('MRR: $18,400'));
  assert.ok(pptxRead.text.includes('| Starter | $29 |'));

  // 6. Error handling on unsupported extension or invalid archive
  const badExt = await Office.writeOffice(path.join(tmp, 'bad.pdf'), {});
  assert.ok(badExt.error);
  const corruptPath = path.join(tmp, 'corrupt.docx');
  fs.writeFileSync(corruptPath, Buffer.from('not a zip file'));
  const badRead = await Office.readOffice(corruptPath);
  assert.ok(badRead.error);

  // 7. ODF (.odt) read support
  const odtPath = path.join(tmp, 'sample.odt');
  const odtBuf = Office.writeZip([
   {
    name: 'content.xml',
    data: '<office:document-content><office:body><office:text><text:h>ODT Heading</text:h><text:p>Hello ODT!</text:p></office:text></office:body></office:document-content>',
   },
  ]);
  fs.writeFileSync(odtPath, odtBuf);
  const odtRead = await Office.readOffice(odtPath);
  assert.equal(odtRead.office, 'odt');
  assert.ok(odtRead.text.includes('ODT Heading'));
  assert.ok(odtRead.text.includes('Hello ODT!'));

  console.log('office.cjs: all 7 test groups passed');
 } finally {
  fs.rmSync(tmp, { recursive: true, force: true });
 }
}

main().catch(err => {
 console.error(err);
 process.exit(1);
});
