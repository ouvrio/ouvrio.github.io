import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { FIELDS, buildQuery, flatten } from './ted.js';

const API = 'https://api.ted.europa.eu/v3/notices/search';
const EVENT = 'tender';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function search(body) {
    for (let attempt = 1; ; attempt++) {
        let res; let why;
        try {
            res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
            if (res.ok) return await res.json();
            why = `HTTP ${res.status}`;
        } catch (e) { why = e.message; }
        // 429 and 5xx pass with a pause; another 4xx means the query itself is refused.
        if (res && res.status < 500 && res.status !== 429) throw new Error(`TED refused the search (${why}): ${(await res.text()).slice(0, 300)}`);
        if (attempt === 6) throw new Error(`TED did not answer after 6 tries (${why})`);
        log.info(`TED is busy (${why}), new try in ${2 ** attempt} s`);
        await sleep(2 ** attempt * 1000);
    }
}

await Actor.init();
const input = (await Actor.getInput()) ?? {};
let query;
try { query = buildQuery(input); } catch (e) { await Actor.fail(`Check the input: ${e.message}`); }
log.info(`TED query: ${query}`);

// "Only new" keeps the notice numbers already delivered for this exact search.
let store; let seen = new Set(); let key;
if (input.onlyNew) {
    const { maxResults, publishedWithinDays, onlyNew, ...search_ } = input;
    key = `seen-${createHash('sha256').update(JSON.stringify(Object.entries(search_).sort())).digest('hex').slice(0, 24)}`;
    store = await Actor.openKeyValueStore('eu-tenders-seen');
    seen = new Set((await store.getValue(key)) ?? []);
    log.info(`${seen.size} notices already delivered for this search will be skipped`);
}

const max = input.maxResults || 100;
let count = 0; let token; let stopped = false; let total = null;
try {
    while (count < max && !stopped) {
        const page = await search({ query, fields: FIELDS, limit: Math.min(250, input.onlyNew ? 250 : max - count), paginationMode: 'ITERATION', scope: 'ALL', ...(token ? { iterationNextToken: token } : {}) });
        if (total === null) { total = page.totalNoticeCount ?? 0; log.info(`${total} notices match`); }
        for (const n of page.notices ?? []) {
            const row = flatten(n, input.language || 'eng');
            if (seen.has(row.noticeId)) continue;
            const r = await Actor.pushData(row, EVENT);
            // When the budget is spent, chargedCount is 0 and the row was not saved.
            if (r.chargedCount > 0 || !Actor.getChargingManager().getPricingInfo().isPayPerEvent) { seen.add(row.noticeId); count++; }
            if (r.eventChargeLimitReached) { stopped = true; break; }
            if (count >= max) break;
        }
        await Actor.setStatusMessage(`${count} notices saved out of ${total} matches`);
        token = page.iterationNextToken;
        if (!token || !page.notices?.length) break;
    }
} finally {
    if (store) await store.setValue(key, [...seen].slice(-50_000));
}
await Actor.exit(stopped ? `Stopped at your spending limit: ${count} notices` : `Finished: ${count} notices saved, ${total} match the search`);
