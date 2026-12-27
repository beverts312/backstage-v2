import {
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { setEntityAnnotations } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getUbiquitiSiteEntityRef,
  getUbiquitiSiteOf,
  isUbiquitiDevice,
  isUbiquitiSite,
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UBIQUITI_SITE_ANNOTATION,
  UbiquitiAssociatedEntity,
  UbiquitiAssociationChange,
  UbiquitiAssociationFile,
  UbiquitiAssociationProblem,
  UbiquitiClient,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UBIQUITI_BRANCH_PREFIX } from '@beverts312/backstage-plugin-ubiquiti-node';
import { createHash } from 'crypto';
import { formatPatch, structuredPatch } from 'diff';
import { editAssociationsFile } from './associationsFile';
import {
  CatalogRepoEditor,
  CatalogRepoSnapshot,
  code,
  PullRequestResult,
} from './CatalogRepoEditor';
import { findExistingRefs } from './catalogRefs';
import { findAnnotatedEntities } from './ClientMatcher';
import { FileEntity } from './repoFiles';
import { locationOf, RepoRecords, toSiteRef } from './RepoRecords';

const NOT_FOUND =
  'This entity is not in the catalog, or you are not allowed to see it';

export interface AssociateOptions {
  site: UbiquitiSiteRef;
  changes: UbiquitiAssociationChange[];
  /** The clients that are connected to the site now. */
  listClients: () => Promise<UbiquitiClient[]>;
  /** Of who asks for it. */
  credentials: BackstageCredentials;
}

interface PreparedChanges {
  files: Array<UbiquitiAssociationFile & { content: string }>;
  entities: UbiquitiAssociatedEntity[];
  problems: UbiquitiAssociationProblem[];
  /** Always the same for the same changes. */
  branch: string;
  /** The open pull request from that branch. */
  openUrl?: string;
  snapshot: CatalogRepoSnapshot;
}

function annotationsOf(
  entity: Entity | undefined,
): Pick<FileEntity, 'site' | 'clientMac'> {
  const annotations = entity?.metadata.annotations;
  return {
    site: annotations?.[UBIQUITI_SITE_ANNOTATION],
    clientMac: normalizeMacAddress(
      annotations?.[UBIQUITI_CLIENT_MAC_ANNOTATION] ?? '',
    ),
  };
}

function toRef(value: string): string | undefined {
  try {
    return stringifyEntityRef(parseEntityRef(value.trim()));
  } catch {
    return undefined;
  }
}

/** With little around it, as that can be of entities one may not see. */
function diffOf(path: string, before: string | undefined, after: string) {
  return formatPatch(
    structuredPatch(
      before === undefined ? '/dev/null' : `a/${path}`,
      `b/${path}`,
      before ?? '',
      after,
      undefined,
      undefined,
      { context: 1 },
    ),
  ).replace(/^=+\n/, '');
}

function titleOf({ site, changes }: AssociateOptions): string {
  const name = `UniFi site ${site.console}-${site.site}`;
  const what =
    changes.length === 1
      ? parseEntityRef(changes[0].entityRef).name
      : `${changes.length} entities`;
  if (changes.every(({ action }) => action === 'associate')) {
    return `Associate ${what} with ${name}`;
  }
  return changes.every(({ action }) => action === 'remove')
    ? `Remove ${what} from ${name}`
    : `Change ${what} of ${name}`;
}

function describe(
  { site, changes, user }: AssociateOptions & { user: string },
  entities: UbiquitiAssociatedEntity[],
): string {
  return [
    `Changes which entities are associated with the UniFi site ${code(
      `${site.console}-${site.site}`,
    )}. Asked for by ${code(user)} in Backstage.`,
    '',
    ...changes.map(({ entityRef, action, clientMac }) => {
      const paths = entities
        .filter(entity => entity.entityRef === entityRef)
        .map(({ path }) => code(path));
      return [
        `- ${action === 'remove' ? 'Removes' : 'Associates'} ${code(
          entityRef,
        )}`,
        clientMac ? ` as the client ${code(clientMac)}` : '',
        `, in ${paths.join(' and ')}`,
      ].join('');
    }),
    '',
  ].join('\n');
}

/**
 * Associates existing entities with a site, or undoes that, by pull request on
 * the catalog repo. An entity with a file there gets annotations. Any other is
 * listed in the site's associations file. Does not check permissions, other
 * than that the caller can read the entities.
 */
export class EntityAssociator {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      editor: CatalogRepoEditor;
    },
  ) {}

  /** What `associate` would do, and why it would refuse. */
  preview(options: AssociateOptions): Promise<PreparedChanges> {
    return this.prepare(options);
  }

  /** Opens one pull request for all changes, or none if there is a problem. */
  associate(
    options: AssociateOptions & {
      /** The ref of who asks for it. */
      user: string;
    },
  ): Promise<PullRequestResult> {
    return this.options.editor.inTurn(() => this.publish(options));
  }

  private async publish(
    options: AssociateOptions & { user: string },
  ): Promise<PullRequestResult> {
    const prepared = await this.prepare(options);
    const { files, problems, branch, openUrl, snapshot } = prepared;
    if (openUrl) {
      return { status: 'already-open', pullRequestUrl: openUrl };
    }
    if (problems.length) {
      throw new InputError(
        problems
          .map(({ entityRef, message }) => `${entityRef}: ${message}`)
          .join('; '),
      );
    }
    return this.options.editor.publish(snapshot, {
      branch,
      changes: files.map(({ path, content }) => ({ path, content })),
      title: titleOf(options),
      body: describe(options, prepared.entities),
    });
  }

  private async prepare(options: AssociateOptions): Promise<PreparedChanges> {
    const { site, changes, credentials, listClients } = options;
    const { auth, catalog, editor } = this.options;
    const { repo } = editor;
    const siteRef = getUbiquitiSiteEntityRef(site);

    // Before anything else, as the site is part of a path in the repo. Not
    // from the console, which may be offline.
    const siteEntity = await catalog.getEntityByRef(siteRef, { credentials });
    const found = siteEntity && getUbiquitiSiteOf(siteEntity);
    if (found?.console !== site.console || found.site !== site.site) {
      throw new NotFoundError(
        `There is no site '${site.site}' of console '${site.console}' in the catalog`,
      );
    }

    const refs = changes.map(({ entityRef }) => toRef(entityRef));
    const validRefs = [...new Set(refs.flatMap(ref => ref ?? []))];
    const own = await auth.getOwnServiceCredentials();
    const [readable, existing, annotated, snapshot, clients] =
      await Promise.all([
        validRefs.length
          ? catalog.getEntitiesByRefs(
              {
                entityRefs: validRefs,
                fields: ['kind', 'metadata', 'spec.type'],
              },
              { credentials },
            )
          : { items: [] },
        findExistingRefs(catalog, validRefs, own),
        findAnnotatedEntities(catalog, own),
        editor.read(),
        changes.some(({ clientMac }) => clientMac) ? listClients() : [],
      ]);
    const entities = new Map(
      readable.items.flatMap(entity =>
        entity ? [[stringifyEntityRef(entity), entity] as const] : [],
      ),
    );
    const { base, pullRequests } = snapshot;
    const records = new RepoRecords(repo, site, base.files);
    const proposed = pullRequests.map(({ url, files }) => ({
      url,
      records: new RepoRecords(repo, site, files),
    }));

    // A client that is freed by the same request can be used.
    const removed = new Set(
      refs.filter((_, i) => changes[i].action === 'remove'),
    );
    const linked = [
      ...records.links,
      // The catalog takes a while to follow the repo.
      ...annotated.filter(({ ref }) => !records.refs.has(ref)),
    ].filter(({ ref }) => !removed.has(ref));

    const contents = new Map(base.files.map(f => [f.path, f.content]));
    const associated: UbiquitiAssociatedEntity[] = [];
    const problems: UbiquitiAssociationProblem[] = [];

    changes.forEach((change, i) => {
      const { entityRef, action, clientMac } = change;
      const ref = refs[i];
      const report = (
        message: string,
        field: UbiquitiAssociationProblem['field'] = 'entityRef',
      ) => {
        problems.push({ entityRef, field, message });
      };
      if (!ref) {
        report('This is not an entity ref, such as resource:default/tv');
        return;
      }
      if (refs.indexOf(ref) < i) {
        report('This entity is listed twice');
        return;
      }
      const entity = entities.get(ref);
      // One that is gone from the catalog can still be removed from the site.
      if (!entity && (action === 'associate' || existing.has(ref))) {
        report(NOT_FOUND);
        return;
      }

      const file = entity && records.fileOf(entity);
      const annotations = file?.entity ?? annotationsOf(entity);
      const annotatedSite = toSiteRef(annotations.site);
      const entry = records.entries.find(e => e.ref === ref);
      const isListed = entry !== undefined;

      const edit = (
        recordedIn: UbiquitiAssociatedEntity['recordedIn'],
        path: string,
        write: (content: string | undefined) => string,
      ) => {
        contents.set(path, write(contents.get(path)));
        associated.push({ entityRef, recordedIn, path });
      };
      const editFile = (values: Record<string, string | null>) =>
        edit('entity-file', file!.path, content =>
          setEntityAnnotations(content!, parseEntityRef(ref), values),
        );
      const editEntry = (value: { clientMac?: string } | undefined) =>
        edit('associations-file', records.associationsPath, content =>
          editAssociationsFile(content, site, ref, value),
        );

      if (action === 'remove') {
        const isInFile = file !== undefined && annotatedSite === siteRef;
        if (clientMac) {
          report('A client is only for associating an entity', 'clientMac');
        } else if (isInFile || isListed) {
          if (isInFile) {
            editFile({
              [UBIQUITI_SITE_ANNOTATION]: null,
              [UBIQUITI_CLIENT_MAC_ANNOTATION]: null,
            });
          }
          if (isListed) {
            editEntry(undefined);
          }
        } else if (annotatedSite === siteRef) {
          report(
            `This entity says itself that it is in this site, and its file is not in the catalog repo. Remove the annotation ${UBIQUITI_SITE_ANNOTATION} there: ${locationOf(
              entity!,
            )}`,
          );
        } else {
          report(records.error ?? 'This entity is not in this site');
        }
        return;
      }

      const otherSite = [annotatedSite, ...records.otherSitesOf(ref)].find(
        other => other && other !== siteRef,
      );
      const currentMac = annotations.clientMac ?? entry?.clientMac;
      const isHere = annotatedSite === siteRef || isListed;
      const pending = proposed.find(p => p.records.adds(ref, records));
      if (isUbiquitiSite(entity!) || isUbiquitiDevice(entity!)) {
        report(
          "UniFi sites and devices can't be associated with a site. A device is always in its own",
        );
        return;
      }
      if (otherSite) {
        report(
          `This entity is in another site, ${otherSite}. Remove it from there first`,
        );
        return;
      }
      if (isHere && (!clientMac || clientMac === currentMac)) {
        report('This entity is already in this site');
        return;
      }
      if (pending) {
        report(
          `This entity is already in an open pull request: ${pending.url}`,
        );
        return;
      }
      if (
        clientMac &&
        !file &&
        annotations.clientMac &&
        annotations.clientMac !== clientMac
      ) {
        report(
          'This entity says itself that it is another client, and its file is not in the catalog repo',
          'clientMac',
        );
        return;
      }

      const clientProblem = () => {
        if (changes.findIndex(c => c.clientMac === clientMac) < i) {
          return 'This client is listed twice';
        }
        if (!clients.some(({ macAddress }) => macAddress === clientMac)) {
          return 'This client is not connected any more';
        }
        if (linked.some(l => l.macAddress === clientMac && l.ref !== ref)) {
          return 'This client is already linked to another entity';
        }
        const isLinkedIn = ({ links }: RepoRecords) =>
          links.some(({ macAddress }) => macAddress === clientMac);
        // Its files also have what was in them before.
        const pullRequest =
          !isLinkedIn(records) && proposed.find(p => isLinkedIn(p.records));
        return pullRequest
          ? `This client is already in an open pull request: ${pullRequest.url}`
          : undefined;
      };
      const problem = clientMac && clientProblem();
      if (problem) {
        report(problem, 'clientMac');
      } else if (file && !isListed) {
        editFile({
          [UBIQUITI_SITE_ANNOTATION]: siteRef,
          ...(clientMac && { [UBIQUITI_CLIENT_MAC_ANNOTATION]: clientMac }),
        });
      } else if (records.error) {
        report(records.error);
      } else {
        editEntry({ clientMac });
      }
    });

    const files = [...contents].flatMap(([path, content]) => {
      const before = base.files.find(f => f.path === path)?.content;
      return content === before
        ? []
        : { path, content, diff: diffOf(path, before, content) };
    });
    const hash = createHash('sha256')
      .update(
        JSON.stringify(
          changes
            .map(({ action, clientMac }, i) => [refs[i], action, clientMac])
            .sort(),
        ),
      )
      .digest('hex')
      .slice(0, 12);
    const branch = `${UBIQUITI_BRANCH_PREFIX}associate-${site.console}-${site.site}-${hash}`;
    return {
      files,
      entities: associated,
      problems,
      branch,
      openUrl: pullRequests.find(p => p.branch === branch)?.url,
      snapshot,
    };
  }
}
