import {
  parseEntityRef,
  stringifyEntityRef,
  Entity,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  evaluateFilterPredicate,
  FilterPredicate,
  readOptionalFilterPredicateFromConfig,
} from '@backstage/filter-predicates';
import { MediaAssetType } from '@beverts312/backstage-plugin-media-common';
import { MediaStoreSettings } from '@beverts312/backstage-plugin-media-node';

/** A workflow that people can run on assets. */
export interface MediaWorkflow {
  id: string;
  title: string;
  description?: string;
  namespace: string;
  taskQueue: string;
  workflowType: string;
  /** Whether it runs on imported assets by itself, if their storage location doesn't say. */
  isAutomatic: boolean;
  /** Entity refs of users and groups. Undefined for every editor of the asset. */
  allow?: string[];
  /** The asset has to match all of them. */
  filters: FilterPredicate[];
  /** Whether it is of no use if Backstage can't change the YAML of the asset. */
  needsYaml: boolean;
  /** For those that are built in: the types of assets that they can work with. */
  types?: MediaAssetType[];
}

const KEYS = [
  'enabled',
  'automatic',
  'title',
  'description',
  'namespace',
  'taskQueue',
  'workflowType',
  'allow',
  'filter',
];

/** Those that the worker in `temporal/media-worker` can work with. */
const hasSource = (types: MediaAssetType[]): FilterPredicate => ({
  $all: [
    { 'spec.type': { $in: types } },
    {
      'spec.files': {
        $contains: {
          $all: [
            { role: { $in: ['original', 'mezzanine'] } },
            // It can refer to other files.
            { $not: { mimeType: 'image/svg+xml' } },
          ],
        },
      },
    },
  ],
});

type BuiltIn = Pick<MediaWorkflow, 'title' | 'description' | 'workflowType'> & {
  types: MediaAssetType[];
};

const BUILT_IN: Record<string, BuiltIn> = {
  proxy: {
    title: 'Generate proxy',
    description: 'Makes a smaller copy that browsers can show or play.',
    workflowType: 'generateProxyWorkflow',
    types: ['image', 'video'],
  },
  thumbnail: {
    title: 'Generate thumbnail',
    description: 'Makes the small picture that lists of assets show.',
    workflowType: 'generateThumbnailWorkflow',
    types: ['image', 'video'],
  },
  metadata: {
    title: 'Extract metadata',
    description: 'Reads the size, length, camera, location and so on.',
    workflowType: 'extractMetadataWorkflow',
    types: ['image', 'video', 'audio'],
  },
};

function readAllow(config: Config, path: string): string[] | undefined {
  const allow = config.getOptionalStringArray('allow');
  if (allow && !allow.length) {
    // It could be taken for "nobody" or "everyone".
    throw new InputError(
      `Invalid config at ${path}.allow: Must not be empty. Leave it out to allow every editor, or set enabled: false`,
    );
  }
  return allow?.map(value => {
    try {
      const ref = parseEntityRef(value, { defaultNamespace: 'default' });
      if (['user', 'group'].includes(ref.kind.toLowerCase())) {
        return stringifyEntityRef(ref);
      }
    } catch {
      // The same as another kind.
    }
    throw new InputError(
      `Invalid config at ${path}.allow: '${value}' must be a user or group, such as group:default/admins`,
    );
  });
}

/** Reads `media.workflows`, with those that are built in. Throws if it is wrong. */
export function readWorkflows(config: Config): MediaWorkflow[] {
  const settings = config.getOptionalConfig('media.workflows');
  const ids = new Set([...Object.keys(BUILT_IN), ...(settings?.keys() ?? [])]);
  return [...ids].flatMap(id => {
    const path = `media.workflows.${id}`;
    const own = settings?.getOptionalConfig(id);
    const builtIn = Object.hasOwn(BUILT_IN, id) ? BUILT_IN[id] : undefined;
    if (!/^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(id)) {
      throw new InputError(
        `Invalid config at ${path}: the ID must start with a letter, and have only letters, digits and dashes`,
      );
    }
    const unknown = own?.keys().find(key => !KEYS.includes(key));
    if (unknown) {
      throw new InputError(
        `Invalid config at ${path}: '${unknown}' is not one of ${KEYS.join(
          ', ',
        )}`,
      );
    }
    // Before the next line, so that a mistake never waits until it is turned on.
    const isAutomatic = own?.getOptionalBoolean('automatic') ?? false;
    if (own?.getOptionalBoolean('enabled') === false) {
      return [];
    }
    const read = (key: string, fallback?: string) => {
      const value = own?.getOptionalString(key) ?? fallback;
      if (value === undefined) {
        throw new InputError(`Missing required config value at ${path}.${key}`);
      }
      return value;
    };
    let filter: FilterPredicate | undefined;
    try {
      filter =
        own && readOptionalFilterPredicateFromConfig(own, { key: 'filter' });
    } catch (error) {
      throw new InputError(
        `Invalid config at ${path}.filter: ${(error as Error).message}`,
      );
    }
    return [
      {
        id,
        title: read('title', builtIn?.title),
        description:
          own?.getOptionalString('description') ?? builtIn?.description,
        namespace: read('namespace', 'default'),
        taskQueue: read('taskQueue', builtIn && 'media'),
        workflowType: read('workflowType', builtIn?.workflowType),
        isAutomatic,
        allow: own && readAllow(own, path),
        filters: [builtIn && hasSource(builtIn.types), filter].filter(
          f => f !== undefined,
        ),
        needsYaml: Boolean(builtIn),
        ...(builtIn && { types: builtIn.types }),
      },
    ];
  });
}

/** Those that run by themselves on files of a storage location with these settings. */
export const getAutomatic = (
  workflows: MediaWorkflow[],
  { workflows: own, hasNoAutomatic }: MediaStoreSettings,
): MediaWorkflow[] =>
  workflows.filter(({ id, isAutomatic }) =>
    Object.hasOwn(own, id) ? own[id] : isAutomatic && !hasNoAutomatic,
  );

/** Whether someone who has these entity refs may run a workflow, if it is for the asset. */
export function isAllowed(
  { allow }: MediaWorkflow,
  ownershipEntityRefs: string[],
): boolean {
  const claims = ownershipEntityRefs.map(ref => ref.toLowerCase());
  return !allow || allow.some(ref => claims.includes(ref.toLowerCase()));
}

/** Whether a workflow is for this asset, whoever starts it. */
export const matches = ({ filters }: MediaWorkflow, entity: Entity): boolean =>
  filters.every(filter => evaluateFilterPredicate(filter, entity));

/** Whether a workflow is for this asset, and for someone who has these entity refs. */
export function isFor(
  workflow: MediaWorkflow,
  entity: Entity,
  ownershipEntityRefs: string[],
): boolean {
  return isAllowed(workflow, ownershipEntityRefs) && matches(workflow, entity);
}
