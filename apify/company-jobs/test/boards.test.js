import assert from 'node:assert/strict';
import test from 'node:test';
import { makeFilter, parse, resolve, salaryFromText, toText } from '../src/boards.js';

test('career page links and names', () => {
    const r = (s) => resolve(s).map((x) => `${x.ats}:${x.id}`);
    assert.deepEqual(['https://boards.greenhouse.io/stripe/jobs/1', 'https://job-boards.eu.greenhouse.io/acme', 'https://boards.greenhouse.io/embed/job_board?for=acme', 'https://jobs.lever.co/spotify', 'https://jobs.ashbyhq.com/Acme%20Inc', 'https://careers.smartrecruiters.com/BoschGroup', 'https://acme.recruitee.com/o/x', 'lever:foo'].flatMap(r), ['greenhouse:stripe', 'greenhouse:acme', 'greenhouse:acme', 'lever:spotify', 'ashby:Acme Inc', 'smartrecruiters:BoschGroup', 'recruitee:acme', 'lever:foo']);
    assert.equal(r('Stripe').length, 5); assert.equal(r('https://www.stripe.com/jobs')[0], 'greenhouse:stripe'); assert.deepEqual(r(' '), []);
});
test('salary written in the text', () => {
    const s = (t) => { const x = salaryFromText(t); return x && [x.min, x.max, x.currency, x.interval].join(' '); };
    assert.equal(s('The range is $142,000 - $213,000 USD per year'), '142000 213000 USD year');
    assert.equal(s('Pay: $120k–$150k'), '120000 150000 USD year');
    assert.equal(s('£45,000 to £60,000'), '45000 60000 GBP year');
    assert.equal(s('C$100,000—C$130,000 CAD'), '100000 130000 CAD year');
    assert.equal(s('$22.50 - $30.00 per hour'), '22.5 30 USD hour');
    for (const no of ['We raised $40 - $50 million', 'from $5 to $10', 'no salary', '$1,000 - $2,000 stipend']) assert.equal(s(no), null, no);
});
test('escaped Greenhouse HTML becomes plain text', () => {
    assert.equal(toText('&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;/ul&gt;'), 'Hello & welcome\n\n- One');
});
test('each feed gives the same columns', () => {
    const rows = [
        ...parse.greenhouse({ jobs: [{ id: 1, title: 'Data Engineer ', location: { name: 'Remote - US' }, first_published: '2026-12-20T10:00:00-05:00', absolute_url: 'u', content: '', departments: [{ name: 'Data' }], company_name: 'Acme' }] }, 'acme'),
        ...parse.lever([{ id: 'a', text: 'Dev', createdAt: 1766000000000, categories: { location: 'Paris', commitment: 'Full-time' }, country: 'FR', workplaceType: 'hybrid', salaryRange: { min: 1, max: 2, currency: 'EUR', interval: 'per-year-salary' } }], 'my-co'),
        ...parse.ashby({ jobs: [{ id: 'b', title: 'PM', isRemote: true, employmentType: 'FullTime', compensation: { summaryComponents: [{ compensationType: 'Salary', interval: '1 YEAR', currencyCode: 'USD', minValue: 10, maxValue: 20 }] } }] }, 'x'),
        ...parse.smartrecruiters({ content: [{ id: '9', name: 'Ops', location: { city: 'Berlin', country: 'de' }, creator: { name: 'Jane Recruiter' } }] }, 'Bosch'),
        ...parse.recruitee({ offers: [{ id: 3, title: 'CM', published_at: '2026-12-01 09:00:00 UTC', city: 'Lille', country: 'France' }] }, 'z'),
    ];
    const cols = Object.keys(rows[0]).sort().join();
    for (const r of rows) assert.equal(Object.keys(r).sort().join(), cols);
    assert.ok(rows[0].remote && rows[2].remote && !rows[1].remote);
    assert.equal(rows[1].company, 'My Co'); assert.equal(rows[1].salaryInterval, 'year'); assert.equal(rows[2].employmentType, 'Full Time'); assert.equal(rows[2].salaryMax, 20);
    assert.equal(rows[4].postedAt, '2026-12-01T09:00:00.000Z');
    assert.ok(!JSON.stringify(rows).includes('Jane'));
});
test('an Ashby hybrid job is not remote', () => {
    const r = parse.ashby({ jobs: [{ id: 1, isRemote: true, workplaceType: 'Hybrid' }, { id: 2, workplaceType: 'Remote' }] }, 'x');
    assert.deepEqual(r.map((x) => x.remote), [false, true]);
});
test('filters', () => {
    const r = (title, o = {}) => ({ title, locations: ['Paris, France'], country: 'FR', remote: false, postedAt: '2026-12-28T00:00:00Z', ...o });
    const f = (i, x) => makeFilter(i, Date.parse('2026-12-29T00:00:00Z'))(x);
    assert.ok(f({ keywords: ['engineer'] }, r('Software Engineers'))); assert.ok(!f({ keywords: ['intern'] }, r('Internal Auditor'))); assert.ok(f({ keywords: ['c++'] }, r('C++ Developer')));
    assert.ok(!f({ excludeKeywords: ['senior'] }, r('Senior Dev'))); assert.ok(f({ locations: ['france'] }, r('x'))); assert.ok(!f({ locations: ['us'] }, r('x', { locations: ['Austin'], country: null })));
    assert.ok(f({ postedWithinDays: 2 }, r('x'))); assert.ok(!f({ postedWithinDays: 2 }, r('x', { postedAt: null })));
});
