import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { DATASETS, MAX_RESULTS, PAGE_SIZE, buildQuery, simplify } from '../shared/datasets';
import type { SearchResponse } from '../shared/request';
import { apiRequest } from '../shared/request';

const DATA_RESOURCES = Object.keys(DATASETS);

const getMany = (resource: string, plural: string, what: string) => ({
	displayName: 'Operation',
	name: 'operation',
	type: 'options' as const,
	noDataExpression: true,
	displayOptions: { show: { resource: [resource] } },
	options: [
		{ name: 'Get Many', value: 'getMany', action: `Get many ${plural}`, description: what },
	],
	default: 'getMany',
});

export class Quantisnow implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Quantisnow',
		name: 'quantisnow',
		icon: { light: 'file:quantisnow.svg', dark: 'file:quantisnow.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Search SEC filings, insider trades, fund holdings, financials and Congress trades',
		defaults: { name: 'Quantisnow' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'quantisnowApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: '8-K Event', value: 'event8k' },
					{ name: 'Account', value: 'account' },
					{ name: 'Congress Trade', value: 'congressTrade' },
					{ name: 'Filing', value: 'filing' },
					{ name: 'Financial Statement', value: 'financialStatement' },
					{ name: 'Fund Holding', value: 'fundHolding' },
					{ name: 'Insider Trade', value: 'insiderTrade' },
					{ name: 'Ownership Stake', value: 'ownership' },
				],
				default: 'filing',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['filing'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getMany',
						action: 'Get many filings',
						description: 'Retrieve a list of SEC filings',
					},
					{
						name: 'Search Text',
						value: 'searchText',
						action: 'Search text of filings',
						description: 'Find filings by the words inside them and their exhibits',
					},
				],
				default: 'getMany',
			},
			getMany('event8k', '8-K events', 'Retrieve a list of 8-K events'),
			getMany(
				'insiderTrade',
				'insider trades',
				'Retrieve a list of Form 3, 4, 5 and 144 insider trades',
			),
			getMany('ownership', 'ownership stakes', 'Retrieve a list of 13D and 13G stakes'),
			getMany('fundHolding', 'fund holdings', 'Retrieve a list of 13F fund holdings'),
			getMany(
				'financialStatement',
				'financial statements',
				'Retrieve a list of financial statements',
			),
			getMany('congressTrade', 'congress trades', 'Retrieve a list of trades by House members'),
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get Usage',
						value: 'getUsage',
						action: 'Get account usage',
						description: 'Retrieve the calls and credits left on the account. Does not use a call.',
					},
				],
				default: 'getUsage',
			},
			{
				displayName: 'Search For',
				name: 'text',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. "going concern" AND formType:10-K',
				description:
					'Words, or an exact phrase in double quotes. Fields such as ticker:AAPL or formType:10-K can be added.',
				displayOptions: { show: { resource: ['filing'], operation: ['searchText'] } },
			},
			{
				displayName: 'Tickers',
				name: 'tickers',
				type: 'string',
				default: '',
				placeholder: 'e.g. AAPL, MSFT',
				description: 'Companies to include, separated by commas. Leave empty for every company.',
				displayOptions: { show: { resource: DATA_RESOURCES, operation: ['getMany'] } },
			},
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				placeholder: 'e.g. purchased.valueUsd:>1000000',
				description:
					'Extra conditions written as field:value and joined with AND, OR or NOT. See the <a href="https://www.quantisnow.com/sec-api">list of fields</a>.',
				displayOptions: { show: { resource: DATA_RESOURCES, operation: ['getMany'] } },
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				description: 'Whether to return all results or only up to a given limit',
				displayOptions: { show: { resource: DATA_RESOURCES } },
			},
			{
				displayName: 'Every 50 results use one API call. At most 10,000 results are returned.',
				name: 'returnAllNotice',
				type: 'notice',
				default: '',
				displayOptions: { show: { resource: DATA_RESOURCES, returnAll: [true] } },
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: { resource: DATA_RESOURCES, returnAll: [false] } },
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
				displayOptions: { show: { resource: DATA_RESOURCES, operation: ['getMany'] } },
			},
			{
				displayName: 'Sort',
				name: 'sort',
				type: 'collection',
				placeholder: 'Add Sort',
				default: {},
				displayOptions: { show: { resource: DATA_RESOURCES, operation: ['getMany'] } },
				options: [
					{
						displayName: 'Direction',
						name: 'order',
						type: 'options',
						options: [
							{ name: 'Ascending', value: 'asc' },
							{ name: 'Descending', value: 'desc' },
						],
						default: 'desc',
						description: 'Which end of the list comes first',
					},
					{
						displayName: 'Field',
						name: 'field',
						type: 'string',
						default: '',
						placeholder: 'e.g. filedAt',
						description: 'Field to sort by. Newest first when empty.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				if (resource === 'account') {
					const usage = await apiRequest.call(this, 'GET', 'usage', undefined, i);
					out.push({ json: usage as IDataObject, pairedItem: { item: i } });
					continue;
				}

				const dataset = DATASETS[resource];
				const fullText = operation === 'searchText';
				const body: IDataObject = {};
				if (fullText) {
					body.query = this.getNodeParameter('text', i) as string;
				} else {
					body.query = buildQuery(
						dataset.tickerField,
						this.getNodeParameter('tickers', i, '') as string,
						this.getNodeParameter('query', i, '') as string,
					);
					const sort = this.getNodeParameter('sort', i, {}) as { field?: string; order?: string };
					if (sort.field || sort.order) {
						body.sort = [
							{
								[sort.field ||
								(resource === 'fundHolding'
									? 'valueUsd'
									: resource === 'financialStatement'
										? 'periodEnd'
										: dataset.dateField)]: { order: sort.order ?? 'desc' },
							},
						];
					}
				}
				const returnAll = this.getNodeParameter('returnAll', i) as boolean;
				const limit = returnAll
					? MAX_RESULTS
					: Math.min(this.getNodeParameter('limit', i) as number, MAX_RESULTS);
				const simple = !fullText && (this.getNodeParameter('simplify', i) as boolean);

				let from = 0;
				while (from < limit) {
					const size = Math.min(PAGE_SIZE, limit - from);
					const page = (await apiRequest.call(
						this,
						'POST',
						fullText ? 'full-text' : dataset.path,
						{ ...body, from, size },
						i,
					)) as SearchResponse;
					const rows = page.data ?? [];
					for (const row of rows) {
						out.push({
							json: simple ? simplify(row, dataset.simple) : row,
							pairedItem: { item: i },
						});
					}
					if (rows.length < size) break;
					from += size;
				}
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}
