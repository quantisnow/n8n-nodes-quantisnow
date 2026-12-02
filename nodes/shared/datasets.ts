import type { IDataObject } from 'n8n-workflow';

export const BASE_URL = 'https://www.quantisnow.com/api/v1';
export const PAGE_SIZE = 50;
export const MAX_RESULTS = 10000;

export type Dataset = {
	path: string;
	// Query field holding the company ticker.
	tickerField: string;
	// Record field used to tell new records from old ones.
	dateField: string;
	// Dotted paths kept when 'Simplify' is on, at most 10.
	simple: string[];
};

export const DATASETS: Record<string, Dataset> = {
	filing: {
		path: 'filings',
		tickerField: 'ticker',
		dateField: 'filedAt',
		simple: [
			'id',
			'ticker',
			'companyName',
			'formType',
			'filedAt',
			'description',
			'items',
			'cik',
			'url',
		],
	},
	event8k: {
		path: '8-k/events',
		tickerField: 'ticker',
		dateField: 'filedAt',
		simple: ['id', 'ticker', 'companyName', 'formType', 'filedAt', 'items', 'cik', 'url'],
	},
	insiderTrade: {
		path: 'insider-trades',
		tickerField: 'issuer.ticker',
		dateField: 'filedAt',
		simple: [
			'id',
			'issuer.ticker',
			'reportingOwner.name',
			'reportingOwner.officerTitle',
			'formType',
			'filedAt',
			'transactionDate',
			'purchased.valueUsd',
			'sold.valueUsd',
			'url',
		],
	},
	ownership: {
		path: 'ownership',
		tickerField: 'subject.ticker',
		dateField: 'filedAt',
		simple: ['id', 'subject.ticker', 'subject.name', 'filer.name', 'formType', 'filedAt', 'url'],
	},
	fundHolding: {
		path: '13f/holdings',
		tickerField: 'issuer.ticker',
		dateField: 'filedOn',
		simple: [
			'id',
			'manager.name',
			'issuer.ticker',
			'issuer.name',
			'period',
			'filedOn',
			'shares',
			'valueUsd',
			'change',
			'changeValueUsd',
		],
	},
	financialStatement: {
		path: 'financials',
		tickerField: 'ticker',
		dateField: 'filedOn',
		simple: [
			'id',
			'ticker',
			'fiscalYear',
			'fiscalPeriod',
			'periodEnd',
			'currency',
			'incomeStatement.revenue',
			'incomeStatement.netIncome',
			'incomeStatement.epsDiluted',
			'cashFlow.freeCashFlow',
		],
	},
	congressTrade: {
		path: 'congress/trades',
		tickerField: 'ticker',
		dateField: 'filedOn',
		simple: [
			'id',
			'member.name',
			'ticker',
			'asset',
			'type',
			'tradedOn',
			'filedOn',
			'amount.min',
			'amount.max',
			'reportUrl',
		],
	},
};

function read(record: IDataObject, path: string): unknown {
	return path
		.split('.')
		.reduce<unknown>(
			(v, k) => (v && typeof v === 'object' ? (v as IDataObject)[k] : undefined),
			record,
		);
}

// 'issuer.ticker' becomes 'issuerTicker'.
export function simplify(record: IDataObject, paths: string[]): IDataObject {
	const out: IDataObject = {};
	for (const path of paths) {
		const key = path.replace(/\.(\w)/g, (_, c: string) => c.toUpperCase());
		out[key] = (read(record, path) ?? null) as IDataObject[string];
	}
	return out;
}

// 'aapl, msft' plus a query becomes '(ticker:AAPL OR ticker:MSFT) AND (query)'.
export function buildQuery(tickerField: string, tickers: string, query: string): string {
	const list = [
		...new Set(
			tickers
				.split(/[\s,]+/)
				.map((t) => t.replace(/^\$/, '').toUpperCase())
				.filter((t) => t !== ''),
		),
	];
	const bad = list.find((t) => !/^[A-Z0-9.-]{1,12}$/.test(t));
	if (bad)
		throw new Error(`"${bad}" is not a ticker. Enter tickers separated by commas, e.g. AAPL, MSFT`);
	const parts: string[] = [];
	if (list.length) parts.push(`(${list.map((t) => `${tickerField}:${t}`).join(' OR ')})`);
	if (query.trim()) parts.push(list.length ? `(${query.trim()})` : query.trim());
	return parts.join(' AND ');
}

export type PollState = { watermark?: string; ids?: string[] };

// Walks records newest first and returns the ones after the last poll. The
// state keeps the newest date and the ids that share it, so records filed in
// the same second, or on the same day for date-only data, are sent once.
export async function collectNew(
	fetchPage: (from: number) => Promise<IDataObject[]>,
	dateField: string,
	state: PollState,
	maxPages = 10,
): Promise<{ fresh: IDataObject[]; state: PollState }> {
	const baseline = state.watermark === undefined;
	const since = baseline ? undefined : Date.parse(state.watermark as string);
	const known = new Set(state.ids ?? []);
	const seen = new Set<string>();
	const fresh: IDataObject[] = [];
	let top: string | undefined;
	let idsAtTop: string[] = [];

	walk: for (let page = 0; page < maxPages; page++) {
		const rows = await fetchPage(page * PAGE_SIZE);
		for (const row of rows) {
			const date = String(row[dateField] ?? '');
			const time = Date.parse(date);
			const id = String(row.id ?? '');
			if (!id || Number.isNaN(time) || seen.has(id)) continue;
			seen.add(id);
			top ??= date;
			const atTop = time === Date.parse(top);
			if (baseline && !atTop) break walk;
			if (since !== undefined && time < since) break walk;
			if (atTop) idsAtTop.push(id);
			if (!baseline && !known.has(id)) fresh.push(row);
		}
		if (rows.length < PAGE_SIZE) break;
	}

	// Nothing on file yet: take everything filed from now on.
	if (top === undefined) {
		return { fresh, state: { watermark: state.watermark ?? '1970-01-01', ids: state.ids ?? [] } };
	}
	if (since !== undefined && Date.parse(top) < since) return { fresh, state };
	if (since !== undefined && Date.parse(top) === since)
		idsAtTop = [...new Set([...known, ...idsAtTop])];
	return { fresh, state: { watermark: top, ids: idsAtTop } };
}
