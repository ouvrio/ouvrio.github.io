import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuery, flatten } from '../src/ted.js';

const now = new Date('2026-12-27T10:00:00Z');
test('query combines the filters', () => {
    assert.equal(
        buildQuery({ keywords: ['cloud', 'data "center"'], buyerCountries: ['FR', 'deu'], cpvCodes: ['72', '45000000', '72268000-1'], deadlineAfter: '2027-01-10' }, now),
        'publication-date>=20261220 AND (FT~"cloud" OR FT~"data center") AND (classification-cpv=72* OR classification-cpv=45* OR classification-cpv=72268*) AND buyer-country IN (FRA DEU) AND form-type IN (competition) AND deadline-receipt-tender-date-lot>=20270110 SORT BY publication-date DESC',
    );
});
test('bad input is refused with a clear message', () => {
    assert.throws(() => buildQuery({ buyerCountries: ['France'] }), /country code/);
    assert.throws(() => buildQuery({ cpvCodes: ['IT'] }), /CPV/);
    assert.throws(() => buildQuery({ publishedFrom: 'yesterday' }), /2027-01-31/);
});
test('hidden amounts are empty, lots are summed, earliest deadline wins', () => {
    const r = flatten({ 'publication-number': '1-2026', 'form-type': 'result', 'total-value': 0.01, 'total-value-cur': ['EUR'] });
    assert.equal(r.awardedValue, null);
    const c = flatten({ 'publication-number': '2-2026', 'form-type': 'competition', 'total-value': 160000, 'total-value-cur': ['EUR'], 'deadline-receipt-tender-date-lot': ['2027-02-01+01:00', '2027-01-26+01:00'], 'deadline-receipt-tender-time-lot': ['16:00:00+01:00', '12:00:00+01:00'] });
    assert.deepEqual([c.estimatedValue, c.estimatedCurrency, c.awardedValue, c.deadlineDate, c.deadlineTime], [160000, 'EUR', null, '2027-01-26', '12:00:00+01:00']);
});
test('restricted procedures use the request deadline', () => {
    const r = flatten({ 'publication-number': '3-2026', 'deadline-receipt-request-date-lot': ['2027-01-20+01:00'] });
    assert.deepEqual([r.deadlineDate, r.deadlineFor], ['2027-01-20', 'request-to-participate']);
});
