import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { NodeOperationError } = require('n8n-workflow');
const { ComposeItApi } = require('../dist/credentials/ComposeItApi.credentials.js');
const { ComposeIt } = require('../dist/nodes/ComposeIt/ComposeIt.node.js');
const {
	COMPOSEIT_API_BASE_URL,
	parseBatchItems,
	parseDatasourcesToResourceMapperFields,
	parseOptionalJsonObject,
	parseOptionalTemplateVersion,
	parseRecordIds,
} = require('../dist/nodes/ComposeIt/helpers/utils.js');

function createMockExecuteContext(params, { inputItems = [{ json: {} }], continueOnFail = false, response } = {}) {
	const calls = [];
	const node = { name: 'ComposeIt', type: 'n8n-nodes-composeit.composeIt', typeVersion: 1 };

	const ctx = {
		getInputData: () => inputItems,
		getNode: () => node,
		continueOnFail: () => continueOnFail,
		getNodeParameter: (name, _index, fallback) => {
			if (Object.prototype.hasOwnProperty.call(params, name)) {
				return params[name];
			}
			return fallback;
		},
		getCurrentNodeParameter: (name) => params[name],
		helpers: {
			httpRequestWithAuthentication: async function (credName, requestOptions) {
				calls.push({ credName, requestOptions });
				if (typeof response === 'function') {
					return response(credName, requestOptions);
				}
				return response ?? { ok: true };
			},
		},
	};

	return { ctx, calls };
}

describe('ComposeItApi credentials', () => {
	it('uses colon-syntax permissions and x-api-key header', () => {
		const creds = new ComposeItApi();
		const apiKeyField = creds.properties.find((p) => p.name === 'apiKey');
		assert.ok(apiKeyField);
		for (const scope of [
			'templates:read',
			'templates:write',
			'documents:read',
			'documents:write',
			'assets:read',
			'assets:write',
		]) {
			assert.match(apiKeyField.description, new RegExp(scope));
		}
		assert.equal(creds.authenticate.properties.headers['x-api-key'], '={{$credentials.apiKey}}');
		assert.equal(creds.authenticate.properties.headers['X-API-KEY'], undefined);
	});
});

describe('helper utilities', () => {
	it('parseDatasourcesToResourceMapperFields handles null and malformed entries safely', () => {
		assert.deepEqual(parseDatasourcesToResourceMapperFields([]), []);
		assert.deepEqual(parseDatasourcesToResourceMapperFields([null]), []);
		assert.deepEqual(
			parseDatasourcesToResourceMapperFields([
				{
					id: 'root',
					isRoot: true,
					schema: {
						id: { id: 'id', type: 'string' },
						broken: null,
						noId: { type: 'string' },
						name: { id: 'name', type: 'string' },
						amount: { id: 'amount', type: 'number' },
						paid: { id: 'paid', type: 'boolean' },
						issuedAt: { id: 'issuedAt', type: 'date' },
						meta: { id: 'meta', type: 'json' },
						customer: { id: 'customer', type: 'relation', target: 'cust' },
					},
				},
				{
					id: 'cust',
					schema: {
						email: { id: 'email', type: 'string' },
					},
				},
			]),
			[
				{ id: 'name', displayName: 'name', required: false, display: true, defaultMatch: false, type: 'string' },
				{ id: 'amount', displayName: 'amount', required: false, display: true, defaultMatch: false, type: 'number' },
				{ id: 'paid', displayName: 'paid', required: false, display: true, defaultMatch: false, type: 'boolean' },
				{ id: 'issuedAt', displayName: 'issuedAt', required: false, display: true, defaultMatch: false, type: 'dateTime' },
				{ id: 'meta', displayName: 'meta', required: false, display: true, defaultMatch: false, type: 'object' },
				{ id: 'customer_email', displayName: 'customer.email', required: false, display: true, defaultMatch: false, type: 'string' },
			],
		);
	});

	it('parseOptionalTemplateVersion parses positive numbers and rejects invalid values', () => {
		assert.equal(parseOptionalTemplateVersion(undefined), undefined);
		assert.equal(parseOptionalTemplateVersion(null), undefined);
		assert.equal(parseOptionalTemplateVersion(''), undefined);
		assert.equal(parseOptionalTemplateVersion('   '), undefined);
		assert.equal(parseOptionalTemplateVersion(2), 2);
		assert.equal(parseOptionalTemplateVersion(' 3 '), 3);
		assert.throws(() => parseOptionalTemplateVersion(0), /positive number/);
		assert.throws(() => parseOptionalTemplateVersion(-1), /positive number/);
		assert.throws(() => parseOptionalTemplateVersion('abc'), /positive number/);
	});

	it('parseOptionalJsonObject parses objects, omits empty, and rejects invalid JSON/arrays', () => {
		assert.equal(parseOptionalJsonObject(undefined, 'DocuSeal Settings'), undefined);
		assert.equal(parseOptionalJsonObject('', 'DocuSeal Settings'), undefined);
		assert.equal(parseOptionalJsonObject('{}', 'DocuSeal Settings'), undefined);
		assert.equal(parseOptionalJsonObject({}, 'DocuSeal Settings'), undefined);
		assert.deepEqual(
			parseOptionalJsonObject('{"order":"preserved"}', 'DocuSeal Settings'),
			{ order: 'preserved' },
		);
		assert.deepEqual(
			parseOptionalJsonObject({ order: 'random' }, 'DocuSeal Settings'),
			{ order: 'random' },
		);
		assert.throws(() => parseOptionalJsonObject('{bad', 'DocuSeal Settings'), /valid JSON/);
		assert.throws(() => parseOptionalJsonObject('[1,2]', 'DocuSeal Settings'), /JSON object/);
		assert.throws(() => parseOptionalJsonObject('"str"', 'DocuSeal Settings'), /JSON object/);
	});

	it('parseBatchItems requires a non-empty array of objects', () => {
		assert.deepEqual(parseBatchItems('[{"data":{"name":"A"}}]'), [{ data: { name: 'A' } }]);
		assert.deepEqual(parseBatchItems([{ data: { name: 'B' } }]), [{ data: { name: 'B' } }]);
		assert.throws(() => parseBatchItems(''), /non-empty JSON array/);
		assert.throws(() => parseBatchItems('[]'), /non-empty JSON array/);
		assert.throws(() => parseBatchItems('{}'), /non-empty JSON array/);
		assert.throws(() => parseBatchItems('["not-an-object"]'), /must be a JSON object/);
		assert.throws(() => parseBatchItems('[null]'), /must be a JSON object/);
		assert.throws(() => parseBatchItems('{invalid'), /valid JSON/);
	});

	it('parseRecordIds accepts arrays, JSON arrays, and comma-separated strings', () => {
		assert.deepEqual(parseRecordIds([' rec1 ', '', 'rec2']), ['rec1', 'rec2']);
		assert.deepEqual(parseRecordIds(' rec1, , rec2 ,rec3 '), ['rec1', 'rec2', 'rec3']);
		assert.deepEqual(parseRecordIds('["recA", " ", "recB"]'), ['recA', 'recB']);
		assert.throws(() => parseRecordIds(''), /at least one non-empty/);
		assert.throws(() => parseRecordIds(' , , '), /at least one non-empty/);
		assert.throws(() => parseRecordIds([]), /at least one non-empty/);
		assert.throws(() => parseRecordIds('["a",'), /valid JSON/);
	});
});

describe('ComposeIt methods', () => {
	const node = new ComposeIt();

	it('getTemplates handles both wrapped and array responses', async () => {
		const { ctx: ctx1, calls: calls1 } = createMockExecuteContext(
			{},
			{ response: { data: [{ id: 'tpl_1', name: 'Invoice' }] } },
		);
		const res1 = await node.methods.loadOptions.getTemplates.call(ctx1);
		assert.deepEqual(res1, [{ name: 'Invoice', value: 'tpl_1' }]);
		assert.equal(calls1[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/templates`);

		const { ctx: ctx2 } = createMockExecuteContext(
			{},
			{ response: [{ id: 'tpl_2', name: 'Receipt' }, { id: '' }] },
		);
		const res2 = await node.methods.loadOptions.getTemplates.call(ctx2);
		assert.deepEqual(res2, [{ name: 'Receipt', value: 'tpl_2' }]);
	});

	it('getDocusealConnections filters strictly to type === "docuseal"', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{},
			{
				response: [
					{ id: 'conn_1', name: 'DocuSeal Prod', type: 'docuseal' },
					{ id: 'conn_2', name: 'Airtable Main', type: 'airtable' },
					{ id: 'conn_3', type: 'docuseal' },
					{ id: '', name: 'Empty ID', type: 'docuseal' },
				],
			},
		);
		const res = await node.methods.loadOptions.getDocusealConnections.call(ctx);
		assert.deepEqual(res, [
			{ name: 'DocuSeal Prod', value: 'conn_1' },
			{ name: 'conn_3', value: 'conn_3' },
		]);
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/integrations/connections`);
	});

	it('getResendConnections filters strictly to type === "resend"', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{},
			{
				response: [
					{ id: 'res_1', name: 'Resend Main', type: 'resend' },
					{ id: 'conn_1', name: 'DocuSeal Prod', type: 'docuseal' },
					{ id: 'res_2', type: 'resend' },
					{ id: '', name: 'Empty ID', type: 'resend' },
				],
			},
		);
		const res = await node.methods.loadOptions.getResendConnections.call(ctx);
		assert.deepEqual(res, [
			{ name: 'Resend Main', value: 'res_1' },
			{ name: 'res_2', value: 'res_2' },
		]);
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/integrations/connections`);
	});

	it('getTemplateFields handles missing definition and encodes templateId', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{ templateId: 'tpl/with space' },
			{ response: { id: 'tpl', definition: null } },
		);
		const res = await node.methods.resourceMapping.getTemplateFields.call(ctx);
		assert.deepEqual(res, { fields: [] });
		assert.equal(
			calls[0].requestOptions.url,
			`${COMPOSEIT_API_BASE_URL}/templates/${encodeURIComponent('tpl/with space')}`,
		);
	});
});

describe('ComposeIt execute', () => {
	const node = new ComposeIt();

	it('template -> update encodes templateId and sends only provided fields', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'update',
				templateId: 'tpl/1',
				name: 'Updated Invoice',
				description: '',
				isActive: true,
			},
			{ response: { id: 'tpl/1', name: 'Updated Invoice', isActive: true } },
		);
		const [result] = await node.execute.call(ctx);
		assert.equal(calls[0].requestOptions.method, 'PATCH');
		assert.equal(
			calls[0].requestOptions.url,
			`${COMPOSEIT_API_BASE_URL}/templates/${encodeURIComponent('tpl/1')}`,
		);
		assert.deepEqual(calls[0].requestOptions.body, { name: 'Updated Invoice', isActive: true });
		assert.deepEqual(result[0].json, { id: 'tpl/1', name: 'Updated Invoice', isActive: true });
	});

	it('template -> generate preserves data mapping, parses templateVersion as number, omits empty options', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'generate',
				templateId: 'tpl_1',
				templateVersion: '4',
				formats: ['pdf', 'image'],
				imageType: 'png',
				isTest: true,
				inputMode: 'form',
				dataFields: { value: { customer: 'Acme' } },
				options: {},
			},
			{ response: { pdf: 'https://example.com/a.pdf' } },
		);
		await node.execute.call(ctx);
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/export`);
		assert.deepEqual(calls[0].requestOptions.body, {
			templateId: 'tpl_1',
			formats: ['pdf', 'image'],
			templateVersion: 4,
			imageType: 'png',
			isTest: true,
			data: {
				integration: 'n8n',
				inputData: {
					inputMode: 'form',
					jsonData: {},
					customer: 'Acme',
				},
			},
		});
		assert.equal('expiresAt' in calls[0].requestOptions.body, false);
		assert.equal('sendEmail' in calls[0].requestOptions.body, false);
		assert.equal('resendConnectionId' in calls[0].requestOptions.body, false);
		assert.equal('sendForSignature' in calls[0].requestOptions.body, false);
		assert.equal('docusealConnection' in calls[0].requestOptions.body, false);
	});

	it('template -> generate includes expiresAt, Resend, and DocuSeal fields when provided', async () => {
		const { ctx, calls } = createMockExecuteContext({
			resource: 'template',
			operation: 'generate',
			templateId: 'tpl_1',
			templateVersion: '',
			formats: ['pdf'],
			isTest: false,
			inputMode: 'json',
			jsonData: { invoiceNo: 'INV-1' },
			options: {
				expiresAt: '2026-09-01T00:00:00.000Z',
				sendEmail: true,
				resendConnectionId: 'res_1',
				sendForSignature: true,
				docusealConnection: 'conn_1',
			},
		});
		await node.execute.call(ctx);
		assert.deepEqual(calls[0].requestOptions.body, {
			templateId: 'tpl_1',
			formats: ['pdf'],
			isTest: false,
			data: {
				integration: 'n8n',
				inputData: {
					inputMode: 'json',
					jsonData: { invoiceNo: 'INV-1' },
				},
			},
			expiresAt: '2026-09-01T00:00:00.000Z',
			sendEmail: true,
			resendConnectionId: 'res_1',
			sendForSignature: true,
			docusealConnection: 'conn_1',
		});
	});

	it('template -> generatePlatform posts to /export/:platform', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'generatePlatform',
				platform: 'airtable',
				templateId: 'tpl_1',
				recordId: 'rec_1',
				formats: ['pdf'],
				additionalFields: {
					baseId: 'app_1',
					tableId: 'tbl_1',
					templateVersion: 2,
					attachmentField: 'PDF Output',
					overwriteExisting: true,
					isTest: false,
					sendEmail: true,
					resendConnectionId: 'res_1',
					sendForSignature: true,
					docusealConnection: 'conn_ds',
				},
			},
			{ response: { pdf: 'https://example.com/p.pdf' } },
		);
		await node.execute.call(ctx);
		assert.equal(calls[0].requestOptions.method, 'POST');
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/export/airtable`);
		assert.deepEqual(calls[0].requestOptions.body, {
			templateId: 'tpl_1',
			tableId: 'tbl_1',
			recordId: 'rec_1',
			baseId: 'app_1',
			formats: ['pdf'],
			templateVersion: 2,
			attachmentField: 'PDF Output',
			overwriteExisting: true,
			isTest: false,
			sendEmail: true,
			resendConnectionId: 'res_1',
			sendForSignature: true,
			docusealConnection: 'conn_ds',
		});

		const { ctx: minCtx, calls: minCalls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'generatePlatform',
				platform: 'airtable',
				templateId: 'tpl_1',
				recordId: 'rec_1',
				formats: [],
				additionalFields: {},
			},
			{ response: { pdf: 'https://example.com/p.pdf' } },
		);
		await node.execute.call(minCtx);
		assert.deepEqual(minCalls[0].requestOptions.body, {
			templateId: 'tpl_1',
			recordId: 'rec_1',
		});
		assert.equal('baseId' in minCalls[0].requestOptions.body, false);
		assert.equal('tableId' in minCalls[0].requestOptions.body, false);
		assert.equal('formats' in minCalls[0].requestOptions.body, false);
		assert.equal('sendEmail' in minCalls[0].requestOptions.body, false);
		assert.equal('resendConnectionId' in minCalls[0].requestOptions.body, false);
	});

	it('template -> batchGenerate validates items and posts to /export/batch', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'batchGenerate',
				templateId: 'tpl_1',
				formats: ['pdf', 'image'],
				imageType: 'jpg',
				items: JSON.stringify([{ data: { name: 'One' } }, { data: { name: 'Two' } }]),
				additionalFields: {
					templateVersion: 3,
					expiresAt: '2026-09-01T00:00:00.000Z',
					sendEmail: true,
					resendConnectionId: 'res_1',
					sendForSignature: true,
					docusealConnection: 'conn_ds',
				},
			},
			{ response: { batchId: 'b_1', totalCount: 2, status: 'queued', documents: [] } },
		);
		const [result] = await node.execute.call(ctx);
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/export/batch`);
		assert.deepEqual(calls[0].requestOptions.body, {
			templateId: 'tpl_1',
			formats: ['pdf', 'image'],
			items: [{ data: { name: 'One' } }, { data: { name: 'Two' } }],
			templateVersion: 3,
			imageType: 'jpg',
			expiresAt: '2026-09-01T00:00:00.000Z',
			sendEmail: true,
			resendConnectionId: 'res_1',
			sendForSignature: true,
			docusealConnection: 'conn_ds',
		});
		assert.equal(result[0].json.batchId, 'b_1');

		const { ctx: badCtx } = createMockExecuteContext({
			resource: 'template',
			operation: 'batchGenerate',
			templateId: 'tpl_1',
			formats: ['pdf'],
			items: '[]',
			additionalFields: {},
		});
		await assert.rejects(() => node.execute.call(badCtx), NodeOperationError);
	});

	it('template -> batchGeneratePlatform parses recordIds and posts to /export/batch/:platform', async () => {
		const { ctx, calls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'batchGeneratePlatform',
				platform: 'nocodb',
				templateId: 'tpl_1',
				recordIds: 'rec1, rec2, , rec3',
				formats: ['pdf'],
				additionalFields: {
					baseId: 'base_1',
					tableId: 'tbl_1',
					attachmentField: 'File',
					overwriteExisting: false,
					sendEmail: true,
					resendConnectionId: 'res_1',
				},
			},
			{ response: { batchId: 'b_2', totalCount: 3, status: 'queued', documents: [] } },
		);
		await node.execute.call(ctx);
		assert.equal(calls[0].requestOptions.url, `${COMPOSEIT_API_BASE_URL}/export/batch/nocodb`);
		assert.deepEqual(calls[0].requestOptions.body, {
			templateId: 'tpl_1',
			recordIds: ['rec1', 'rec2', 'rec3'],
			formats: ['pdf'],
			baseId: 'base_1',
			tableId: 'tbl_1',
			attachmentField: 'File',
			overwriteExisting: false,
			sendEmail: true,
			resendConnectionId: 'res_1',
		});

		const { ctx: minCtx, calls: minCalls } = createMockExecuteContext(
			{
				resource: 'template',
				operation: 'batchGeneratePlatform',
				platform: 'nocodb',
				templateId: 'tpl_1',
				recordIds: ['rec1', 'rec2'],
				formats: [],
				additionalFields: {},
			},
			{ response: { batchId: 'b_3', totalCount: 2, status: 'queued', documents: [] } },
		);
		await node.execute.call(minCtx);
		assert.deepEqual(minCalls[0].requestOptions.body, {
			templateId: 'tpl_1',
			recordIds: ['rec1', 'rec2'],
		});
		assert.equal('formats' in minCalls[0].requestOptions.body, false);
		assert.equal('sendEmail' in minCalls[0].requestOptions.body, false);
		assert.equal('resendConnectionId' in minCalls[0].requestOptions.body, false);

		const { ctx: badCtx } = createMockExecuteContext({
			resource: 'template',
			operation: 'batchGeneratePlatform',
			platform: 'nocodb',
			templateId: 'tpl_1',
			recordIds: ' , ',
			formats: ['pdf'],
			additionalFields: {},
		});
		await assert.rejects(() => node.execute.call(badCtx), NodeOperationError);
	});
});
