import { Actor, log } from 'apify';
import { buildList, checkAvailability } from './availability.js';
import { checkDomain } from './check.js';

const EVENT = 'domain-checked';
await Actor.init();
const input = (await Actor.getInput()) ?? {};
let { list, invalid } = buildList(input);
// An empty form shows what the result looks like, free of charge.
const demo = !list.length && !invalid.length;
if (demo) { log.info('No domain given: free demo with 3 domains.'); ({ list } = buildList({ domains: ['wikipedia.org', 'apify.com', 'this-name-is-probably-free-7391.com'] })); }
for (const d of invalid) await Actor.pushData({ domain: d, status: 'invalid', note: 'Not a valid domain name. Not charged.' });

const queue = [...list]; const total = queue.length;
let done = 0; let stopped = false; const tally = {};
let reserved = demo ? Infinity : Actor.getChargingManager().calculateMaxEventChargeCountWithinLimit(EVENT);
const ts = Date.now();
async function worker() {
    while (queue.length) {
        // Reserve the charge before working, so parallel workers never exceed the user's budget.
        if (reserved < 1) { stopped = true; return; }
        reserved--;
        const item = queue.shift(); let row;
        try {
            row = await checkAvailability(item, { expiringWithinDays: input.expiringWithinDays ?? 30 });
            if (input.checkHealth && row.status === 'registered') {
                const { domain, checkedAt, registration, ...health } = await checkDomain(item.domain, { registration: false }, new Date(), row);
                Object.assign(row, health);
            }
        } catch (e) { log.warning(`${item.domain}: ${e.message}`); row = { ...item, status: 'unknown', available: null, note: `${e.message}. Not charged.` }; }
        const paid = !demo && ['available', 'registered'].includes(row.status);
        tally[row.status] = (tally[row.status] ?? 0) + 1; done++;
        if (!(input.onlyAvailable && row.status === 'registered')) await Actor.pushData(row);
        if (paid) await Actor.charge({ eventName: EVENT }); else reserved++;
        if (done % 25 === 0) await Actor.setStatusMessage(`${done} of ${total} domains checked`);
    }
}
await Promise.all(Array.from({ length: Math.min(input.maxConcurrency || 20, total) }, worker));
const summary = Object.entries(tally).map(([k, v]) => `${v} ${k.replace('_', ' ')}`).join(', ');
log.info(`${summary}. Done in ${Math.round((Date.now() - ts) / 1000)} s`);
await Actor.exit(stopped ? `Stopped at your spending limit: ${done} of ${total} domains (${summary})` : `Finished: ${summary || 'nothing to check'}`);
