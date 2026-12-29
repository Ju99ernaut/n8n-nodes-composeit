import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ComposeItApi implements ICredentialType {
	name = 'composeItApi';

	displayName = 'ComposeIt API';

	icon: Icon = { light: 'file:../icons/composeit.svg', dark: 'file:../icons/composeit.dark.svg' };

	documentationUrl = 'https://docs.composeit.app/docs/api-docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Your ComposeIt API key. Required permissions depend on the operation: templates:read, templates:write, documents:read, documents:write, assets:read, assets:write.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://app.composeit.app/api',
			url: '/api-keys/test',
			method: 'GET',
		},
	};
}
