import { ExternalRef } from '@beverts312/backstage-plugin-cloud-resources-import';

/** The last segment of a path or URL. */
export const lastSegment = (path?: string) => path?.split('/').pop() ?? '';

/** `us-central1-a` → `us-central1`. Regions and multi-regions are unchanged. */
export const regionOf = (location?: string): string | undefined => {
  const value = location?.toLowerCase();
  if (!value || value === 'global') return undefined;
  return value.replace(/^([a-z]+-[a-z]+\d+)-[a-z]$/, '$1');
};

/**
 * Makes ids from the several ways Google writes the name of one resource.
 *
 * An id is the full resource name without its leading slashes, such as
 * `compute.googleapis.com/projects/my-app/global/networks/default`. Some APIs
 * put the project's number in names and others its id, so numbers become ids.
 */
export class ResourceIds {
  /** @param projectIds - project ids by project number */
  constructor(private readonly projectIds: ReadonlyMap<string, string>) {}

  /** The project id for a project id or number. */
  project(idOrNumber: string): string {
    return this.projectIds.get(idOrNumber) ?? idOrNumber;
  }

  /** The id of the project in a resource name. */
  projectOf(name: string): string | undefined {
    const match = /(?:^|\/)projects\/([^/]+)/.exec(name);
    return match ? this.project(match[1]) : undefined;
  }

  /** From a full resource name, `//<service>/<path>`. */
  fromFullName(name: string): string {
    return name
      .replace(/^\/\//, '')
      .replace(
        /\/projects\/([^/]+)/,
        (_, id) => `/projects/${this.project(id)}`,
      );
  }

  /** From `projects/…`, the name relative to a service. */
  relative(service: string, path?: string): ExternalRef | undefined {
    if (!path?.startsWith('projects/')) return undefined;
    return { externalId: this.fromFullName(`//${service}/${path}`) };
  }

  /** From a Compute Engine URL, or a path starting at `projects/`. */
  compute(url?: string): ExternalRef | undefined {
    const match = url && /(?:^|\/)(projects\/.+)$/.exec(url);
    return match
      ? this.relative('compute.googleapis.com', match[1])
      : undefined;
  }

  /** From a key's name, with or without a version. */
  key(name?: string): ExternalRef | undefined {
    return this.relative(
      'cloudkms.googleapis.com',
      name?.replace(/\/cryptoKeyVersions\/[^/]+$/, ''),
    );
  }
}
