// Reads the public job feeds that hiring systems publish for their customers' career pages.
const UA = 'CompanyJobsApi/1.0 (+https://apify.com/clean_data_tools)';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** JSON, or null when the board does not exist. */
export async function getJson(url) {
    for (let i = 0; ; i++) {
        let why;
        try {
            const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(45_000) });
            if (r.ok) return await r.json();
            await r.body?.cancel();
            if ([400, 401, 403, 404, 410, 422].includes(r.status)) return null;
            why = `HTTP ${r.status}`;
        } catch (e) { why = e.name === 'TimeoutError' ? 'timeout' : e.cause?.code ?? e.message; if (['ENOTFOUND', 'ERR_TLS_CERT_ALTNAME_INVALID'].includes(why)) return null; }
        if (i === 3) throw new Error(why);
        await sleep(1000 * 2 ** i);
    }
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', euro: '€', pound: '£' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, c) => { if (c[0] !== '#') return NAMED[c.toLowerCase()] ?? m; const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
export function toText(html) {
    if (!html) return null;
    let s = /&lt;\/?[a-z]/i.test(html) && !/<\/[a-z]/i.test(html) ? decode(html) : html;
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<li[^>]*>/gi, '\n- ').replace(/<br\s*\/?>|<\/(p|div|h[1-6]|ul|ol|tr)>/gi, '\n').replace(/<[^>]+>/g, '');
    return decode(s).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}

const CUR = { $: 'USD', '€': 'EUR', '£': 'GBP', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'US$': 'USD' };
/** Yearly or hourly range written in the text, for boards that do not give it as data. */
export function salaryFromText(text) {
    if (!text) return null;
    const re = /(US\$|CA\$|C\$|A\$|[$€£])\s?(\d{1,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d{1,2})?\s?k?|\d{2}\.\d{2})(?:\s?[A-Z]{3})?\s*(?:-|–|—|to|and)+\s*(?:US\$|CA\$|C\$|A\$|[$€£])?\s?(\d{1,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d{1,2})?\s?k?|\d{2}\.\d{2})(?:\s?(USD|CAD|AUD|EUR|GBP|SGD))?/gi;
    for (const m of text.matchAll(re)) {
        const num = (s) => { const k = /k$/i.test(s); const v = /^\d{1,3}([,.]\d{3})+$/.test(s) ? Number(s.replace(/[,.]/g, '')) : parseFloat(s); return k ? v * 1000 : v; };
        let [min, max] = [num(m[2].trim()), num(m[3].trim())];
        if (max >= 1000 && min < 1000 && /k$/i.test(m[3].trim())) min *= 1000;
        const interval = min >= 15_000 ? 'year' : max <= 300 && /hour|\/\s?hr/i.test(text.slice(Math.max(0, m.index - 80), m.index + m[0].length + 40)) ? 'hour' : null;
        if (interval && max >= min && max < min * 5 && max < 2_000_000) return { min, max, currency: m[4]?.toUpperCase() ?? CUR[m[1].toUpperCase()], interval };
    }
    return null;
}

const day = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(+t) ? t.toISOString() : null; };
const uniq = (a) => [...new Set(a.filter(Boolean).map((x) => String(x).trim()).filter(Boolean))];
const remoteWord = (...s) => /\bremote\b|télétravail|\bwork from home\b/i.test(s.join(' '));
const row = (o) => ({ title: null, company: null, department: null, locations: [], country: null, remote: false, workplaceType: null, employmentType: null, salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null, postedAt: null, updatedAt: null, url: null, applyUrl: null, description: null, ...o });
const pay = (s) => (s ? { salaryMin: s.min ?? null, salaryMax: s.max ?? null, salaryCurrency: s.currency ?? null, salaryInterval: s.interval ?? null } : {});
const interval = (s) => /year|annual/i.test(s ?? '') ? 'year' : /hour/i.test(s ?? '') ? 'hour' : /month/i.test(s ?? '') ? 'month' : /week/i.test(s ?? '') ? 'week' : /day/i.test(s ?? '') ? 'day' : null;
const EXACT = { influxdata: 'InfluxData', servicetitan: 'ServiceTitan', n8n: 'n8n', openai: 'OpenAI', elevenlabs: 'ElevenLabs', posthog: 'PostHog', langchain: 'LangChain', llamaindex: 'LlamaIndex', deepl: 'DeepL', uipath: 'UiPath', dnb: 'Dun & Bradstreet', jumpcloud: 'JumpCloud', blablacar: 'BlaBlaCar', matchgroup: 'Match Group', shieldai: 'Shield AI', workos: 'WorkOS', octoenergy: 'Octopus Energy', sonarsource: 'Sonar' };
const nice = (id) => EXACT[id.toLowerCase()] ?? decodeURIComponent(id).replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());

export const parse = {
    greenhouse: (j, id) => (j.jobs ?? []).map((x) => {
        const description = toText(x.content); const loc = x.location?.name;
        return row({ jobId: `greenhouse:${x.id}`, title: x.title?.trim(), company: x.company_name ?? nice(id), department: x.departments?.[0]?.name ?? null, locations: uniq((loc ?? '').split(/;|\|/)), remote: remoteWord(loc), postedAt: day(x.first_published), updatedAt: day(x.updated_at), url: x.absolute_url, applyUrl: x.absolute_url, description, ...pay(salaryFromText(description)) });
    }),
    lever: (j, id) => (Array.isArray(j) ? j : []).map((x) => {
        const description = [x.descriptionPlain, ...(x.lists ?? []).map((l) => `${l.text}\n${toText(l.content) ?? ''}`), x.additionalPlain].filter(Boolean).join('\n\n').trim() || null; const c = x.categories ?? {};
        const s = x.salaryRange ? { ...x.salaryRange, interval: interval(x.salaryRange.interval) } : salaryFromText(description);
        return row({ jobId: `lever:${x.id}`, title: x.text?.trim(), company: nice(id), department: c.department ?? c.team ?? null, locations: uniq(c.allLocations ?? [c.location]), country: x.country ?? null, remote: x.workplaceType === 'remote' || remoteWord(c.location), workplaceType: ['remote', 'hybrid', 'onsite', 'on-site'].includes(x.workplaceType) ? x.workplaceType.replace('-', '') : null, employmentType: c.commitment ?? null, postedAt: day(x.createdAt), url: x.hostedUrl, applyUrl: x.applyUrl, description, ...pay(s) });
    }),
    ashby: (j, id) => (j.jobs ?? []).filter((x) => x.isListed !== false).map((x) => {
        const c = x.compensation?.summaryComponents?.find((y) => /salary/i.test(y.compensationType) && y.minValue);
        const description = x.descriptionPlain ?? toText(x.descriptionHtml);
        return row({ jobId: `ashby:${x.id}`, title: x.title?.trim(), company: nice(id), department: x.department ?? x.team ?? null, locations: uniq([x.location, ...(x.secondaryLocations ?? []).map((l) => l.location)]), country: x.address?.postalAddress?.addressCountry ?? null, remote: x.workplaceType ? x.workplaceType === 'Remote' : x.isRemote === true || remoteWord(x.location), workplaceType: x.workplaceType?.toLowerCase() ?? null, employmentType: x.employmentType?.replace(/([a-z])([A-Z])/g, '$1 $2') ?? null, postedAt: day(x.publishedAt), url: x.jobUrl, applyUrl: x.applyUrl, description, ...pay(c ? { min: c.minValue, max: c.maxValue, currency: c.currencyCode, interval: interval(c.interval) } : salaryFromText(description)) });
    }),
    smartrecruiters: (j, id) => (j.content ?? []).map((x) => {
        const l = x.location ?? {};
        return row({ jobId: `smartrecruiters:${x.id}`, title: x.name?.trim(), company: x.company?.name ?? nice(id), department: x.department?.label ?? x.function?.label ?? null, locations: uniq([l.fullLocation ?? [l.city, l.region, l.country?.toUpperCase()].filter(Boolean).join(', ')]), country: l.country?.toUpperCase() ?? null, remote: l.remote === true, workplaceType: l.remote ? 'remote' : l.hybrid ? 'hybrid' : null, employmentType: x.typeOfEmployment?.label ?? null, postedAt: day(x.releasedDate), url: `https://jobs.smartrecruiters.com/${id}/${x.id}`, applyUrl: `https://jobs.smartrecruiters.com/${id}/${x.id}` });
    }),
    recruitee: (j, id) => (j.offers ?? []).map((x) => {
        const description = toText([x.description, x.requirements].filter(Boolean).join('\n')); const s = x.salary?.min ? { min: Number(x.salary.min), max: Number(x.salary.max) || null, currency: x.salary.currency, interval: interval(x.salary.period) } : salaryFromText(description);
        return row({ jobId: `recruitee:${x.id}`, title: x.title?.trim(), company: x.company_name ?? nice(id), department: x.department ?? null, locations: uniq([x.location ?? [x.city, x.country].filter(Boolean).join(', ')]), country: x.country_code ?? null, remote: x.remote === true, workplaceType: x.remote ? 'remote' : x.hybrid ? 'hybrid' : x.on_site ? 'onsite' : null, employmentType: x.employment_type_code?.replace(/_/g, ' ') ?? null, postedAt: day(String(x.published_at ?? x.created_at ?? '').replace(' UTC', 'Z').replace(' ', 'T')), url: x.careers_url, applyUrl: x.careers_apply_url, description, ...pay(s) });
    }),
};
const e = encodeURIComponent;
async function load(ats, id) {
    if (ats === 'greenhouse') return getJson(`https://boards-api.greenhouse.io/v1/boards/${e(id)}/jobs?content=true`);
    if (ats === 'lever') return (await getJson(`https://api.lever.co/v0/postings/${e(id)}?mode=json`)) ?? getJson(`https://api.eu.lever.co/v0/postings/${e(id)}?mode=json`);
    if (ats === 'ashby') return getJson(`https://api.ashbyhq.com/posting-api/job-board/${e(id)}?includeCompensation=true`);
    if (ats === 'recruitee') return getJson(`https://${id}.recruitee.com/api/offers/`);
    const out = { content: [] };
    for (let offset = 0; offset < 5000; offset += 100) {
        const p = await getJson(`https://api.smartrecruiters.com/v1/companies/${e(id)}/postings?limit=100&offset=${offset}`);
        if (!p) return offset ? out : null;
        out.content.push(...(p.content ?? []));
        if (!p.content?.length || out.content.length >= p.totalFound) break;
    }
    return out.content.length ? out : null;
}
/** Jobs of one board, null when it does not exist. */
export async function readBoard({ ats, id }) {
    const j = await load(ats, id);
    return j && parse[ats](j, id).map((r) => ({ ...r, location: r.locations.join(' | ') || null, source: ats }));
}
export const ALL = Object.keys(parse);

/** A link to a career page or a bare name: which boards to try. */
export function resolve(raw) {
    const s = String(typeof raw === 'object' ? raw?.url ?? '' : raw ?? '').trim();
    if (!s) return [];
    if (/^https?:\/\//i.test(s) || /^[\w.-]+\.(io|co|com)\/\S/i.test(s)) {
        let u; try { u = new URL(/^https?:/i.test(s) ? s : `https://${s}`); } catch { return []; }
        const h = u.hostname.toLowerCase(); const p = u.pathname.split('/').filter(Boolean);
        const id = (ats, v) => (v ? [{ ats, id: decodeURIComponent(v) }] : []);
        if (h.endsWith('greenhouse.io')) return id('greenhouse', u.searchParams.get('for') ?? (p[0] === 'v1' ? p[2] : p[0]));
        if (h.endsWith('lever.co')) return id('lever', p[0] === 'v0' ? p[2] : p[0]);
        if (h.endsWith('ashbyhq.com')) return id('ashby', p[0] === 'posting-api' ? p[2] : p[0]);
        if (h.endsWith('smartrecruiters.com')) return id('smartrecruiters', p[0] === 'v1' ? p[2] : p[0]);
        if (h.endsWith('.recruitee.com')) return id('recruitee', h.split('.')[0]);
        // Another site: the company name is usually the board name.
        const w = h.replace(/^(www|careers|jobs|join)\./, '').split('.')[0];
        return ALL.map((ats) => ({ ats, id: w }));
    }
    const m = /^(greenhouse|lever|ashby|smartrecruiters|recruitee):(\S+)$/i.exec(s);
    if (m) return [{ ats: m[1].toLowerCase(), id: m[2] }];
    const w = s.replace(/\.(com|io|ai|co|fr|de)$/i, '').replace(/[^\p{L}\p{N}.-]+/gu, '');
    return w ? ALL.map((ats) => ({ ats, id: ats === 'smartrecruiters' ? w : w.toLowerCase() })) : [];
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Words match from their start: "engineer" finds "Engineering", "intern" does not find "internal"... unless written so. */
const has = (text, word) => new RegExp(`(^|[^\\p{L}\\p{N}])${fold(word).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es|ing)?(?![\\p{L}\\p{N}])`, 'u').test(text);
export function makeFilter(i, now = Date.now()) {
    const list = (a) => (a ?? []).map((x) => String(x).trim()).filter(Boolean);
    const kw = list(i.keywords); const no = list(i.excludeKeywords); const loc = list(i.locations).map(fold);
    const since = i.postedWithinDays ? now - i.postedWithinDays * 864e5 : null;
    return (r) => {
        const title = fold(r.title);
        if (kw.length && !kw.some((k) => has(i.searchDescription ? `${title}\n${fold(r.description)}` : title, k))) return false;
        if (no.some((k) => has(title, k))) return false;
        if (i.remoteOnly && !r.remote) return false;
        if (loc.length) { const l = fold([...r.locations, r.country].join(' | ')); if (!loc.some((x) => (x.length <= 3 ? has(l, x) : l.includes(x)))) return false; }
        if (i.withSalaryOnly && !r.salaryMin) return false;
        return !since || (r.postedAt && +new Date(r.postedAt) >= since);
    };
}
