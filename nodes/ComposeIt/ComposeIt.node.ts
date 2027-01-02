import {
	NodeConnectionTypes,
	NodeApiError,
	NodeOperationError,
	type INodeType,
	type INodeTypeDescription,
	type IExecuteFunctions,
	type INodeExecutionData,
	type ILoadOptionsFunctions,
	type INodePropertyOptions,
	type ResourceMapperFields,
	type IDataObject,
	type JsonObject,
} from 'n8n-workflow';
import {
	COMPOSEIT_API_BASE_URL,
	normalizeOptionalString,
	parseBatchItems,
	parseDatasourcesToResourceMapperFields,
	parseOptionalTemplateVersion,
	parseRecordIds,
} from './helpers/utils';
import type { DataSourceDefinition, DocusealConnection } from './helpers/interfaces';

export class ComposeIt implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ComposeIt',
		name: 'composeIt',
		icon: { light: 'file:../../icons/composeit.svg', dark: 'file:../../icons/composeit.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Consume ComposeIt API for PDF/document and email generation and template management',
		defaults: {
			name: 'ComposeIt',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'composeItApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Template',
						value: 'template',
					},
				],
				default: 'template',
			},
			// Template Operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['template'],
					},
				},
				options: [
					{
						name: 'Batch Generate',
						value: 'batchGenerate',
						action: 'Batch generate documents or emails',
						description: 'Generate multiple PDF documents or emails in a batch',
					},
					{
						name: 'Batch Generate Platform',
						value: 'batchGeneratePlatform',
						action: 'Batch generate platform documents or emails',
						description: 'Generate multiple PDF documents or emails for platform records in a batch',
					},
					{
						name: 'Generate',
						value: 'generate',
						action: 'Generate a document or email',
						description: 'Merge a template with data to generate PDF documents, images, or emails',
					},
					{
						name: 'Generate Platform',
						value: 'generatePlatform',
						action: 'Generate a platform document or email',
						description: 'Generate a PDF document or email from a platform record',
					},
					{
						name: 'Update',
						value: 'update',
						action: 'Update a template',
						description: "Update your document or email template's properties",
					},
				],
				default: 'generate',
			},
			// Shared Platform Selector
			{
				displayName: 'Platform',
				name: 'platform',
				type: 'options',
				required: true,
				options: [
					{ name: 'Airtable', value: 'airtable' },
					{ name: 'Baserow', value: 'baserow' },
					{ name: 'Fibery', value: 'fibery' },
					{ name: 'NocoDB', value: 'nocodb' },
				],
				default: 'airtable',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generatePlatform', 'batchGeneratePlatform'],
					},
				},
				description: 'Platform integration to fetch records from',
			},
			// Shared Template Selector
			{
				displayName: 'Template Name or ID',
				name: 'templateId',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getTemplates',
				},
				required: true,
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: [
							'update',
							'generate',
							'generatePlatform',
							'batchGenerate',
							'batchGeneratePlatform',
						],
					},
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			// Template: Update fields
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['update'],
					},
				},
				description: 'Update template name',
			},
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				typeOptions: {
					rows: 3,
				},
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['update'],
					},
				},
				description: 'Update template description',
			},
			{
				displayName: 'Is Published',
				name: 'isActive',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['update'],
					},
				},
				description: 'Whether the templates are published to generate without watermark',
			},
			// Template: Generate fields
			{
				displayName: 'Template Version',
				name: 'templateVersion',
				type: 'string',
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate'],
					},
				},
				description: 'Specific version of a template to use',
			},
			{
				displayName: 'Formats',
				name: 'formats',
				type: 'multiOptions',
				options: [
					{ name: 'HTML', value: 'html' },
					{ name: 'Image', value: 'image' },
					{ name: 'MJML', value: 'mjml' },
					{ name: 'PDF', value: 'pdf' },
				],
				required: true,
				default: [],
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate'],
					},
				},
				description:
					'Formats to get after merging. HTML and MJML only work for email templates. PDF only works for document templates.',
			},
			// Template: Generate Platform Document fields
			{
				displayName: 'Record ID',
				name: 'recordId',
				type: 'string',
				required: true,
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generatePlatform'],
					},
				},
				description: 'ID of the record to generate a PDF document or email from',
			},
			// Shared optional Formats for Platform operations
			{
				displayName: 'Formats',
				name: 'formats',
				type: 'multiOptions',
				options: [
					{ name: 'HTML', value: 'html' },
					{ name: 'Image', value: 'image' },
					{ name: 'MJML', value: 'mjml' },
					{ name: 'PDF', value: 'pdf' },
				],
				default: [],
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generatePlatform', 'batchGeneratePlatform'],
					},
				},
				description:
					'Formats to generate. HTML and MJML only work for email templates. PDF only works for document templates.',
			},
			// Formats for Batch Generate Documents
			{
				displayName: 'Formats',
				name: 'formats',
				type: 'multiOptions',
				options: [
					{ name: 'HTML', value: 'html' },
					{ name: 'Image', value: 'image' },
					{ name: 'MJML', value: 'mjml' },
					{ name: 'PDF', value: 'pdf' },
				],
				required: true,
				default: ['pdf'],
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['batchGenerate'],
					},
				},
				description:
					'Formats to generate for each item in the batch. HTML and MJML only work for email templates. PDF only works for document templates.',
			},
			// Shared Image Type
			{
				displayName: 'Image Type',
				name: 'imageType',
				type: 'options',
				options: [
					{ name: 'JPG', value: 'jpg' },
					{ name: 'PNG', value: 'png' },
				],
				default: 'png',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate', 'batchGenerate', 'batchGeneratePlatform'],
						formats: ['image'],
					},
				},
				description: 'Format of the image output',
			},
			// Template: Generate remaining backward-compatible fields
			{
				displayName: 'Test',
				name: 'isTest',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate'],
					},
				},
				description: 'Whether to get test generation with watermark',
			},
			{
				displayName: 'Data Input Mode',
				name: 'inputMode',
				type: 'options',
				options: [
					{ name: 'Form Builder (Simple)', value: 'form' },
					{ name: 'Raw JSON (Advanced)', value: 'json' },
				],
				default: 'form',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate'],
					},
				},
				description: 'Choose how you want to input variables into your template',
			},
			{
				displayName: 'JSON Data',
				name: 'jsonData',
				type: 'json',
				displayOptions: {
					show: { inputMode: ['json'], resource: ['template'], operation: ['generate'] },
				},
				default: '{}',
				description: 'Provide a structured nested object or map variables directly as JSON',
			},
			{
				displayName: 'Data Fields',
				name: 'dataFields',
				type: 'resourceMapper',
				default: {
					mappingMode: 'defineBelow',
					value: null,
				},
				typeOptions: {
					loadOptionsDependsOn: ['templateId'],
					resourceMapper: {
						resourceMapperMethod: 'getTemplateFields',
						hideNoDataError: true,
						addAllFields: false,
						supportAutoMap: false,
						mode: 'add',
						fieldWords: {
							singular: 'field',
							plural: 'fields',
						},
					},
				},
				displayOptions: {
					show: {
						inputMode: ['form'],
						resource: ['template'],
						operation: ['generate'],
					},
				},
				description: 'Fields schema mapped to input data',
			},
			// Template: Generate Options (expiresAt & DocuSeal)
			{
				displayName: 'Additional Fields',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generate'],
					},
				},
				options: [
					{
						displayName: 'DocuSeal Connection Name or ID',
						name: 'docusealConnection',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getDocusealConnections',
						},
						default: '',
						description:
							'DocuSeal connection to use. Only applies to document templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Expires At',
						name: 'expiresAt',
						type: 'dateTime',
						default: '',
						description:
							'ISO 8601 expiration timestamp for generated download links (default: 24 hours)',
					},
					{
						displayName: 'Resend Connection Name or ID',
						name: 'resendConnectionId',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getResendConnections',
						},
						default: '',
						description:
							'Resend connection to use. Only applies to email templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Send Email',
						name: 'sendEmail',
						type: 'boolean',
						default: false,
						description:
							'Whether to send the compiled email via Resend. Only applies to email templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Send for Signature',
						name: 'sendForSignature',
						type: 'boolean',
						default: false,
						description:
							'Whether to initiate a DocuSeal e-signature request using the compiled PDF. Only applies to document templates. Not needed if already configured on the template.',
					},
				],
			},
			// Template: Batch Generate Documents fields
			{
				displayName: 'Items',
				name: 'items',
				type: 'json',
				required: true,
				default: '[\n  {\n    "data": {}\n  }\n]',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['batchGenerate'],
					},
				},
				description:
					'JSON array of items to generate. Each item supports data, metadata, expiresAt, formats, and docusealSettings.',
			},
			// Template: Batch Generate Platform Documents fields
			{
				displayName: 'Record IDs',
				name: 'recordIds',
				type: 'string',
				required: true,
				default: '',
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['batchGeneratePlatform'],
					},
				},
				description: 'Comma-separated list of record IDs or an array via an expression',
			},
			// Template: Generate Platform Document Additional Fields
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['generatePlatform'],
					},
				},
				options: [
					{
						displayName: 'Attachment Field',
						name: 'attachmentField',
						type: 'string',
						default: '',
						description:
							'Field name or ID on the platform record to attach generated outputs. Not needed if already configured on the template.',
					},
					{
						displayName: 'Base ID',
						name: 'baseId',
						type: 'string',
						default: '',
						description:
							'ID of the base containing the record. Optional for Fibery, and not needed if already configured on the template.',
					},
					{
						displayName: 'DocuSeal Connection Name or ID',
						name: 'docusealConnection',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getDocusealConnections',
						},
						default: '',
						description:
							'DocuSeal connection to use. Only applies to document templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Overwrite Existing Attachments',
						name: 'overwriteExisting',
						type: 'boolean',
						default: false,
						description:
							'Whether to overwrite existing attachments on the platform record. Not needed if already configured on the template.',
					},
					{
						displayName: 'Resend Connection Name or ID',
						name: 'resendConnectionId',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getResendConnections',
						},
						default: '',
						description:
							'Resend connection to use. Only applies to email templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Send Email',
						name: 'sendEmail',
						type: 'boolean',
						default: false,
						description:
							'Whether to send the compiled email via Resend. Only applies to email templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Send for Signature',
						name: 'sendForSignature',
						type: 'boolean',
						default: false,
						description:
							'Whether to initiate a DocuSeal e-signature request using the compiled PDF. Only applies to document templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Table ID',
						name: 'tableId',
						type: 'string',
						default: '',
						description:
							'ID of the table containing the record. Not needed if already configured on the template.',
					},
					{
						displayName: 'Template Version',
						name: 'templateVersion',
						type: 'number',
						typeOptions: {
							minValue: 1,
							numberPrecision: 0,
						},
						default: 1,
						description: 'Specific version of a template to use',
					},
					{
						displayName: 'Test',
						name: 'isTest',
						type: 'boolean',
						default: false,
						description: 'Whether to get test generation with watermark',
					},
				],
			},
			// Template: Batch Generate Documents Additional Fields
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['batchGenerate'],
					},
				},
				options: [
					{
						displayName: 'DocuSeal Connection Name or ID',
						name: 'docusealConnection',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getDocusealConnections',
						},
						default: '',
						description:
							'DocuSeal connection to use. Only applies to document templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Expires At',
						name: 'expiresAt',
						type: 'dateTime',
						default: '',
						description:
							'ISO 8601 expiration timestamp for generated download links (default: 24 hours)',
					},
					{
						displayName: 'Resend Connection Name or ID',
						name: 'resendConnectionId',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getResendConnections',
						},
						default: '',
						description:
							'Resend connection to use. Only applies to email templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Send Email',
						name: 'sendEmail',
						type: 'boolean',
						default: false,
						description:
							'Whether to send the compiled email via Resend. Only applies to email templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Send for Signature',
						name: 'sendForSignature',
						type: 'boolean',
						default: false,
						description:
							'Whether to initiate a DocuSeal e-signature request using the compiled PDF. Only applies to document templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Template Version',
						name: 'templateVersion',
						type: 'number',
						typeOptions: {
							minValue: 1,
							numberPrecision: 0,
						},
						default: 1,
						description: 'Specific version of a template to use',
					},
				],
			},
			// Template: Batch Generate Platform Documents Additional Fields
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['template'],
						operation: ['batchGeneratePlatform'],
					},
				},
				options: [
					{
						displayName: 'Attachment Field',
						name: 'attachmentField',
						type: 'string',
						default: '',
						description:
							'Field name or ID on the platform records to attach generated outputs. Not needed if already configured on the template.',
					},
					{
						displayName: 'Base ID',
						name: 'baseId',
						type: 'string',
						default: '',
						description:
							'ID of the base containing the records. Optional for Fibery, and not needed if already configured on the template.',
					},
					{
						displayName: 'DocuSeal Connection Name or ID',
						name: 'docusealConnection',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getDocusealConnections',
						},
						default: '',
						description:
							'DocuSeal connection to use. Only applies to document templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Expires At',
						name: 'expiresAt',
						type: 'dateTime',
						default: '',
						description:
							'ISO 8601 expiration timestamp for generated download links (default: 24 hours)',
					},
					{
						displayName: 'Overwrite Existing Attachments',
						name: 'overwriteExisting',
						type: 'boolean',
						default: false,
						description:
							'Whether to overwrite existing attachments on the platform records. Not needed if already configured on the template.',
					},
					{
						displayName: 'Resend Connection Name or ID',
						name: 'resendConnectionId',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getResendConnections',
						},
						default: '',
						description:
							'Resend connection to use. Only applies to email templates. Not needed if already configured on the template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Send Email',
						name: 'sendEmail',
						type: 'boolean',
						default: false,
						description:
							'Whether to send the compiled email via Resend. Only applies to email templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Send for Signature',
						name: 'sendForSignature',
						type: 'boolean',
						default: false,
						description:
							'Whether to initiate a DocuSeal e-signature request using the compiled PDF. Only applies to document templates. Not needed if already configured on the template.',
					},
					{
						displayName: 'Table ID',
						name: 'tableId',
						type: 'string',
						default: '',
						description:
							'ID of the table containing the records. Not needed if already configured on the template.',
					},
					{
						displayName: 'Template Version',
						name: 'templateVersion',
						type: 'number',
						typeOptions: {
							minValue: 1,
							numberPrecision: 0,
						},
						default: 1,
						description: 'Specific version of a template to use',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const responseData = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'composeItApi',
					{
						method: 'GET',
						url: `${COMPOSEIT_API_BASE_URL}/templates`,
						headers: {
							Accept: 'application/json',
						},
					},
				);
				const rawTemplates = Array.isArray(responseData)
					? responseData
					: (responseData as IDataObject)?.data;
				const templates = Array.isArray(rawTemplates) ? (rawTemplates as IDataObject[]) : [];
				return templates
					.filter((t) => t && t.id !== undefined && t.id !== null && String(t.id) !== '')
					.map((t) => ({
						name: String(t.name || t.id),
						value: String(t.id),
					}));
			},
			async getDocusealConnections(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const responseData = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'composeItApi',
					{
						method: 'GET',
						url: `${COMPOSEIT_API_BASE_URL}/integrations/connections`,
						headers: {
							Accept: 'application/json',
						},
					},
				);
				const rawConnections = Array.isArray(responseData)
					? responseData
					: (responseData as IDataObject)?.data;
				const connections = Array.isArray(rawConnections)
					? (rawConnections as DocusealConnection[])
					: [];
				return connections
					.filter(
						(connection) =>
							connection &&
							connection.type === 'docuseal' &&
							connection.id !== undefined &&
							connection.id !== null &&
							String(connection.id) !== '',
					)
					.map((connection) => ({
						name: String(connection.name || connection.id),
						value: String(connection.id),
					}));
			},
			async getResendConnections(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const responseData = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'composeItApi',
					{
						method: 'GET',
						url: `${COMPOSEIT_API_BASE_URL}/integrations/connections`,
						headers: {
							Accept: 'application/json',
						},
					},
				);
				const rawConnections = Array.isArray(responseData)
					? responseData
					: (responseData as IDataObject)?.data;
				const connections = Array.isArray(rawConnections)
					? (rawConnections as DocusealConnection[])
					: [];
				return connections
					.filter(
						(connection) =>
							connection &&
							connection.type === 'resend' &&
							connection.id !== undefined &&
							connection.id !== null &&
							String(connection.id) !== '',
					)
					.map((connection) => ({
						name: String(connection.name || connection.id),
						value: String(connection.id),
					}));
			},
		},
		resourceMapping: {
			async getTemplateFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
				const templateId = this.getCurrentNodeParameter('templateId') as string;
				if (!templateId) {
					return { fields: [] };
				}
				try {
					const template = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'composeItApi',
						{
							method: 'GET',
							url: `${COMPOSEIT_API_BASE_URL}/templates/${encodeURIComponent(templateId)}`,
							headers: {
								Accept: 'application/json',
							},
						},
					)) as IDataObject | null;
					const definition =
						template && typeof template === 'object'
							? (template.definition as IDataObject | undefined)
							: undefined;
					const dataSources =
						definition && typeof definition === 'object' && Array.isArray(definition.dataSources)
							? (definition.dataSources as DataSourceDefinition[])
							: [];
					if (!dataSources.length) {
						return { fields: [] };
					}
					const fields = parseDatasourcesToResourceMapperFields(dataSources);
					return { fields };
				} catch (error) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'template') {
					if (operation === 'update') {
						const templateId = this.getNodeParameter('templateId', i) as string;
						const name = this.getNodeParameter('name', i) as string;
						const description = this.getNodeParameter('description', i) as string;
						const isActive = this.getNodeParameter('isActive', i) as boolean;

						const body: IDataObject = {};
						if (name !== undefined && name !== '') body.name = name;
						if (description !== undefined && description !== '') body.description = description;
						if (isActive !== undefined) body.isActive = isActive;

						const responseData = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'composeItApi',
							{
								method: 'PATCH',
								url: `${COMPOSEIT_API_BASE_URL}/templates/${encodeURIComponent(templateId)}`,
								body,
								headers: {
									'Content-Type': 'application/json',
									Accept: 'application/json',
								},
							},
						);
						returnData.push({ json: responseData as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'generate') {
						const templateId = this.getNodeParameter('templateId', i) as string;
						const rawTemplateVersion = this.getNodeParameter('templateVersion', i);
						const formats = this.getNodeParameter('formats', i) as string[];
						const imageType = formats.includes('image')
							? (this.getNodeParameter('imageType', i) as string)
							: undefined;
						const isTest = this.getNodeParameter('isTest', i) as boolean;

						const inputMode = this.getNodeParameter('inputMode', i) as string;
						const isJsonInputMode = inputMode === 'json';
						const jsonData = isJsonInputMode
							? (this.getNodeParameter('jsonData', i) as IDataObject)
							: {};
						const data = !isJsonInputMode
							? ((this.getNodeParameter('dataFields', i) as IDataObject)?.value as IDataObject) ||
								{}
							: {};

						const options = this.getNodeParameter('options', i, {}) as IDataObject;

						let templateVersion: number | undefined;
						try {
							templateVersion = parseOptionalTemplateVersion(rawTemplateVersion);
						} catch (error) {
							throw new NodeOperationError(this.getNode(), (error as Error).message, {
								itemIndex: i,
							});
						}

						const expiresAt = normalizeOptionalString(options.expiresAt);
						const resendConnectionId = normalizeOptionalString(options.resendConnectionId);
						const docusealConnection = normalizeOptionalString(options.docusealConnection);

						const body: IDataObject = {
							templateId,
							formats,
							data: {
								integration: 'n8n',
								inputData: { inputMode, jsonData, ...data },
							},
						};
						if (templateVersion !== undefined) body.templateVersion = templateVersion;
						if (imageType) body.imageType = imageType;
						if (isTest !== undefined) body.isTest = isTest;
						if (expiresAt !== undefined) body.expiresAt = expiresAt;
						if (typeof options.sendEmail === 'boolean') {
							body.sendEmail = options.sendEmail;
						}
						if (resendConnectionId !== undefined) body.resendConnectionId = resendConnectionId;
						if (typeof options.sendForSignature === 'boolean') {
							body.sendForSignature = options.sendForSignature;
						}
						if (docusealConnection !== undefined) body.docusealConnection = docusealConnection;

						const responseData = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'composeItApi',
							{
								method: 'POST',
								url: `${COMPOSEIT_API_BASE_URL}/export`,
								body,
								headers: {
									'Content-Type': 'application/json',
									Accept: 'application/json',
								},
							},
						);
						returnData.push({ json: responseData as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'generatePlatform') {
						const platform = this.getNodeParameter('platform', i) as string;
						const templateId = this.getNodeParameter('templateId', i) as string;
						const recordId = this.getNodeParameter('recordId', i) as string;
						const formats = this.getNodeParameter('formats', i, []) as string[];
						const additionalFields = this.getNodeParameter(
							'additionalFields',
							i,
							{},
						) as IDataObject;

						let templateVersion: number | undefined;
						try {
							templateVersion = parseOptionalTemplateVersion(additionalFields.templateVersion);
						} catch (error) {
							throw new NodeOperationError(this.getNode(), (error as Error).message, {
								itemIndex: i,
							});
						}

						const baseId = normalizeOptionalString(additionalFields.baseId);
						const tableId = normalizeOptionalString(additionalFields.tableId);
						const attachmentField = normalizeOptionalString(additionalFields.attachmentField);
						const resendConnectionId = normalizeOptionalString(additionalFields.resendConnectionId);
						const docusealConnection = normalizeOptionalString(additionalFields.docusealConnection);

						const body: IDataObject = {
							templateId,
							recordId,
						};
						if (baseId !== undefined) body.baseId = baseId;
						if (tableId !== undefined) body.tableId = tableId;
						if (Array.isArray(formats) && formats.length > 0) body.formats = formats;
						if (templateVersion !== undefined) body.templateVersion = templateVersion;
						if (attachmentField !== undefined) body.attachmentField = attachmentField;
						if (typeof additionalFields.overwriteExisting === 'boolean') {
							body.overwriteExisting = additionalFields.overwriteExisting;
						}
						if (typeof additionalFields.isTest === 'boolean') {
							body.isTest = additionalFields.isTest;
						}
						if (typeof additionalFields.sendEmail === 'boolean') {
							body.sendEmail = additionalFields.sendEmail;
						}
						if (resendConnectionId !== undefined) body.resendConnectionId = resendConnectionId;
						if (typeof additionalFields.sendForSignature === 'boolean') {
							body.sendForSignature = additionalFields.sendForSignature;
						}
						if (docusealConnection !== undefined) body.docusealConnection = docusealConnection;

						const responseData = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'composeItApi',
							{
								method: 'POST',
								url: `${COMPOSEIT_API_BASE_URL}/export/${encodeURIComponent(platform)}`,
								body,
								headers: {
									'Content-Type': 'application/json',
									Accept: 'application/json',
								},
							},
						);
						returnData.push({ json: responseData as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'batchGenerate') {
						const templateId = this.getNodeParameter('templateId', i) as string;
						const formats = this.getNodeParameter('formats', i) as string[];
						const rawItems = this.getNodeParameter('items', i);
						const imageType =
							Array.isArray(formats) && formats.includes('image')
								? (this.getNodeParameter('imageType', i) as string)
								: undefined;
						const additionalFields = this.getNodeParameter(
							'additionalFields',
							i,
							{},
						) as IDataObject;

						if (!Array.isArray(formats) || formats.length === 0) {
							throw new NodeOperationError(
								this.getNode(),
								'At least one output format must be selected',
								{ itemIndex: i },
							);
						}

						let batchItems: IDataObject[];
						let templateVersion: number | undefined;
						try {
							batchItems = parseBatchItems(rawItems);
							templateVersion = parseOptionalTemplateVersion(additionalFields.templateVersion);
						} catch (error) {
							throw new NodeOperationError(this.getNode(), (error as Error).message, {
								itemIndex: i,
							});
						}

						const expiresAt = normalizeOptionalString(additionalFields.expiresAt);
						const resendConnectionId = normalizeOptionalString(additionalFields.resendConnectionId);
						const docusealConnection = normalizeOptionalString(additionalFields.docusealConnection);

						const body: IDataObject = {
							templateId,
							formats,
							items: batchItems,
						};
						if (templateVersion !== undefined) body.templateVersion = templateVersion;
						if (imageType) body.imageType = imageType;
						if (expiresAt !== undefined) body.expiresAt = expiresAt;
						if (typeof additionalFields.sendEmail === 'boolean') {
							body.sendEmail = additionalFields.sendEmail;
						}
						if (resendConnectionId !== undefined) body.resendConnectionId = resendConnectionId;
						if (typeof additionalFields.sendForSignature === 'boolean') {
							body.sendForSignature = additionalFields.sendForSignature;
						}
						if (docusealConnection !== undefined) body.docusealConnection = docusealConnection;

						const responseData = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'composeItApi',
							{
								method: 'POST',
								url: `${COMPOSEIT_API_BASE_URL}/export/batch`,
								body,
								headers: {
									'Content-Type': 'application/json',
									Accept: 'application/json',
								},
							},
						);
						returnData.push({ json: responseData as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'batchGeneratePlatform') {
						const platform = this.getNodeParameter('platform', i) as string;
						const templateId = this.getNodeParameter('templateId', i) as string;
						const rawRecordIds = this.getNodeParameter('recordIds', i);
						const formats = this.getNodeParameter('formats', i, []) as string[];
						const imageType =
							Array.isArray(formats) && formats.includes('image')
								? (this.getNodeParameter('imageType', i) as string)
								: undefined;
						const additionalFields = this.getNodeParameter(
							'additionalFields',
							i,
							{},
						) as IDataObject;

						let recordIds: string[];
						let templateVersion: number | undefined;
						try {
							recordIds = parseRecordIds(rawRecordIds);
							templateVersion = parseOptionalTemplateVersion(additionalFields.templateVersion);
						} catch (error) {
							throw new NodeOperationError(this.getNode(), (error as Error).message, {
								itemIndex: i,
							});
						}

						const baseId = normalizeOptionalString(additionalFields.baseId);
						const tableId = normalizeOptionalString(additionalFields.tableId);
						const attachmentField = normalizeOptionalString(additionalFields.attachmentField);
						const expiresAt = normalizeOptionalString(additionalFields.expiresAt);
						const resendConnectionId = normalizeOptionalString(additionalFields.resendConnectionId);
						const docusealConnection = normalizeOptionalString(additionalFields.docusealConnection);

						const body: IDataObject = {
							templateId,
							recordIds,
						};
						if (Array.isArray(formats) && formats.length > 0) body.formats = formats;
						if (baseId !== undefined) body.baseId = baseId;
						if (tableId !== undefined) body.tableId = tableId;
						if (templateVersion !== undefined) body.templateVersion = templateVersion;
						if (imageType) body.imageType = imageType;
						if (attachmentField !== undefined) body.attachmentField = attachmentField;
						if (typeof additionalFields.overwriteExisting === 'boolean') {
							body.overwriteExisting = additionalFields.overwriteExisting;
						}
						if (expiresAt !== undefined) body.expiresAt = expiresAt;
						if (typeof additionalFields.sendEmail === 'boolean') {
							body.sendEmail = additionalFields.sendEmail;
						}
						if (resendConnectionId !== undefined) body.resendConnectionId = resendConnectionId;
						if (typeof additionalFields.sendForSignature === 'boolean') {
							body.sendForSignature = additionalFields.sendForSignature;
						}
						if (docusealConnection !== undefined) body.docusealConnection = docusealConnection;

						const responseData = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'composeItApi',
							{
								method: 'POST',
								url: `${COMPOSEIT_API_BASE_URL}/export/batch/${encodeURIComponent(platform)}`,
								body,
								headers: {
									'Content-Type': 'application/json',
									Accept: 'application/json',
								},
							},
						);
						returnData.push({ json: responseData as IDataObject, pairedItem: { item: i } });
					}
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: (error as Error).message,
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
			}
		}
		return [returnData];
	}
}
