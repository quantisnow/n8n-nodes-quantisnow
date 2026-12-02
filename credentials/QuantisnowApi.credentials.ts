import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class QuantisnowApi implements ICredentialType {
	name = 'quantisnowApi';

	displayName = 'Quantisnow API';

	icon = {
		light: 'file:../nodes/Quantisnow/quantisnow.svg',
		dark: 'file:../nodes/Quantisnow/quantisnow.dark.svg',
	} as const;

	documentationUrl = 'https://www.quantisnow.com/sec-api/keys';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. qs_...',
			description: 'Create a key at https://www.quantisnow.com/sec-api/keys',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: { Authorization: '=Bearer {{$credentials.apiKey}}' },
		},
	};

	// The usage endpoint never costs a call.
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://www.quantisnow.com/api/v1', url: '/usage' },
	};
}
