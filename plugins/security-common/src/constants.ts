/** The ID of the Security plugin. @public */
export const SECURITY_PLUGIN_ID = 'security';

/**
 * The permission resource type for a catalog entity and everything that is
 * recorded about it: its findings, CVEs and exemptions. The resource ref is
 * the entity ref.
 *
 * @public
 */
export const SECURITY_ENTITY_RESOURCE_TYPE = 'security-entity';

/**
 * The kinds of catalog entities that policies and findings can be about.
 *
 * @public
 */
export const SECURITY_ENTITY_KINDS = [
  'Component',
  'System',
  'API',
  'Resource',
] as const;
