import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import type { PollState } from '../shared/datasets';
import { DATASETS, PAGE_SIZE, buildQuery, collectNew, simplify } from '../shared/datasets';
import type { SearchResponse } from '../shared/request';
import { apiRequest } from '../shared/request';

export class QuantisnowTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Quantisnow Trigger',
		name: 'quantisnowTrigger',
		icon: { light: 'file:quantisnow.svg', dark: 'file:quantisnow.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description:
			'Starts the workflow when a new SEC filing, insider trade or Congress trade appears',
		defaults: { name: 'Quantisnow Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'quantisnowApi', required: true }],
		properties: [
			{
				displayName:
					'Each check uses at least one API call. Checking every minute is about 43,000 calls a month.',
				name: 'callsNotice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'New 8-K Event', value: 'event8k' },
					{ name: 'New Congress Trade', value: 'congressTrade' },
					{ name: 'New Filing', value: 'filing' },
					{ name: 'New Insider Trade', value: 'insiderTrade' },
					{ name: 'New Ownership Stake', value: 'ownership' },
				],
				default: 'filing',
			},
			{
				displayName: 'Tickers',
				name: 'tickers',
				type: 'string',
				default: '',
				placeholder: 'e.g. AAPL, MSFT',
				description: 'Companies to watch, separated by commas. Leave empty for every company.',
			},
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				placeholder: 'e.g. formType:10-K',
				description:
					'Extra conditions written as field:value and joined with AND, OR or NOT. See the <a href="https://www.quantisnow.com/sec-api">list of fields</a>.',
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const dataset = DATASETS[event];
		const simple = this.getNodeParameter('simplify') as boolean;
		let query: string;
		try {
			query = buildQuery(
				dataset.tickerField,
				this.getNodeParameter('tickers', '') as string,
				this.getNodeParameter('query', '') as string,
			);
		} catch (error) {
			throw new NodeOperationError(this.getNode(), error as Error);
		}
		const fetchPage = async (from: number, size = PAGE_SIZE) => {
			const body: IDataObject = {
				query,
				from,
				size,
				sort: [{ [dataset.dateField]: { order: 'desc' } }],
			};
			const page = (await apiRequest.call(this, 'POST', dataset.path, body)) as SearchResponse;
			return page.data ?? [];
		};
		const toItems = (rows: IDataObject[]) =>
			this.helpers.returnJsonArray(rows.map((r) => (simple ? simplify(r, dataset.simple) : r)));

		// Testing in the editor shows the latest record as a sample.
		if (this.getMode() === 'manual') {
			const rows = await fetchPage(0, 1);
			return rows.length ? [toItems(rows)] : null;
		}

		const store = this.getWorkflowStaticData('node') as IDataObject;
		const scope = `${event}|${query}`;
		const state = (store.scope === scope ? (store.state ?? {}) : {}) as PollState;
		const result = await collectNew(fetchPage, dataset.dateField, state);
		store.scope = scope;
		store.state = result.state as IDataObject;
		// Oldest first, the order they were filed.
		return result.fresh.length ? [toItems(result.fresh.reverse())] : null;
	}
}
