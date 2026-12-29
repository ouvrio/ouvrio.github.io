import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { COMPANIES } from './companies.js';
import { makeFilter, readBoard, resolve } from './boards.js';

const EVENT = 'job';
await Actor.init();
const input = (await Actor.getInput()) ?? {};
const asked = (input.companies ?? []).filter((c) => (typeof c === 'object' ? c?.url : String(c ?? '').trim()));
const targets = asked.length ? asked.map((c) => ({ label: typeof c === 'object' ? c.url : c, tries: resolve(c) })) : COMPANIES.map((c) => ({ label: `${c.ats}:${c.id}`, tries: [c] }));
const keep = makeFilter(input);
const max = input.maxResults || 100;

// "Only new" remembers the jobs already delivered for this exact search.
let store; let key; let seen = new Set();
if (input.onlyNew) {
    const { maxResults, onlyNew, postedWithinDays, includeDescription, ...search } = input;
    key = `seen-${createHash('sha256').update(JSON.stringify(Object.entries(search).sort())).digest('hex').slice(0, 24)}`;
    store = await Actor.openKeyValueStore('company-jobs-seen');
    seen = new Set((await store.getValue(key)) ?? []);
    log.info(`${seen.size} jobs already delivered for this search will be skipped`);
}

let found = []; const missing = []; const failed = []; const hits = []; let boards = 0; let read = 0; let next = 0;
async function worker() {
    while (next < targets.length) {
        const t = targets[next++]; let hit = false; let error;
        const open = (await Promise.all(t.tries.map((b) => readBoard(b).then((jobs) => ({ b, jobs }), (e) => { error = e.message; })))).filter((x) => x?.jobs?.length);
        // A bare name can exist on two systems (an old, almost empty board and the real one): keep the fuller one.
        const best = open.sort((x, y) => y.jobs.length - x.jobs.length)[0];
        if (best) {
            hit = true; boards++; read += best.jobs.length; hits.push(`${best.b.ats}:${best.b.id} (${best.jobs.length})`);
            for (const j of best.jobs) if (keep(j) && !seen.has(j.jobId)) { if (!input.includeDescription) delete j.description; found.push(j); }
        }
        if (!hit) (error ? failed : missing).push(error ? `${t.label} (${error})` : t.label);
        if (boards % 25 === 0) await Actor.setStatusMessage(`${boards} career pages read, ${found.length} matching jobs`);
    }
}
await Promise.all(Array.from({ length: Math.min(24, targets.length) }, worker));
// Long lists are cut into short log lines. Misses of the built-in list do not matter to the user.
const lines = (title, a) => { for (let i = 0; i < a.length; i += 12) log.info(`${title}: ${a.slice(i, i + 12).join(', ')}`); };
if (asked.length) { lines('Read', hits); lines('No open job or no public board', missing); }
lines('Did not answer', failed);
if (!boards) await Actor.fail('No public job board found. Paste the link of the career page, for example https://boards.greenhouse.io/company or https://jobs.lever.co/company.');

const ids = new Set();
found = found.filter((j) => !ids.has(j.jobId) && ids.add(j.jobId)).sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
log.info(`${boards} career pages, ${read} open jobs, ${found.length} match`);
const scrapedAt = new Date().toISOString();
let count = 0; let stopped = false;
try {
    for (let i = 0; i < found.length && count < max && !stopped; i++) {
        const r = await Actor.pushData({ ...found[i], scrapedAt }, EVENT);
        // When the budget is spent, chargedCount is 0 and the row was not saved.
        if (r.chargedCount > 0 || !Actor.getChargingManager().getPricingInfo().isPayPerEvent) { seen.add(found[i].jobId); count++; }
        stopped = r.eventChargeLimitReached;
    }
} finally { if (store) await store.setValue(key, [...seen].slice(-50_000)); }
await Actor.exit(stopped ? `Stopped at your spending limit: ${count} jobs` : `Finished: ${count} jobs saved, ${found.length} match, ${boards} career pages read`);
