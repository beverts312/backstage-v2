import {
  ANNOTATION_SOURCE_LOCATION,
  Entity,
  stringifyEntityRef,
} from '@backstage/catalog-model';

const PROJECT_SLUG = 'github.com/project-slug';

function parseSlug(owner = '', name = '') {
  const repo = name.replace(/\.git$/, '');
  if (
    !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(owner) ||
    !/^[\w.-]+$/.test(repo) ||
    /^\.+$/.test(repo)
  ) {
    return undefined;
  }
  return { owner, name: repo };
}

/**
 * The GitHub repo of an entity: its `github.com/project-slug`, or else the
 * repo its `backstage.io/source-location` is in. Entities that stand for a
 * repo (`github-repo` resources) have the same annotation as components.
 */
export function getEntityRepo(entity: Entity): { owner: string; name: string } {
  const annotations = entity.metadata.annotations ?? {};
  const slug = annotations[PROJECT_SLUG];
  if (slug) {
    const [owner, name, ...rest] = slug.trim().split('/');
    const parsed = rest.length ? undefined : parseSlug(owner, name);
    if (!parsed) {
      throw new Error(
        `${stringifyEntityRef(entity)} has an invalid ${PROJECT_SLUG}: ${slug}`,
      );
    }
    return parsed;
  }

  const source = annotations[ANNOTATION_SOURCE_LOCATION];
  if (source?.startsWith('url:')) {
    const target = source.slice('url:'.length);
    if (URL.canParse(target)) {
      const url = new URL(target);
      const [owner, name] = url.pathname.split('/').filter(Boolean);
      const parsed = parseSlug(owner, name);
      if (url.hostname === 'github.com' && parsed) {
        return parsed;
      }
    }
  }
  throw new Error(
    `${stringifyEntityRef(
      entity,
    )} has no GitHub repo. Add the ${PROJECT_SLUG} annotation.`,
  );
}
