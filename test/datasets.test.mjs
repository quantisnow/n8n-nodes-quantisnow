import assert from 'node:assert/strict';
import { test } from 'node:test';
import datasets from '../dist/nodes/shared/datasets.js';
const { DATASETS, buildQuery, collectNew, simplify } = datasets;
const pages = (rows) => async (from) => rows.slice(from, from + 50);
const row = (id, filedAt) => ({ id, filedAt });

test('builds queries', () => {
	assert.equal(buildQuery('ticker', '', ''), '');
	assert.equal(buildQuery('ticker', '$aapl, msft,AAPL', ''), '(ticker:AAPL OR ticker:MSFT)');
	assert.equal(buildQuery('issuer.ticker', 'BRK.B', 'a:1 OR b:2'), '(issuer.ticker:BRK.B) AND (a:1 OR b:2)');
	assert.throws(() => buildQuery('ticker', 'A:B', ''), /not a ticker/);
});
test('simplifies to at most 10 fields', () => {
	for (const d of Object.values(DATASETS)) assert.ok(d.simple.length <= 10);
	assert.deepEqual(simplify({ issuer: { ticker: 'X' } }, ['issuer.ticker', 'a.b']), { issuerTicker: 'X', aB: null });
});
test('first poll sends nothing, later polls send each record once', async () => {
	let rows = [row('b', '2026-12-02T10:00:00-05:00'), row('a', '2026-12-01T10:00:00-05:00')];
	let r = await collectNew(pages(rows), 'filedAt', {});
	assert.equal(r.fresh.length, 0);
	rows = [row('d', '2026-12-02T11:00:00-05:00'), row('c', '2026-12-02T10:00:00-05:00'), ...rows];
	r = await collectNew(pages(rows), 'filedAt', r.state);
	assert.deepEqual(r.fresh.map((x) => x.id), ['d', 'c']);
	r = await collectNew(pages(rows), 'filedAt', r.state);
	assert.equal(r.fresh.length, 0);
});
test('same-day records on date-only data', async () => {
	let rows = [row('a', '2026-12-02')];
	let r = await collectNew(pages(rows), 'filedAt', {});
	rows = [row('b', '2026-12-02'), ...rows];
	r = await collectNew(pages(rows), 'filedAt', r.state);
	assert.deepEqual(r.fresh.map((x) => x.id), ['b']);
	r = await collectNew(pages(rows), 'filedAt', r.state);
	assert.equal(r.fresh.length, 0);
});
test('empty start, then first record is sent', async () => {
	let r = await collectNew(pages([]), 'filedAt', {});
	r = await collectNew(pages([row('a', '2026-12-02')]), 'filedAt', r.state);
	assert.equal(r.fresh.length, 1);
});
test('pages past 50', async () => {
	const base = [row('z', '2026-12-01')];
	const s = (await collectNew(pages(base), 'filedAt', {})).state;
	const many = Array.from({ length: 120 }, (_, i) => row(`n${i}`, '2026-12-02'));
	assert.equal((await collectNew(pages([...many, ...base]), 'filedAt', s)).fresh.length, 120);
});
