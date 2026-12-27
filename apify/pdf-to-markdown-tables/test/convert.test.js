import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { convertPdf, toLines } from '../src/convert.js';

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
