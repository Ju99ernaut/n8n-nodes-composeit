import type { FieldType, IDataObject, ResourceMapperField } from 'n8n-workflow';
import type { DataSourceDefinition } from './interfaces';

export const COMPOSEIT_API_BASE_URL = 'https://app.composeit.app/api';

export function parseDatasourcesToResourceMapperFields(
	dataSources: DataSourceDefinition[],
): ResourceMapperField[] {
	if (!Array.isArray(dataSources) || dataSources.length === 0) {
		return [];
	}

	const rootSource = dataSources.find((source) => source?.isRoot === true) || dataSources[0];
	if (!rootSource) {
		return [];
	}

	const fields: ResourceMapperField[] = [];

	const parseSource = (
		currentSource: DataSourceDefinition,
		prefix = '',
		prefixLabel = '',
		visited = new Set<string>(),
		depth = 0,
	) => {
		if (!currentSource || !currentSource.schema || typeof currentSource.schema !== 'object') {
			return;
		}

		if (visited.has(currentSource.id)) {
			return;
		}
		const newVisited = new Set(visited);
		newVisited.add(currentSource.id);

		for (const [key, property] of Object.entries(currentSource.schema)) {
			if (key === 'id' || !property || !property.id) {
				continue;
			}

			const fieldPath = prefix ? `${prefix}_${property.id}` : property.id;
			const displayName = prefixLabel ? `${prefixLabel}.${key}` : key;

			if (property.type === 'relation') {
				if (depth >= 1) {
					fields.push({
						id: fieldPath,
						displayName: `${displayName} (Nested Data)`,
						required: false,
						display: true,
						defaultMatch: false,
						type: 'object',
					});
					continue;
				}
				const targetSource = dataSources.find((src) => src?.id === property.target);
				if (targetSource) {
					if (property.isMany) {
						fields.push({
							id: fieldPath,
							displayName: `${displayName} (Array of Objects)`,
							required: false,
							display: true,
							defaultMatch: false,
							type: 'array',
						});
					} else {
						parseSource(targetSource, fieldPath, displayName, newVisited, depth + 1);
					}
				}
			} else {
				let fieldType: FieldType = 'string';
				if (property.type === 'number') {
					fieldType = 'number';
				} else if (property.type === 'boolean') {
					fieldType = 'boolean';
				} else if (property.type === 'date') {
					fieldType = 'dateTime';
				} else if (property.type === 'json') {
					fieldType = 'object';
				}

				fields.push({
					id: fieldPath,
					displayName,
					required: false,
					display: true,
					defaultMatch: false,
					type: fieldType,
				});
			}
		}
	};

	parseSource(rootSource);
	return fields;
}

export function normalizeOptionalString(value: unknown): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

export function parseOptionalTemplateVersion(value: unknown): number | undefined {
	if (value === undefined || value === null) {
		return undefined;
	}

	if (typeof value === 'number') {
		if (!Number.isFinite(value) || value <= 0) {
			throw new Error('Template Version must be a positive number');
		}
		return value;
	}

	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed === '') {
			return undefined;
		}
		const parsed = Number(trimmed);
		if (!Number.isFinite(parsed) || parsed <= 0) {
			throw new Error('Template Version must be a positive number');
		}
		return parsed;
	}

	throw new Error('Template Version must be a positive number');
}

export function parseOptionalJsonObject(
	value: unknown,
	fieldName: string,
): IDataObject | undefined {
	if (value === undefined || value === null) {
		return undefined;
	}

	let parsed: unknown = value;
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed === '') {
			return undefined;
		}
		let parseError: string | undefined;
		try {
			parsed = JSON.parse(trimmed);
		} catch (error) {
			parseError = `${fieldName} must be valid JSON: ${(error as Error).message}`;
		}
		if (parseError) {
			throw new Error(parseError);
		}
	}

	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error(`${fieldName} must be a JSON object`);
	}

	const obj = parsed as IDataObject;
	return Object.keys(obj).length > 0 ? obj : undefined;
}

export function parseBatchItems(value: unknown): IDataObject[] {
	let parsed: unknown = value;

	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed === '') {
			throw new Error('Items must be a non-empty JSON array');
		}
		let parseError: string | undefined;
		try {
			parsed = JSON.parse(trimmed);
		} catch (error) {
			parseError = `Items must be valid JSON: ${(error as Error).message}`;
		}
		if (parseError) {
			throw new Error(parseError);
		}
	}

	if (!Array.isArray(parsed) || parsed.length === 0) {
		throw new Error('Items must be a non-empty JSON array');
	}

	for (let idx = 0; idx < parsed.length; idx++) {
		const entry = parsed[idx];
		if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
			throw new Error(`Items entry at index ${idx} must be a JSON object`);
		}
	}

	return parsed as IDataObject[];
}

export function parseRecordIds(value: unknown): string[] {
	let rawEntries: unknown[];

	if (Array.isArray(value)) {
		rawEntries = value;
	} else if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed === '') {
			throw new Error('Record IDs must contain at least one non-empty record ID');
		}
		if (trimmed.startsWith('[')) {
			let parsed: unknown;
			let parseError: string | undefined;
			try {
				parsed = JSON.parse(trimmed);
			} catch (error) {
				parseError = `Record IDs must be valid JSON array or comma-separated string: ${(error as Error).message}`;
			}
			if (parseError) {
				throw new Error(parseError);
			}
			if (!Array.isArray(parsed)) {
				throw new Error('Record IDs JSON must be an array');
			}
			rawEntries = parsed;
		} else {
			rawEntries = trimmed.split(',');
		}
	} else {
		throw new Error('Record IDs must be a string array or comma-separated string');
	}

	const recordIds = rawEntries
		.map((entry) => (entry === undefined || entry === null ? '' : String(entry).trim()))
		.filter((entry) => entry.length > 0);

	if (recordIds.length === 0) {
		throw new Error('Record IDs must contain at least one non-empty record ID');
	}

	return recordIds;
}
