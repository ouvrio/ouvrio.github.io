import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { convertPdf, toBlocks, toLines } from '../src/convert.js';

const load = (f) => new Uint8Array(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
test('table with wrapped cells', async () => {
    const r = await convertPdf(load('invoice.pdf'));
    assert.equal(r.tables.length, 1);
    assert.deepEqual(r.tables[0].rows[1], ['A-1', 'Heat pump installation with a full hydraulic kit and commissioning on site', '1', '4,200.00', '4,200.00']);
    assert.match(r.pages[0].markdown, /^# Invoice 2026-114/);
    assert.match(r.pages[0].markdown, /- First point\n- Second point/);
});
test('scanned page is reported', async () => {
    const r = await convertPdf(load('scan.pdf'));
    assert.deepEqual(r.pages.map((p) => p.scanned), [true]);
});
test('two columns are read one after the other', () => {
    const items = [];
    for (let i = 0; i < 12; i++) for (const [x, c] of [[50, 'L'], [320, 'R']]) items.push({ str: `${c}${i} ${'word '.repeat(8)}`, transform: [10, 0, 0, 10, x, 700 - i * 12], width: 240 });
    assert.deepEqual(toLines(items).map((l) => l.s.split(' ')[0]), ['L', 'R'].flatMap((c) => Array.from({ length: 12 }, (_, i) => c + i)));
});
// Text at given x positions, right-aligned amounts like an annual report.
const at = (y, ...c) => c.map(([str, x]) => ({ str, transform: [9, 0, 0, 9, x, y], width: str.length * 4.5, height: 9, fontName: 'f' }));
const table = (items) => toBlocks(toLines(items)).filter((b) => b.type === 'table').map((b) => b.rows);
test('financial table: currency signs, brackets and spanning header', () => {
    const [rows] = table([
        ...at(700, ['Amount in millions', 215], ['Percentage change', 385]),
        ...at(688, ['2023', 220], ['2022', 300], ['2023 vs 2022', 370], ['2022 vs 2021', 450]),
        ...at(676, ['Industrial products', 50], ['$', 200], ['5,686', 220], ['$', 280], ['4,862', 300], ['16.9', 385], ['%', 412], ['8.8', 470], ['%', 492]),
        ...at(664, ['Building products', 50], ['4,187', 220], ['4,789', 300], ['(12.6', 385], [')', 412], ['41.3', 470]),
        ...at(652, ['Consumer products', 50], ['1,572', 220], ['1,526', 300], ['3.0', 385], ['(23.0', 470], [')', 495]),
    ]);
    assert.deepEqual(rows.slice(-3), [
        ['Industrial products', '$ 5,686', '$ 4,862', '16.9 %', '8.8 %'],
        ['Building products', '4,187', '4,789', '(12.6)', '41.3'],
        ['Consumer products', '1,572', '1,526', '3.0', '(23.0)'],
    ]);
});
test('rows of numbers are never merged as wrapped text', () => {
    const [rows] = table([
        ...at(700, ['Year', 50], ['Float (in millions)', 200]),
        ...at(676, ['1970', 50], ['$', 190], ['39', 250]), ...at(665, ['1980', 50], ['237', 250]), ...at(654, ['1990', 50], ['1,632', 250]),
    ]);
    assert.deepEqual(rows, [['Year', 'Float (in millions)'], ['1970', '$ 39'], ['1980', '237'], ['1990', '1,632']]);
});
test('dot leaders are removed', () => {
    const [rows] = table([...at(700, [`Letter${' .'.repeat(20)}`, 50], ['3', 400]), ...at(688, [`Report${' .'.repeat(20)}`, 50], ['17', 400]), ...at(676, [`Exhibits${' .'.repeat(20)}`, 50], ['19', 400])]);
    assert.deepEqual(rows, [['Letter', '3'], ['Report', '17'], ['Exhibits', '19']]);
});
