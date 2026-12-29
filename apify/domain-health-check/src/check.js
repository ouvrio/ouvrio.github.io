// All checks use public technical data only. Registrant contacts are never read or returned.
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import tls from 'node:tls';
import { domainToASCII } from 'node:url';

const TIMEOUT = 12_000;
const daysTo = (d, now) => (d ? Math.floor((new Date(d) - now) / 864e5) : null);

export function cleanDomain(s) {
    let h = String(s ?? '').trim().toLowerCase();
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(h)) { try { h = new URL(h).hostname; } catch { return null; } }
    h = domainToASCII(h.replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '').replace(/^www\./, ''));
    if (!h || isIP(h) || h.length > 253 || /\.(local|localhost|internal|lan|home|corp|test|invalid|example|onion|arpa)$/.test(h)) return null;
    return /^([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(h) ? h : null;
}

/** Private and reserved addresses are never contacted. */
export function isPublicIp(ip) {
    if (isIP(ip) === 4) {
        const [a, b, c] = ip.split('.').map(Number);
        return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)));
    }
    return isIP(ip) === 6 && /^[23]/.test(ip) && !/^2001:0?db8:/i.test(ip);
}

const resolver = new Resolver({ timeout: 4000, tries: 2 });
/** [] = no record, null = the lookup itself failed. */
async function q(name, type) {
    try { return await resolver.resolve(name, type); } catch (e) { return ['ENODATA', 'ENOTFOUND'].includes(e.code) ? Object.assign([], { missing: e.code === 'ENOTFOUND' }) : null; }
}

export function parseSpf(txt) {
    if (txt === null) return { status: 'unknown', record: null };
    const all = txt.map((t) => t.join('')).filter((t) => /^v=spf1(\s|$)/i.test(t));
    if (!all.length) return { status: 'missing', record: null };
    if (all.length > 1) return { status: 'invalid', record: all.join(' || ') };
    const m = /(?:^|\s)([-~?+]?)all(?:\s|$)/i.exec(all[0]);
    const status = m ? { '-': 'strict', '~': 'softfail', '?': 'neutral', '+': 'open', '': 'open' }[m[1]] : /redirect=/i.test(all[0]) ? 'redirect' : 'neutral';
    return { status, record: all[0] };
}
export function parseDmarc(txt) {
    if (txt === null) return { policy: 'unknown', record: null };
    const all = txt.map((t) => t.join('')).filter((t) => /^v=DMARC1\s*(;|$)/i.test(t));
    if (!all.length) return { policy: 'missing', record: null };
    if (all.length > 1) return { policy: 'invalid', record: all.join(' || ') };
    const p = /;\s*p\s*=\s*(none|quarantine|reject)/i.exec(all[0]);
    return { policy: p ? p[1].toLowerCase() : 'invalid', record: all[0] };
}

export function parseRdap(j) {
    const ev = (a) => j.events?.find((e) => e.eventAction === a)?.eventDate ?? null;
    const reg = j.entities?.find((e) => e.roles?.includes('registrar'));
    return {
        registrar: reg?.vcardArray?.[1]?.find((v) => v[0] === 'fn')?.[3] || null,
        createdAt: ev('registration'), expiresAt: ev('expiration'), updatedAt: ev('last changed'),
        statuses: j.status ?? [],
        dnssec: j.secureDNS?.delegationSigned ?? null,
    };
}

let bootstrap;
// Official registry services that work but are missing from the IANA list.
const EXTRA = {
    ...Object.fromEntries(['io', 'ai', 'sh', 'ac', 'me'].map((t) => [t, 'https://rdap.identitydigital.services/rdap/'])),
    de: 'https://rdap.denic.de/', ch: 'https://rdap.nic.ch/', li: 'https://rdap.nic.li/', us: 'https://rdap.nic.us/', co: 'https://rdap.nic.co/',
};
export async function rdapBase(tld) {
    bootstrap ??= fetch('https://data.iana.org/rdap/dns.json', { signal: AbortSignal.timeout(TIMEOUT) })
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((j) => new Map(j.services.flatMap(([tlds, urls]) => tlds.map((t) => [t, urls.find((u) => u.startsWith('https')) ?? urls[0]]))))
        .catch((e) => { bootstrap = undefined; throw e; });
    return (await bootstrap).get(tld) ?? EXTRA[tld];
}
async function registration(domain) {
    const labels = domain.split('.');
    let base;
    try { base = await rdapBase(labels.at(-1)); } catch { return { source: 'unavailable' }; }
    if (!base) return { source: 'not-published' };
    // Subdomains: walk up until the registry knows the name.
    for (let i = 0; i <= labels.length - 2; i++) {
        const name = labels.slice(i).join('.');
        try {
            const r = await fetch(`${base.replace(/\/?$/, '/')}domain/${name}`, { headers: { accept: 'application/rdap+json' }, signal: AbortSignal.timeout(TIMEOUT) });
            if (r.ok) return { source: 'rdap', registeredDomain: name, ...parseRdap(await r.json()) };
            if (r.status !== 404 && r.status !== 400) return { source: 'unavailable' };
        } catch { return { source: 'unavailable' }; }
    }
    return { source: 'not-found' };
}

async function certificate(host, ip) {
    const first = await readCertificate(host, ip);
    // Some old servers drop a TLS 1.3 hello instead of negotiating: try again with TLS 1.2.
    return first.problem === 'ECONNRESET' ? readCertificate(host, ip, { maxVersion: 'TLSv1.2' }) : first;
}
function readCertificate(host, ip, options = {}) {
    return new Promise((resolve) => {
        const s = tls.connect({ host: ip, port: 443, servername: host, rejectUnauthorized: false, timeout: TIMEOUT, ...options }, () => {
            const c = s.getPeerCertificate();
            const out = c?.valid_to ? {
                valid: s.authorized, problem: s.authorized ? null : String(s.authorizationError?.code ?? s.authorizationError),
                issuer: c.issuer?.O ?? c.issuer?.CN ?? null, validFrom: new Date(c.valid_from).toISOString(), validTo: new Date(c.valid_to).toISOString(),
                protocol: s.getProtocol(), names: (c.subjectaltname ?? '').split(', ').map((x) => x.replace(/^DNS:/, '')).filter(Boolean).slice(0, 50),
            } : { valid: false, problem: 'NO_CERTIFICATE' };
            s.destroy(); resolve(out);
        });
        const fail = (code) => { s.destroy(); resolve({ valid: false, problem: code }); };
        s.on('timeout', () => fail('TIMEOUT')); s.on('error', (e) => fail(e.code ?? e.message));
    });
}

async function hostIsPublic(host) {
    if (isIP(host.replace(/^\[|\]$/g, ''))) return false;
    const ips = [...((await q(host, 'A')) ?? []), ...((await q(host, 'AAAA')) ?? [])];
    return ips.length > 0 && ips.every(isPublicIp);
}
async function website(start) {
    const chain = []; let url = start;
    try {
        for (let i = 0; i < 8; i++) {
            const u = new URL(url);
            if (!/^https?:$/.test(u.protocol) || !(await hostIsPublic(u.hostname))) return { ok: false, chain, problem: 'BLOCKED_ADDRESS' };
            const t = performance.now();
            const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'Mozilla/5.0 (compatible; DomainHealthCheck/1.0)' } });
            await r.body?.cancel();
            chain.push({ url, status: r.status });
            const next = r.headers.get('location');
            if (r.status >= 300 && r.status < 400 && next) { url = new URL(next, url).href; continue; }
            const h = (n) => r.headers.get(n);
            return {
                ok: r.status < 400, finalUrl: url, status: r.status, responseMs: Math.round(performance.now() - t), chain, server: h('server'),
                securityHeaders: { hsts: !!h('strict-transport-security'), csp: !!h('content-security-policy'), xFrameOptions: !!h('x-frame-options'), xContentTypeOptions: !!h('x-content-type-options'), referrerPolicy: !!h('referrer-policy') },
            };
        }
        return { ok: false, chain, problem: 'TOO_MANY_REDIRECTS' };
    } catch (e) { return { ok: false, chain, problem: e.name === 'TimeoutError' ? 'TIMEOUT' : e.cause?.code ?? e.message }; }
}

/** Plain-language findings, most serious first. */
export function findIssues(r, now = new Date()) {
    const out = []; const add = (severity, code, message) => out.push({ severity, code, message });
    if (r.dns.exists === false) { add('critical', 'dns-missing', 'The domain does not exist in DNS.'); return out; }
    const d = daysTo(r.registration.expiresAt, now);
    if (d !== null) {
        if (d < 0) add('critical', 'domain-expired', `Registration expired ${-d} days ago.`);
        else if (d <= 30) add('critical', 'domain-expiring', `Registration expires in ${d} days.`);
        else if (d <= 60) add('warning', 'domain-expiring', `Registration expires in ${d} days.`);
    }
    if (r.ssl) {
        const c = daysTo(r.ssl.validTo, now);
        if (c !== null && c < 0) add('critical', 'ssl-expired', `The SSL certificate expired ${-c} days ago.`);
        else if (c === null) add('critical', 'https-failed', `No HTTPS connection (${r.ssl.problem}).`);
        else if (!r.ssl.valid) add('critical', 'ssl-invalid', `HTTPS certificate problem: ${r.ssl.problem}.`);
        else if (c <= 14) add('warning', 'ssl-expiring', `The SSL certificate expires in ${c} days.`);
    }
    if (r.website && !r.website.ok) {
        const { status, problem } = r.website;
        // Firewalls often answer these codes to robots while visitors see the site.
        if ([401, 403, 429, 451].includes(status)) add('info', 'website-protected', `The website refuses automated checks (HTTP ${status}).`);
        else if (status) add('critical', 'website-down', `The website answers HTTP ${status}.`);
        else if (!r.ssl || r.ssl.valid) add('critical', 'website-down', `The website does not answer (${problem}).`);
    }
    if (r.httpToHttps === false) add('warning', 'no-https-redirect', 'http:// does not redirect to https://.');
    const mail = r.dns.mx?.length > 0;
    if (r.email.spf.status === 'missing') add(mail ? 'warning' : 'info', 'spf-missing', 'No SPF record: other servers can more easily send mail as this domain.');
    if (r.email.spf.status === 'invalid') add('warning', 'spf-invalid', 'Several SPF records: receivers ignore them all.');
    if (r.email.spf.status === 'open') add('critical', 'spf-open', 'SPF ends with "+all": any server is allowed to send mail as this domain.');
    if (r.email.dmarc.policy === 'missing') add(mail ? 'warning' : 'info', 'dmarc-missing', 'No DMARC record.');
    if (r.email.dmarc.policy === 'invalid') add('warning', 'dmarc-invalid', 'The DMARC record is not valid.');
    if (r.email.dmarc.policy === 'none') add('info', 'dmarc-not-enforced', 'DMARC only monitors (p=none): fake mail is not blocked.');
    if (r.website?.ok && !r.website.securityHeaders.hsts) add('info', 'hsts-missing', 'No HSTS header.');
    if (r.website?.chain?.length > 3) add('info', 'long-redirects', `${r.website.chain.length - 1} redirects before the page.`);
    const rank = { critical: 0, warning: 1, info: 2 };
    return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export async function checkDomain(domain, { website: web = true, registration: reg = true } = {}, now = new Date(), known = null) {
    const [a, aaaa, mx, ns, txt, dmarcTxt, caa, regInfo] = await Promise.all([
        q(domain, 'A'), q(domain, 'AAAA'), q(domain, 'MX'), q(domain, 'NS'), q(domain, 'TXT'), q(`_dmarc.${domain}`, 'TXT'), q(domain, 'CAA'),
        reg ? registration(domain) : known ? { source: known.source, expiresAt: known.expiresAt } : { source: 'skipped' },
    ]);
    if (a === null && ns === null && mx === null) throw new Error('DNS servers did not answer');
    const registeredDomain = regInfo.registeredDomain ?? domain;
    // DMARC falls back to the registered domain for subdomains.
    const dm = dmarcTxt?.length === 0 && registeredDomain !== domain ? await q(`_dmarc.${registeredDomain}`, 'TXT') : dmarcTxt;
    const ips = [...(a ?? []), ...(aaaa ?? [])];
    const target = ips.length && ips.every(isPublicIp) ? ips[0] : null;
    let ssl = null; let site = null; let httpToHttps = null;
    if (web && target) {
        const [c, s, plain] = await Promise.all([certificate(domain, target), website(`https://${domain}/`), website(`http://${domain}/`)]);
        ssl = c; site = s.ok || s.status ? s : plain.ok ? plain : s;
        httpToHttps = plain.finalUrl ? plain.finalUrl.startsWith('https:') : null;
    }
    const r = {
        domain,
        checkedAt: now.toISOString(),
        registration: { ...regInfo, daysToExpiry: daysTo(regInfo.expiresAt, now) },
        dns: {
            exists: a?.missing && ns?.missing ? false : true,
            a, aaaa, ns: ns?.sort() ?? null, caa: caa?.map((c) => Object.entries(c).filter(([k]) => k !== 'critical').map(([k, v]) => `${k} ${v}`).join(' ')) ?? null,
            mx: mx?.sort((x, y) => x.priority - y.priority).map((m) => `${m.priority} ${m.exchange}`) ?? null,
        },
        email: { spf: parseSpf(txt), dmarc: parseDmarc(dm) },
        ssl: ssl && { ...ssl, daysToExpiry: daysTo(ssl.validTo, now) },
        website: site,
        httpToHttps,
    };
    const issues = findIssues(r, now);
    const count = (s) => issues.filter((i) => i.severity === s).length;
    return { ...r, health: count('critical') ? 'critical' : count('warning') ? 'warning' : 'good', criticalCount: count('critical'), warningCount: count('warning'), issues };
}
