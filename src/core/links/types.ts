export type LinkRelation = 'references' | 'supports' | 'part_of' | 'about_person' | 'inspired_by';

export interface Reference {
  targetPlugin: string;
  targetId: string;
  label: string;
  uri?: string;
  relation?: LinkRelation;
  snippet?: string;
}

export function entityUri(
  spaceRoot: string,
  pluginId: string,
  entityType: string,
  id: string,
): string {
  return `trifena://${spaceRoot}/${pluginId}/${entityType}/${id}`;
}

export function parseEntityUri(
  uri: string,
): { spaceRoot: string; pluginId: string; entityType: string; id: string } | null {
  const match = /^trifena:\/\/((?:users|circles)\/[^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(uri);
  if (!match) return null;
  return {
    spaceRoot: match[1] ?? '',
    pluginId: match[2] ?? '',
    entityType: match[3] ?? '',
    id: match[4] ?? '',
  };
}
