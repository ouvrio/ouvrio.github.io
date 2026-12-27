import { Actor, log } from 'apify';
import { checkDomain, cleanDomain } from './check.js';

const EVENT = 'domain-checked';
await Actor.init();
const input = (await Actor.getInput()) ?? {};
const raw = (input.domains ?? []).map((d) => (typeof d === 'string' ? d : d?.url)).filter(Boolean);
if (!raw.length) await Actor.fail('Add at least one domain, for example example.com.');
const domains = new Set();
for (const r of raw) { const d = cleanDomain(r); if (d) domains.add(d); else await Actor.pushData({ domain: String(r).slice(0, 300), health: 'error', error: 'Not a valid public domain name. Not charged.' }); }

const queue = [...domains]; const total = queue.length;
let done = 0; let stopped = false;
let reserved = Actor.getChargingManager().calculateMaxEventChargeCountWithinLimit(EVENT);
const ts = Date.now();
async function worker() {
    while (queue.length) {
        // Reserve the charge before working, so parallel workers never exceed the user's budget.
        if (reserved < 1) { stopped = true; return; }
        reserved--;
        const domain = queue.shift();
        try {
            const r = await checkDomain(domain, { website: input.checkWebsite !== false, registration: input.checkRegistration !== false });
            await Actor.pushData(r);
            await Actor.charge({ eventName: EVENT });
            done++;
        } catch (e) {
            reserved++;
            log.warning(`${domain}: ${e.message}`);
            await Actor.pushData({ domain, health: 'error', error: `${e.message}. Not charged.` });
        }
        if (done % 10 === 0) await Actor.setStatusMessage(`${done} of ${total} domains checked`);
    }
}
await Promise.all(Array.from({ length: Math.min(input.maxConcurrency || 10, total) }, worker));
log.info(`Done in ${Math.round((Date.now() - ts) / 1000)} s`);
await Actor.exit(stopped ? `Stopped at your spending limit: ${done} of ${total} domains` : `Finished: ${done} of ${total} domains checked`);
