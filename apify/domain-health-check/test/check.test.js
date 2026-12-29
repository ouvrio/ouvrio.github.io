import assert from 'node:assert/strict';
import test from 'node:test';
import { buildList, decide } from '../src/availability.js';
import { cleanDomain, findIssues, isPublicIp, parseDmarc, parseRdap, parseSpf } from '../src/check.js';

test('domain names', () => {
    assert.deepEqual(['https://www.Example.org/x?a', 'münchen.de', 'a.co.uk:8080'].map(cleanDomain), ['example.org', 'xn--mnchen-3ya.de', 'a.co.uk']);
    for (const bad of ['10.0.0.1', 'localhost', 'foo', 'printer.local', '-bad.com', '']) assert.equal(cleanDomain(bad), null, bad);
});
test('private addresses are never contacted', () => {
    for (const ip of ['10.1.1.1', '172.20.0.1', '169.254.169.254', '127.0.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1']) assert.equal(isPublicIp(ip), false, ip);
    for (const ip of ['8.8.8.8', '2606:4700::1']) assert.equal(isPublicIp(ip), true, ip);
});
test('SPF and DMARC', () => {
    const spf = (s) => parseSpf([[s]]).status;
    assert.deepEqual([spf('v=spf1 -all'), spf('v=spf1 ~all'), spf('v=spf1 +all'), spf('v=spf1 redirect=x.org'), spf('other')], ['strict', 'softfail', 'open', 'redirect', 'missing']);
    assert.equal(parseDmarc([['v=DMARC1; sp=none; p=reject']]).policy, 'reject');
    assert.equal(parseDmarc(null).policy, 'unknown');
});
test('RDAP keeps the registrar and dates, never the owner', () => {
    const r = parseRdap({ events: [{ eventAction: 'expiration', eventDate: '2027-01-10T00:00:00Z' }], entities: [{ roles: ['registrant'], vcardArray: ['vcard', [['fn', {}, 'text', 'Jane Owner']]] }, { roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Reg Inc']]] }] });
    assert.equal(r.registrar, 'Reg Inc');
    assert.ok(!JSON.stringify(r).includes('Jane'));
});
test('issues are sorted by severity', () => {
    const r = { dns: { exists: true, mx: ['10 mx'] }, registration: { expiresAt: '2027-02-10T00:00:00Z' }, ssl: { valid: false, problem: 'CERT_HAS_EXPIRED', validTo: '2026-12-20T00:00:00Z' }, website: null, email: { spf: { status: 'missing' }, dmarc: { policy: 'none' } }, httpToHttps: null };
    assert.deepEqual(findIssues(r, new Date('2026-12-27T00:00:00Z')).map((i) => i.code), ['ssl-expired', 'domain-expiring', 'spf-missing', 'dmarc-not-enforced']);
});
test('a firewall answer is not a site down, a broken certificate is reported once', () => {
    const base = { dns: { exists: true, mx: [] }, registration: {}, email: { spf: { status: 'strict' }, dmarc: { policy: 'reject' } }, httpToHttps: null };
    const codes = (ssl, website) => findIssues({ ...base, ssl, website }).map((i) => i.code);
    assert.deepEqual(codes({ valid: true, validTo: '2099-01-01' }, { ok: false, status: 403 }), ['website-protected']);
    assert.deepEqual(codes({ valid: false, problem: 'ECONNRESET' }, { ok: false, problem: 'ECONNRESET' }), ['https-failed']);
});
test('list: links, bare names and endings become unique registrable domains', () => {
    const { list, invalid } = buildList({ domains: ['https://www.blog.example.co.uk/x', 'EXAMPLE.co.uk', 'acme', 'foo.notatld', '10.0.0.1'], names: ['My Shop'], tlds: ['.com', 'io'] });
    assert.deepEqual(list.map((d) => d.domain), ['example.co.uk', 'myshop.com', 'myshop.io', 'acme.com', 'acme.io']);
    assert.deepEqual(invalid, ['foo.notatld', '10.0.0.1']);
});
test('only the registry can say available', () => {
    const s = (r, d) => decide(r, d).status;
    assert.deepEqual([s('free', 'nxdomain'), s('free', ['ns1']), s('none', 'nxdomain'), s('failed', ['ns1']), s('failed', null), s('registered', 'nxdomain')],
        ['available', 'registered', 'likely_available', 'registered', 'unknown', 'registered']);
});
