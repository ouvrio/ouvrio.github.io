// Turns a PDF (Uint8Array) into Markdown, page by page, and extracts tables as rows.
// Works on the text layer only: scanned pages are reported, not guessed.
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

const BULLET = /^([•◦▪●■\u2023\u2043\u2013\u2014-]|[\ue000-\uf8ff\p{Cc}])\s*(?=\S)/u;

/** pdf.js text items -> positioned words. Rotated text is ignored. */
function toWords(items) {
    const words = items
        .filter((i) => i.str && i.str.trim() && Math.abs(i.transform[1]) < 0.01 * Math.abs(i.transform[0] || 1))
        .map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 10, f: i.fontName }));
    // Superscripts and subscripts join the baseline of the word they touch.
    for (const w of words) {
        const host = words.find((o) => o.h > w.h * 1.2 && Math.abs(o.y - w.y) < o.h * 0.65 && (Math.abs(o.x + o.w - w.x) < o.h * 0.4 || Math.abs(w.x + w.w - o.x) < o.h * 0.4));
        if (host) w.base = host.y;
    }
    for (const w of words) if (w.base !== undefined) w.y = w.base;
    return words.sort((a, b) => b.y - a.y || a.x - b.x);
}

function toRows(words) {
    const rows = [];
    for (const w of words) {
        const row = rows.findLast((r) => Math.abs(r.y - w.y) < Math.min(r.h, w.h) * 0.45);
        if (row) { row.words.push(w); row.h = Math.max(row.h, w.h); } else rows.push({ y: w.y, h: w.h, words: [w] });
    }
    for (const r of rows) r.words.sort((a, b) => a.x - b.x);
    return rows;
}

// In financial tables the currency sign sits far left of its amount, and ")" or "%" may sit apart on the right.
const CURRENCY = /^\s*(US|C|A|HK)?[$€£¥₹]\s*$/;
const TAIL = /^\s*(\)|%|\)\s*%)\s*$/;
const NUMERIC = /^[$€£¥₹(+\u2212-]*\s*\(?\d[\d.,\s]*\)?\s*%?\)?$/;

/** Rows -> lines, each split into cells at wide horizontal gaps. */
function rowsToLines(rows) {
    return rows.map((r) => {
        const cells = [];
        for (const w of r.words) {
            const c = cells.at(-1);
            const gap = c ? w.x - c.x2 : 0;
            const amount = c && CURRENCY.test(c.s) && /^\s*[\d(\u2212\u2014-]/.test(w.s) && gap < r.h * 9;
            const tail = c && TAIL.test(w.s) && /\d\)?\s*$/.test(c.s) && gap < r.h * 1.5;
            const sign = c && CURRENCY.test(w.s) && !/^[\s\p{Sc}(]*$/u.test(c.s) && gap > r.h * 0.4;
            if (amount || tail || (c && gap < r.h * 0.95 && !sign)) {
                c.s += (!(tail && (w.s.includes(')') || gap >= r.h * 0.95)) && gap > r.h * 0.12 && !/\s$/.test(c.s) && !/^\s/.test(w.s) ? ' ' : '') + w.s;
                c.x2 = Math.max(c.x2, w.x + w.w);
            } else cells.push({ s: w.s, x: w.x, x2: w.x + w.w });
        }
        for (const c of cells) c.s = c.s.replace(/(\s?\.){5,}/g, ' ').replace(/\s+/g, ' ').trim();
        return { y: r.y, h: r.h, font: r.words.every((w) => w.f === r.words[0].f) ? r.words[0].f : null, cells, s: cells.map((c) => c.s).join(' ') };
    });
}

/** Free space of a row around x: null when text runs across it. */
function split(row, x) {
    const left = row.words.filter((w) => w.x + w.w / 2 < x); const right = row.words.filter((w) => w.x + w.w / 2 >= x);
    const l2 = Math.max(...left.map((w) => w.x + w.w)); const r1 = Math.min(...right.map((w) => w.x));
    if (l2 > x + 1 || r1 < x - 1 || r1 - l2 < row.h * 0.8) return null;
    return { left, right };
}
const filled = (words) => words.reduce((a, w) => a + w.w, 0);

/** Finds the gutter of a page set in two columns of running text (never a table: its cells do not fill their width). */
function findGutter(rows) {
    const x1 = Math.min(...rows.map((r) => r.words[0].x)); const x2 = Math.max(...rows.flatMap((r) => r.words.map((w) => w.x + w.w)));
    let best = null;
    for (let x = x1 + (x2 - x1) * 0.3; x <= x1 + (x2 - x1) * 0.7; x += 3) {
        let l = 0; let r = 0;
        for (const row of rows) {
            const s = split(row, x);
            if (s && filled(s.left) > (x - x1) * 0.7) l++;
            if (s && filled(s.right) > (x2 - x) * 0.7) r++;
        }
        const n = Math.min(l, r);
        if (n >= 8 && n > (best?.n ?? 0)) best = { x, n };
    }
    return best?.x ?? null;
}

/** Text items -> lines in reading order. */
export function toLines(items) {
    const rows = toRows(toWords(items));
    if (!rows.length) return [];
    const x = findGutter(rows);
    if (x === null) return rowsToLines(rows);
    // Rows of a full-width table are kept whole even if a gap falls on the gutter.
    const start = Math.min(...rows.map((r) => r.words[0].x));
    const tabular = rows.map((r) => rowsToLines([r])[0].cells.length >= 5 && filled(r.words.filter((w) => w.x < x)) < (x - start) * 0.7);
    const whole = rows.map((_, i) => tabular[i] && [-2, -1, 0].some((d) => tabular[i + d] && tabular[i + d + 1] && tabular[i + d + 2]));
    const out = [];
    for (let i = 0; i < rows.length;) {
        const s = whole[i] ? null : split(rows[i], x);
        if (!s) { out.push(...rowsToLines([rows[i]])); i++; continue; }
        const left = []; const right = [];
        for (let k; i < rows.length && !whole[i] && (k = split(rows[i], x)); i++) { left.push(...k.left); right.push(...k.right); }
        const order = (a, b) => b.y - a.y || a.x - b.x;
        for (const side of [left, right]) {
            const lines = rowsToLines(toRows(side.sort(order)));
            if (lines.length) { lines[0].newColumn = true; out.push(...lines); }
        }
    }
    return out;
}

/** Column intervals shared by a run of lines. */
function columnsOf(run) {
    // A header set across several columns must not glue them together.
    const across = (c, line) => run.some((l) => l.cells.length > line.cells.length && l.cells.filter((o) => o.x2 > c.x + 1 && o.x < c.x2 - 1).length > 1);
    const all = run.flatMap((l) => l.cells);
    const own = run.flatMap((l) => l.cells.filter((c) => !across(c, l)));
    const spans = (own.length ? own : all).map((c) => [c.x, c.x2]).sort((a, b) => a[0] - b[0]);
    const cols = [];
    for (const [a, b] of spans) {
        const last = cols.at(-1);
        if (last && a < last[1] - 1) last[1] = Math.max(last[1], b); else cols.push([a, b]);
    }
    return cols;
}

/** A lone cell just under a table row, inside one of its columns, is the end of a wrapped cell. */
function isWrappedCell(lines, start, j) {
    const l = lines[j];
    if (l.cells.length !== 1 || lines[j - 1].y - l.y > l.h * 1.45) return false;
    const [c] = l.cells;
    const row = lines.slice(start, j).findLast((r) => r.cells.length > 1).cells;
    const k = row.findIndex((r) => Math.abs(r.x - c.x) < 3);
    return k >= 0 && (k === row.length - 1 ? c.x2 <= row[k].x2 + l.h * 3 : c.x2 < row[k + 1].x);
}

/** "1." or "[1]" followed by text is a numbered list, not a table. */
const isList = (run) => run.every((l) => l.cells.length !== 2 || /^(\[?\d{1,3}[\].)]+|[^\p{L}\p{N}])$/u.test(l.cells[0].s)) && run.some((l) => l.cells.length === 2) && run.every((l) => l.cells.length <= 2);

/** Tightly spaced lines that fill their column are running text placed side by side. */
function hasProse(run, cols) {
    return [0, 1].some((k) => {
        const width = cols[k][1] - cols[k][0];
        const own = run.flatMap((l, n) => l.cells.filter((c) => (c.x < cols[1][0] - 1 ? 0 : 1) === k).map((c) => ({ ...c, tight: n === 0 || run[n - 1].y - l.y < l.h * 1.45 })));
        return own.length >= 3 && own.filter((c) => c.tight && c.s.length > 45 && c.x2 - c.x > width * 0.8).length > own.length * 0.6;
    });
}

/** Merges wrapped lines into the row above, only when real rows are clearly further apart. */
function joinWrapped(rows, run) {
    const gaps = run.slice(1).map((l, k) => run[k].y - l.y);
    const rowGap = Math.max(...gaps);
    const out = [rows[0]];
    for (let k = 1; k < rows.length; k++) {
        const wrapped = gaps[k - 1] < rowGap * 0.8 && gaps[k - 1] < run[k].h * 1.45 && rows[k].filter(Boolean).length < rows[k].length
            && !rows[k].some((c, n) => NUMERIC.test(c) && /\d\s*[)%]*$/.test(out.at(-1)[n]));
        if (wrapped) rows[k].forEach((c, n) => { if (c) out.at(-1)[n] += (out.at(-1)[n] ? ' ' : '') + c; });
        else out.push(rows[k]);
    }
    return out;
}

/** Splits lines into blocks: {type:'text', lines} | {type:'table', rows} */
export function toBlocks(lines) {
    const blocks = [];
    const text = (l) => { const b = blocks.at(-1); if (b?.type === 'text') b.lines.push(l); else blocks.push({ type: 'text', lines: [l] }); };
    for (let i = 0; i < lines.length;) {
        let j = i;
        while (j < lines.length && !(j > i && lines[j].newColumn) && (j === i ? lines[j].cells.length > 1 : (lines[j].cells.length > 1 && lines[j - 1].y - lines[j].y < lines[j].h * 4) || isWrappedCell(lines, i, j))) j++;
        const run = lines.slice(i, j);
        if (run.length < 2) { text(lines[i]); i++; continue; }
        const cols = columnsOf(run);
        const cells = run.flatMap((l) => l.cells);
        const full = run.filter((l) => l.cells.length > 1);
        const fill = full.reduce((a, l) => a + l.cells.length, 0) / (full.length * cols.length);
        if (cols.length >= 2 && fill >= (run.length < 4 ? 0.6 : 0.45) && (run.length >= 3 || cols.length >= 3) && !isList(run)) {
            if (cols.length === 2 && hasProse(run, cols)) {
                for (const k of [0, 1]) {
                    const side = run.map((l) => l.cells.filter((c) => (c.x < cols[1][0] - 1 ? 0 : 1) === k)).map((c, n) => ({ ...run[n], cells: c, s: c.map((d) => d.s).join(' '), newColumn: false })).filter((l) => l.cells.length);
                    if (side.length) { side[0].newColumn = true; side.forEach(text); }
                }
                i = j; continue;
            }
            const rows = run.map((l) => {
                const row = cols.map(() => '');
                for (const c of l.cells) {
                    let k = cols.findIndex(([a, b]) => c.x2 >= a - 1 && c.x <= b + 1);
                if (k < 0) k = cols.reduce((m, [a], n) => (Math.abs(a - c.x) < Math.abs(cols[m][0] - c.x) ? n : m), 0);
                    row[k] += (row[k] ? ' ' : '') + c.s;
                }
                return row;
            });
            blocks.push({ type: 'table', rows: joinWrapped(rows, run) });
        } else run.forEach(text);
        i = j;
    }
    return blocks;
}

export const tableToMarkdown = (rows) => {
    const line = (r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
    return [line(rows[0]), `|${' --- |'.repeat(rows[0].length)}`, ...rows.slice(1).map(line)].join('\n');
};

function textToMarkdown(lines, body, headings) {
    const out = [];
    let para = null;
    const flush = () => { if (para) out.push(para.s); para = null; };
    for (const l of lines) {
        const level = headings.indexOf(Math.round(l.h * 2) / 2);
        if (level >= 0 && l.s.length < 160) {
            const prev = out.at(-1);
            if (!para && prev?.startsWith(`${'#'.repeat(level + 1)} `) && l.prevHeadingY - l.y > 0 && l.prevHeadingY - l.y < l.h * 1.7) out[out.length - 1] += ` ${l.s}`;
            else { flush(); out.push(`${'#'.repeat(level + 1)} ${l.s}`); }
            const next = lines[lines.indexOf(l) + 1]; if (next) next.prevHeadingY = l.y;
            continue;
        }
        if (BULLET.test(l.s)) { flush(); para = { s: `- ${l.s.replace(BULLET, '')}`, y: l.y }; continue; }
        const sameFont = !para?.font || !l.font || para.font === l.font;
        const near = para && sameFont && !l.newColumn && para.y - l.y > 0 && para.y - l.y < Math.max(l.h, body) * 1.75;
        const numbered = /^\d{1,3}[.)]\s/.test(l.s);
        if (near && !numbered) {
            para.s = /[a-zà-ÿ]-$/.test(para.s) && /^[a-zà-ÿ]/.test(l.s) ? para.s.slice(0, -1) + l.s : `${para.s} ${l.s}`;
            para.y = l.y; para.font = l.font;
        } else { flush(); para = { s: l.s, y: l.y, font: l.font }; }
    }
    flush();
    return out.join('\n\n').replace(/^(- .*)\n\n(?=- )/gm, '$1\n');
}

/** Drops running headers, footers and page numbers that repeat across pages. */
function dropRepeated(pages) {
    if (pages.length < 3) return;
    const key = (l) => l.s.replace(/\d+/g, '#').toLowerCase();
    const count = new Map();
    for (const p of pages) for (const k of new Set([...p.lines.slice(0, 2), ...p.lines.slice(-2)].map(key))) count.set(k, (count.get(k) || 0) + 1);
    const min = Math.max(3, pages.length * 0.5);
    for (const p of pages) p.lines = p.lines.filter((l, i, a) => !((i < 2 || i >= a.length - 2) && count.get(key(l)) >= min));
}

const known = (v) => (v && !/^\(?(anonymous|untitled|unspecified)\)?$/i.test(v.trim()) ? v.trim() : null);

export async function convertPdf(data, { maxPages = Infinity, password, removeHeadersFooters = true } = {}) {
    const doc = await getDocument({ data, password, isEvalSupported: false, useSystemFonts: true, disableFontFace: true, verbosity: VerbosityLevel.ERRORS }).promise;
    try {
        const meta = await doc.getMetadata().catch(() => ({ info: {} }));
        const n = Math.min(doc.numPages, maxPages);
        const pages = [];
        for (let i = 1; i <= n; i++) {
            const page = await doc.getPage(i);
            const { items } = await page.getTextContent();
            const lines = toLines(items);
            let scanned = false;
            if (lines.reduce((a, l) => a + l.s.length, 0) < 20) {
                const { fnArray } = await page.getOperatorList();
                scanned = fnArray.some((f) => f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject || f === OPS.paintImageMaskXObject);
            }
            pages.push({ page: i, lines, scanned });
            page.cleanup();
        }
        if (removeHeadersFooters) dropRepeated(pages);
        const weight = new Map();
        for (const p of pages) for (const l of p.lines) { const h = Math.round(l.h * 2) / 2; weight.set(h, (weight.get(h) || 0) + l.s.length); }
        const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
        const headings = [...weight.keys()].filter((h) => h >= body * 1.15).sort((a, b) => b - a).slice(0, 4);
        const tables = [];
        const out = pages.map((p) => ({
            page: p.page,
            scanned: p.scanned,
            markdown: toBlocks(p.lines).map((b) => {
                if (b.type === 'text') return textToMarkdown(b.lines, body, headings);
                tables.push({ page: p.page, rows: b.rows });
                return tableToMarkdown(b.rows);
            }).join('\n\n'),
        }));
        return { pageCount: doc.numPages, title: known(meta.info?.Title), author: known(meta.info?.Author), pages: out, tables };
    } finally { await doc.destroy(); }
}
