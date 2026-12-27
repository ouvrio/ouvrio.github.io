import { Actor, log } from 'apify';
import { convertPdf } from './convert.js';

const EVENT = 'pdf-converted';
const PAGES_PER_EVENT = 50; // one charge covers up to 50 pages
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ITEM = 8 * 1024 * 1024; // the dataset refuses items over 9 MB

async function download(url) {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60_000), headers: { accept: 'application/pdf,*/*' } });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('File is larger than 50 MB');
    const parts = []; let size = 0;
    for await (const chunk of res.body) { size += chunk.length; if (size > MAX_BYTES) throw new Error('File is larger than 50 MB'); parts.push(chunk); }
    const data = new Uint8Array(Buffer.concat(parts));
    if (!Buffer.from(data.subarray(0, 1024)).includes('%PDF-')) throw new Error('This link does not return a PDF file');
    return data;
}

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const urls = [...new Set((input.pdfUrls ?? []).map((u) => (typeof u === 'string' ? u : u?.url)).filter(Boolean).map((u) => u.trim()))];
if (!urls.length) await Actor.fail('Add at least one PDF link in "PDF links".');

const charging = Actor.getChargingManager();
let done = 0; let pagesTotal = 0; let stopped = false;
for (const url of urls) {
    const budget = charging.calculateMaxEventChargeCountWithinLimit(EVENT);
    if (budget < 1) { stopped = true; break; }
    const base = { url, fileName: decodeURIComponent(URL.canParse(url) ? new URL(url).pathname.split('/').pop() : '').slice(0, 200) || null };
    let item; let billable = 0;
    try {
        const r = await convertPdf(await download(url), {
            maxPages: Math.min(input.maxPagesPerPdf || 500, budget * PAGES_PER_EVENT),
            password: input.password || undefined,
            removeHeadersFooters: input.removeHeadersFooters !== false,
        });
        const scannedPages = r.pages.filter((p) => p.scanned).map((p) => p.page);
        billable = r.pages.length - scannedPages.length;
        item = {
            ...base,
            status: billable ? 'ok' : 'needs-ocr',
            pageCount: r.pageCount,
            pagesConverted: billable,
            scannedPages,
            title: r.title, author: r.author,
            markdown: r.pages.map((p) => p.markdown).filter(Boolean).join('\n\n'),
            tables: input.extractTables === false ? undefined : r.tables,
            pages: input.splitByPage ? r.pages.map(({ page, markdown }) => ({ page, markdown })) : undefined,
            error: billable ? null : 'No text layer: these pages are images and need OCR. Not charged.',
        };
        if (Buffer.byteLength(JSON.stringify(item)) > MAX_ITEM) {
            const key = `pdf-${done + 1}`;
            await Actor.setValue(key, item);
            item = { ...base, status: 'ok', pageCount: r.pageCount, pagesConverted: billable, scannedPages, title: r.title, author: r.author, markdown: null, storedInKey: key, error: null };
        }
    } catch (e) {
        const reason = e.name === 'PasswordException' ? 'The PDF is protected: give the right password.' : e.name === 'TimeoutError' ? 'Download timed out after 60 seconds' : e.message;
        item = { ...base, status: 'error', error: reason };
        log.warning(`${url}: ${reason}`);
    }
    await Actor.pushData(item);
    if (billable) { await Actor.charge({ eventName: EVENT, count: Math.ceil(billable / PAGES_PER_EVENT) }); done++; pagesTotal += billable; }
    await Actor.setStatusMessage(`${done} of ${urls.length} PDFs converted, ${pagesTotal} pages`);
}
await Actor.exit(stopped ? `Stopped at your spending limit: ${done} PDFs, ${pagesTotal} pages` : `Finished: ${done} of ${urls.length} PDFs, ${pagesTotal} pages`);
