export interface PropertyDefinition {
	id: string;
	type: string;
	target?: string;
	isMany?: boolean;
}

export interface DataSourceDefinition {
	id: string;
	isRoot?: boolean;
	schema?: Record<string, PropertyDefinition>;
}

export type ComposeItPlatform = 'airtable' | 'baserow' | 'nocodb' | 'fibery';

export interface DocusealConnection {
	id: string;
	name?: string;
	type: string;
}
