import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { BASE_URL } from './datasets';

export type SearchResponse = { data?: IDataObject[]; total?: IDataObject };

export async function apiRequest<T>(
	this: IExecuteFunctions | IPollFunctions,
	method: 'GET' | 'POST',
	path: string,
	body: IDataObject | undefined,
	itemIndex = 0,
): Promise<T> {
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}/${path}`,
		json: true,
		...(body ? { body } : {}),
	};
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'quantisnowApi',
			options,
		)) as T;
	} catch (error) {
		// The API explains what to change in its message, so show that.
		const data = error?.response?.data ?? error?.context?.data;
		const inner = (data?.error ?? data) as IDataObject | undefined;
		const message = typeof inner?.message === 'string' ? inner.message : undefined;
		throw new NodeApiError(this.getNode(), error as JsonObject, {
			itemIndex,
			...(message ? { message } : {}),
		});
	}
}
