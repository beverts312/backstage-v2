import { CloudResourceType } from '@beverts312/backstage-plugin-cloud-resources-common';
import { SourceConfig } from './config';

/**
 * A pointer to another resource by its vendor id. The importer turns it into
 * an entity reference once every resource has a name, so providers never need
 * to know entity names.
 *
 * @public
 */
export interface ExternalRef {
  /** Defaults to the vendor of the resource that holds the reference. */
  vendor?: string;
  externalId: string;
}

/**
 * The spec fields that hold references: a single reference, or a list.
 *
 * @public
 */
export type DiscoveredReferences = Record<string, ExternalRef | ExternalRef[]>;

/**
 * One resource, as a provider found it.
 *
 * @public
 */
export interface DiscoveredResource {
  /** The `spec.vendor` value, e.g. `aws`. */
  vendor: string;
  type: CloudResourceType;
  /** The vendor's own id, e.g. an ARN. Identifies the resource across runs. */
  externalId: string;
  /** The resource's name in the vendor, used to build its entity name. */
  name: string;
  /**
   * A short name for the account the resource lives in, e.g. an AWS account
   * alias or a Google project id. Prefixes the entity name. Leave it out for
   * accounts themselves, whose names are prefixed with the vendor.
   */
  accountAlias?: string;
  /** The account the resource lives in, written to `spec.account`. */
  account?: ExternalRef;
  region?: string;
  /** Other spec fields that come from the vendor, e.g. `engine`. */
  spec?: Record<string, unknown>;
  /** Spec fields that point at other resources, e.g. `network`. */
  references?: DiscoveredReferences;
  /** The resource's tags or labels, for owner mapping and excludes. */
  tags?: Record<string, string>;
}

/**
 * One account and region (or the vendor's equivalent) that a source scans. A
 * scope that fails is reported, and the importer deletes nothing in it.
 *
 * @public
 */
export interface DiscoveryScope {
  /** Stable id, e.g. `123456789012/us-east-1`. */
  id: string;
  /** For messages, e.g. `aws-prod (us-east-1)`. */
  description?: string;
}

/**
 * A scope that could not be scanned.
 *
 * @public
 */
export interface ScopeFailure {
  scope: DiscoveryScope;
  error: Error;
}

/**
 * Logging the importer passes to providers. Compatible with Backstage's
 * `LoggerService` and with `console`.
 *
 * @public
 */
export interface ImportLogger {
  info(message: string): void;
  warn(message: string): void;
  debug?(message: string): void;
}

/**
 * What a provider gets for one discovery run.
 *
 * @public
 */
export interface DiscoveryContext {
  logger: ImportLogger;
  signal?: AbortSignal;
  /**
   * The types to discover: the source's `types`, or every type of the
   * provider that isn't opt-in. Resources of other types are dropped, so
   * this is for skipping API calls, not for correctness.
   */
  types: CloudResourceType[];
}

/**
 * Discovers the resources of one vendor. Providers live in their own
 * packages, so the core stays free of cloud SDKs.
 *
 * @public
 */
export interface CloudProvider {
  /** The `vendor` value of the sources this provider handles. */
  vendor: string;
  /** The types this provider can discover, and which fields it owns. */
  mappings: ResourceMapping[];
  /**
   * The scopes the source covers. Called before `discover`, so a scope that
   * yields nothing is told apart from one that was never scanned.
   */
  scopes(
    source: SourceConfig,
    ctx: DiscoveryContext,
  ): Promise<DiscoveryScope[]>;
  /** Discover the resources in one scope. Throw if the scope fails. */
  discover(
    source: SourceConfig,
    scope: DiscoveryScope,
    ctx: DiscoveryContext,
  ): AsyncIterable<DiscoveredResource>;
}

/**
 * Which fields of a vendor's resource type the importer owns. On a re-import
 * the importer sets or removes these fields and leaves every other field as
 * people wrote it.
 *
 * @public
 */
export interface ResourceMapping {
  vendor: string;
  type: CloudResourceType;
  /** Spec fields beyond the ones every imported resource has. */
  managedFields: string[];
  /** Imported only when the source lists the type in `types`. */
  optIn?: boolean;
}
