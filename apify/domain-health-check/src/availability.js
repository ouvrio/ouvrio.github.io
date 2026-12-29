// Is a domain free, taken, about to expire? Registry data (RDAP) first, DNS as a cross-check and fallback.
import { Resolver } from 'node:dns/promises';
import { parse } from 'tldts';
import { cleanDomain, parseRdap, rdapBase } from './check.js';

export const DEFAULT_TLDS = ['com', 'net', 'org', 'io', 'ai', 'co', 'app', 'dev'];
const MAX = 50_000;

/** Turns domains, links and names x endings into a unique list of registrable domains. */
export function buildList({ domains = [], names = [], tlds = [] }) {
    const out = new Map(); const invalid = [];
    const add = (raw) => {
        const h = cleanDomain(raw); const p = h && parse(h, { allowPrivateDomains: false });
        if (!p?.domain || !p.isIcann) invalid.push(String(raw).slice(0, 300));
        else if (out.size < MAX) out.set(p.domain, { domain: p.domain, name: p.domainWithoutSuffix, tld: p.publicSuffix });
    };
    const ends = [...new Set((tlds.length ? tlds : DEFAULT_TLDS).map((t) => String(t).trim().toLowerCase().replace(/^\.+/, '')).filter(Boolean))];
    const words = [...names];
    for (const raw of domains) {
        const s = String(typeof raw === 'object' ? raw?.url ?? '' : raw ?? '').trim();
        if (!s) continue;
        // A bare word in the domain list is a name to try with every ending.
        if (/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(s)) words.push(s); else add(s);
    }
    for (const w of words) {
        const n = String(w ?? '').trim().toLowerCase().replace(/[\s_.]+/g, '');
        if (n) for (const t of ends) add(`${n}.${t}`);
    }
    return { list: [...out.values()], invalid };
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const slots = new Map();
/** At most 5 requests at a time per registry, so that nobody gets blocked. */
async function polite(host, fn) {
    const s = slots.get(host) ?? { n: 0, wait: [] }; slots.set(host, s);
    if (s.n >= 5) await new Promise((r) => { s.wait.push(r); }); else s.n++;
    try { return await fn(); } finally { const next = s.wait.shift(); if (next) next(); else s.n--; }
}

/** 'registered' | 'free' | 'none' (no public service) | 'failed' */
async function askRegistry(domain) {
    let base;
    try { base = await rdapBase(domain.split('.').at(-1)); } catch { return { state: 'failed' }; }
    if (!base) return { state: 'none' };
    const url = `${base.replace(/\/?$/, '/')}domain/${domain}`;
    return polite(new URL(url).host, async () => {
        for (let i = 0; i < 4; i++) {
            try {
                const r = await fetch(url, { headers: { accept: 'application/rdap+json' }, signal: AbortSignal.timeout(12_000) });
                if (r.ok) return { state: 'registered', data: await r.json() };
                if (r.status === 404) { await r.body?.cancel(); return { state: 'free' }; }
                const pause = Math.min(Number(r.headers.get('retry-after')) || 2 ** i * 1.5, 20);
                await r.body?.cancel();
                if (r.status !== 429 && r.status < 500) return { state: 'failed' };
                await sleep(pause * 1000);
            } catch { await sleep(500 * (i + 1)); }
        }
        return { state: 'failed' };
    });
}

const resolver = new Resolver({ timeout: 4000, tries: 2 });
/** Name servers, 'nxdomain' when DNS says the name does not exist, null when DNS gives no clear answer. */
async function delegation(domain) {
    try { return (await resolver.resolveNs(domain)).sort(); } catch (e) { return e.code === 'ENOTFOUND' ? 'nxdomain' : e.code === 'ENODATA' ? [] : null; }
}

/** One word from two sources. Only the registry can say "available"; DNS alone can only say "likely". */
export function decide(registry, dns) {
    const inDns = Array.isArray(dns);
    if (registry === 'registered') return { status: 'registered', source: 'registry' };
    if (registry === 'free' && dns === 'nxdomain') return { status: 'available', source: 'registry' };
    if (registry === 'free' && dns === null) return { status: 'available', source: 'registry' };
    if (inDns) return { status: 'registered', source: 'dns' };
    if (dns === 'nxdomain') return { status: 'likely_available', source: 'dns' };
    return { status: 'unknown', source: null };
}

export async function checkAvailability(item, { expiringWithinDays = 30 } = {}, now = new Date()) {
    const [reg, dns] = await Promise.all([askRegistry(item.domain), delegation(item.domain)]);
    const { status, source } = decide(reg.state, dns);
    const d = reg.data ? parseRdap(reg.data) : {};
    const days = d.expiresAt ? Math.floor((new Date(d.expiresAt) - now) / 864e5) : null;
    const ns = reg.data?.nameservers?.map((n) => n.ldhName?.toLowerCase()).filter(Boolean).sort();
    return {
        ...item, status, available: status === 'available' ? true : status === 'registered' ? false : null, source,
        registrar: d.registrar ?? null, createdAt: d.createdAt ?? null, expiresAt: d.expiresAt ?? null, daysToExpiry: days,
        expiringSoon: days === null ? null : days <= expiringWithinDays,
        ageYears: d.createdAt ? Math.floor((now - new Date(d.createdAt)) / 31_556_952_000) : null,
        registryStatus: d.statuses ?? [], nameservers: ns?.length ? ns : Array.isArray(dns) ? dns : [], dnssec: d.dnssec ?? null,
        note: status === 'likely_available' ? 'This registry has no public lookup service or did not answer. DNS says the name does not exist. Not charged.' : status === 'unknown' ? 'No clear answer. Not charged.' : null,
        checkedAt: now.toISOString(),
    };
}
