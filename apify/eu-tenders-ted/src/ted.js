// Query building and flattening for the official TED Search API (api.ted.europa.eu/v3).
export const FIELDS = ['publication-number', 'notice-title', 'title-proc', 'description-proc', 'buyer-name', 'buyer-country', 'buyer-city', 'notice-type', 'form-type', 'procedure-type', 'contract-nature', 'publication-date', 'deadline-receipt-tender-date-lot', 'deadline-receipt-tender-time-lot', 'deadline-receipt-request-date-lot', 'classification-cpv', 'main-classification-proc', 'place-of-performance-country-lot', 'place-of-performance-subdiv-lot', 'estimated-value-proc', 'estimated-value-cur-proc', 'estimated-value-lot', 'estimated-value-cur-lot', 'total-value', 'total-value-cur', 'winner-name', 'winner-country', 'submission-url-lot', 'document-url-lot', 'official-language', 'procedure-identifier'];

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const date = (s, name) => { const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s); if (!m) throw new Error(`${name} must look like 2027-01-31`); return m.slice(1).join(''); };
const list = (a, re, name) => (a ?? []).map((x) => String(x).trim()).filter(Boolean).map((x) => { if (!re.test(x)) throw new Error(`"${x}" is not a valid ${name}`); return x; });
const anyOf = (parts) => (parts.length > 1 ? `(${parts.join(' OR ')})` : parts[0]);

const ISO3 = Object.fromEntries('AT AUT BE BEL BG BGR HR HRV CY CYP CZ CZE DK DNK EE EST FI FIN FR FRA DE DEU GR GRC EL GRC HU HUN IE IRL IT ITA LV LVA LT LTU LU LUX MT MLT NL NLD PL POL PT PRT RO ROU SK SVK SI SVN ES ESP SE SWE NO NOR IS ISL LI LIE CH CHE'.match(/\S+ \S+/g).map((x) => x.split(' ')));

export function buildQuery(i, now = new Date()) {
    const q = [];
    if (i.publishedFrom) q.push(`publication-date>=${date(i.publishedFrom, 'publishedFrom')}`);
    else q.push(`publication-date>=${ymd(new Date(now.getTime() - (i.publishedWithinDays ?? 7) * 864e5))}`);
    if (i.publishedTo) q.push(`publication-date<=${date(i.publishedTo, 'publishedTo')}`);
    const words = (i.keywords ?? []).map((k) => String(k).replace(/["\\\s]+/g, ' ').trim()).filter(Boolean);
    if (words.length) q.push(anyOf(words.map((k) => `FT~"${k}"`)));
    const cpv = list(i.cpvCodes, /^\d{2,8}(-\d)?$/, 'CPV code').map((c) => c.replace(/-\d$/, ''));
    if (cpv.length) q.push(anyOf(cpv.map((c) => { const t = c.length === 8 ? c.replace(/0+$/, '').padEnd(2, '0') : c; return t.length === 8 ? `classification-cpv=${t}` : `classification-cpv=${t}*`; })));
    const buyers = list((i.buyerCountries ?? []).map((c) => { const u = String(c).trim().toUpperCase(); return ISO3[u] ?? u; }), /^[A-Z]{3}$/, 'country code (use FRA, DEU, ESP...)');
    if (buyers.length) q.push(`buyer-country IN (${buyers.join(' ')})`);
    const types = list(i.noticeTypes?.length ? i.noticeTypes : ['competition'], /^(planning|competition|result)$/, 'notice type');
    q.push(`form-type IN (${types.join(' ')})`);
    if (i.deadlineAfter) q.push(`deadline-receipt-tender-date-lot>=${date(i.deadlineAfter, 'deadlineAfter')}`);
    return `${q.join(' AND ')} SORT BY publication-date DESC`;
}

const uniq = (a) => [...new Set((Array.isArray(a) ? a : a == null ? [] : [a]).filter((x) => x != null && x !== ''))];
/** Multilingual value -> one string (or list) in the wanted language, else the notice language, else the first one. */
function pick(v, langs) {
    if (v == null || typeof v !== 'object' || Array.isArray(v)) return v ?? null;
    for (const l of langs) if (v[l]) return v[l];
    return Object.values(v)[0] ?? null;
}
const text = (v, langs) => { const x = pick(v, langs); return Array.isArray(x) ? uniq(x).join(' ; ') || null : x; };
const day = (s) => (s ? String(s).slice(0, 10) : null);
// Buyers often publish 0, 0.01 or 1 when they do not want to disclose the amount.
const money = (v) => { const n = Number(Array.isArray(v) ? v[0] : v); return Number.isFinite(n) && n > 1 ? n : null; };
const cur = (v) => uniq(v)[0] ?? null;

export function flatten(n, language = 'eng') {
    const own = uniq(n['official-language']).map((l) => l.toLowerCase());
    const langs = [language, 'mul', ...own, 'eng'];
    const deadlines = uniq(n['deadline-receipt-tender-date-lot']).map((d, k) => ({ d: day(d), k })).sort((a, b) => a.d.localeCompare(b.d));
    const times = Array.isArray(n['deadline-receipt-tender-time-lot']) ? n['deadline-receipt-tender-time-lot'] : [];
    const raw = Array.isArray(n['deadline-receipt-tender-date-lot']) ? n['deadline-receipt-tender-date-lot'] : [];
    const firstIdx = deadlines.length ? raw.findIndex((d) => day(d) === deadlines[0].d) : -1;
    // Restricted procedures first ask for a request to participate, with its own deadline.
    const requests = uniq(n['deadline-receipt-request-date-lot']).map(day).sort();
    const lots = (Array.isArray(n['estimated-value-lot']) ? n['estimated-value-lot'] : []).map(Number).filter((x) => x > 1);
    const lotCur = uniq(n['estimated-value-cur-lot']);
    let estimatedValue = money(n['estimated-value-proc']); let estimatedCurrency = estimatedValue ? cur(n['estimated-value-cur-proc']) : null;
    if (!estimatedValue && lots.length && lotCur.length === 1) { estimatedValue = Math.round(lots.reduce((a, b) => a + b, 0) * 100) / 100; [estimatedCurrency] = lotCur; }
    // "total-value" is the award on a result notice, but only the planned total on the other ones.
    const total = money(n['total-value']);
    const awardedValue = n['form-type'] === 'result' ? total : null;
    if (!estimatedValue && !awardedValue && total) { estimatedValue = total; estimatedCurrency = cur(n['total-value-cur']); }
    const id = n['publication-number'];
    return {
        noticeId: id,
        title: text(n['title-proc'], langs) ?? text(n['notice-title'], langs),
        noticeTitle: text(n['notice-title'], langs),
        description: text(n['description-proc'], langs),
        buyerName: text(n['buyer-name'], langs),
        buyerCity: text(n['buyer-city'], langs),
        buyerCountry: uniq(n['buyer-country'])[0] ?? null,
        stage: n['form-type'] ?? null,
        noticeType: n['notice-type'] ?? null,
        procedureType: n['procedure-type'] ?? null,
        contractNature: uniq(n['contract-nature']),
        publicationDate: day(n['publication-date']),
        deadlineDate: deadlines[0]?.d ?? requests[0] ?? null,
        deadlineFor: deadlines.length ? 'tender' : requests.length ? 'request-to-participate' : null,
        deadlineTime: firstIdx >= 0 && times[firstIdx] ? String(times[firstIdx]) : null,
        mainCpv: uniq(n['main-classification-proc'])[0] ?? uniq(n['classification-cpv'])[0] ?? null,
        cpvCodes: uniq(n['classification-cpv']),
        performanceCountries: uniq(n['place-of-performance-country-lot']),
        performanceRegions: uniq(n['place-of-performance-subdiv-lot']),
        estimatedValue, estimatedCurrency,
        awardedValue, awardedCurrency: awardedValue ? cur(n['total-value-cur']) : null,
        winnerNames: uniq([pick(n['winner-name'], langs)].flat()),
        winnerCountries: uniq(n['winner-country']),
        submissionUrl: uniq(n['submission-url-lot'])[0] ?? null,
        documentsUrl: uniq(n['document-url-lot'])[0] ?? null,
        languages: own,
        procedureId: n['procedure-identifier'] ?? null,
        noticeUrl: `https://ted.europa.eu/en/notice/-/detail/${id}`,
        pdfUrl: `https://ted.europa.eu/en/notice/${id}/pdf`,
    };
}
