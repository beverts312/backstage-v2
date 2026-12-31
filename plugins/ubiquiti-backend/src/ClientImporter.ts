import {
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import {
  makeValidator,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { LOCATED_IN_ANNOTATION } from '@beverts312/backstage-plugin-places-common';
import {
  DEVICE_API_VERSION,
  DEVICE_KIND,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  getUbiquitiSiteEntityRef,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UBIQUITI_SITE_ANNOTATION,
  UbiquitiClient,
  UbiquitiClientImport,
  UbiquitiImportFile,
  UbiquitiImportProblem,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UBIQUITI_BRANCH_PREFIX } from '@beverts312/backstage-plugin-ubiquiti-node';
import { createHash } from 'crypto';
import { Document, Scalar } from 'yaml';
import {
  CatalogRepoEditor,
  CatalogRepoSnapshot,
  code,
} from './CatalogRepoEditor';
import { CatalogRefresher } from './CatalogRefresher';
import { findExistingRefs } from './catalogRefs';
import { findAnnotatedEntities } from './ClientMatcher';
import { entityRefsIn, macAddressesIn } from './repoFiles';

const validator = makeValidator();

export interface ImportOptions {
  site: UbiquitiSiteRef;
  imports: UbiquitiClientImport[];
  /** The clients that are connected to the site now. */
  connected: UbiquitiClient[];
  /** Of who asks for it. */
  credentials: BackstageCredentials;
}

interface PublishOptions extends ImportOptions {
  /** The ref of who asks for it. */
  user: string;
  /** Commits to the base branch, without a pull request. */
  direct?: boolean;
}

interface PreparedImport {
  files: UbiquitiImportFile[];
  problems: UbiquitiImportProblem[];
  /** Always the same for the same files. */
  branch: string;
  /** The open pull request from that branch. */
  openUrl?: string;
  snapshot: CatalogRepoSnapshot;
}

/**
 * Adds connected clients to the catalog repo, by pull request or directly. Does
 * not check permissions.
 */
export class ClientImporter {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      editor: CatalogRepoEditor;
      refresher: CatalogRefresher;
    },
  ) {}

  /** What `import` would do, and why it would refuse. */
  preview(options: ImportOptions): Promise<PreparedImport> {
    return this.prepare(options);
  }

  /**
   * Opens one pull request or makes one commit for all of them, or neither if
   * there is a problem.
   */
  import(options: PublishOptions): Promise<UbiquitiImportResult> {
    return this.options.editor.inTurn(() => this.publish(options));
  }

  private async publish(
    options: PublishOptions,
  ): Promise<UbiquitiImportResult> {
    const { site, imports, direct } = options;
    const { files, problems, branch, openUrl, snapshot } = await this.prepare(
      options,
    );
    if (!direct && openUrl && files.length === imports.length) {
      return { status: 'already-open', pullRequestUrl: openUrl };
    }
    if (problems.length) {
      const nameOf = (macAddress: string) =>
        imports.find(entry => entry.macAddress === macAddress)?.name;
      throw new InputError(
        problems
          .map(
            ({ macAddress, message }) =>
              `${nameOf(macAddress) || macAddress}: ${message}`,
          )
          .join('; '),
      );
    }
    const what =
      imports.length === 1
        ? imports[0].name
        : `${imports.length} network clients`;
    const change = {
      changes: files.map(({ path, content }) => ({ path, content })),
      title: `Add ${what} from UniFi site ${site.console}-${site.site}`,
      body: describe(options),
    };
    const { editor, refresher } = this.options;
    if (direct) {
      const { commitUrl } = await editor.commit(snapshot, change);
      await refresher.refresh(editor.repo.url);
      return { status: 'committed', commitUrl };
    }
    return editor.publish(snapshot, { branch, ...change });
  }

  private async prepare(options: ImportOptions): Promise<PreparedImport> {
    const { site, imports, connected, credentials } = options;
    const { auth, catalog, editor } = this.options;
    const { repo } = editor;
    const own = await auth.getOwnServiceCredentials();

    const refs = imports.map(({ owner, system, place }) => ({
      owner: toRef(owner, 'group', ['group', 'user']),
      system: system ? toRef(system, 'system', ['system']) : undefined,
      place: place ? toRef(place, 'place', ['place']) : undefined,
    }));
    const nameRefs = imports.map(({ kasaType, name }) =>
      validator.isValidEntityName(name)
        ? stringifyEntityRef({
            kind: kasaType ? DEVICE_KIND : 'Resource',
            name,
          })
        : undefined,
    );
    const [annotated, takenNames, known, snapshot] = await Promise.all([
      findAnnotatedEntities(catalog, own),
      // With the plugin's own credentials: a name is also taken when the user
      // can't see by what.
      findExistingRefs(catalog, nameRefs, own),
      findExistingRefs(
        catalog,
        refs.flatMap(({ owner, system, place }) => [owner, system, place]),
        credentials,
      ),
      editor.read(),
    ]);
    const { base, pullRequests } = snapshot;

    const contentsOf = (files: { content: string }[]) => ({
      macAddresses: new Set(files.flatMap(f => macAddressesIn(f.content))),
      refs: new Set(files.flatMap(f => entityRefsIn(f.content))),
    });
    const onBase = contentsOf(base.files);
    const paths = new Set(base.files.map(({ path }) => path.toLowerCase()));
    const proposed = pullRequests.map(({ url, files }) => ({
      url,
      ...contentsOf(files),
    }));
    const inCatalog = new Set(annotated.map(({ macAddress }) => macAddress));

    const files: UbiquitiImportFile[] = [];
    const problems: UbiquitiImportProblem[] = [];
    imports.forEach((entry, i) => {
      const { macAddress } = entry;
      const { owner, system, place } = refs[i];
      const nameRef = nameRefs[i];
      const report = (
        field: UbiquitiImportProblem['field'],
        message: string | undefined,
      ) => {
        if (message) problems.push({ macAddress, field, message });
      };

      const macAddressProblem = () => {
        const found = connected.find(c => c.macAddress === macAddress);
        if (imports.findIndex(o => o.macAddress === macAddress) < i) {
          return 'This client is listed twice';
        }
        if (!found) {
          return 'This client is not connected any more';
        }
        if (found.type !== 'wired' && found.type !== 'wireless') {
          return 'Only wired and wireless clients can be imported';
        }
        if (inCatalog.has(macAddress)) {
          return 'This client is already in the catalog';
        }
        if (onBase.macAddresses.has(macAddress)) {
          return 'This client is already in the catalog repo';
        }
        const pullRequest = proposed.find(p => p.macAddresses.has(macAddress));
        return (
          pullRequest &&
          `This client is already in an open pull request: ${pullRequest.url}`
        );
      };
      report('macAddress', macAddressProblem());

      const path = `${repo.path}/${site.console}-${site.site}/${entry.name}.yaml`;
      const nameProblem = () => {
        if (!nameRef) {
          return 'The name must be 1 to 63 letters, digits, dashes, underscores or dots, and start and end with a letter or digit';
        }
        if (
          imports.findIndex(
            ({ name }) => name.toLowerCase() === entry.name.toLowerCase(),
          ) < i
        ) {
          return `The name '${entry.name}' is used twice`;
        }
        if (
          takenNames.has(nameRef) ||
          onBase.refs.has(nameRef) ||
          paths.has(path.toLowerCase())
        ) {
          return `The name '${entry.name}' is taken`;
        }
        const pullRequest = proposed.find(p => p.refs.has(nameRef));
        return (
          pullRequest &&
          `The name '${entry.name}' is taken by an open pull request: ${pullRequest.url}`
        );
      };
      report('name', nameProblem());

      if (!owner) {
        report('owner', 'The owner must be a group or user');
      } else if (!known.has(owner)) {
        report('owner', `The owner '${owner}' is not in the catalog`);
      }
      if (entry.system && !system) {
        report('system', 'The system must be the name of a system');
      } else if (system && !known.has(system)) {
        report('system', `The system '${system}' is not in the catalog`);
      }

      if (entry.place && !place) {
        report('place', 'The place must be the name of a building or room');
      } else if (place && !known.has(place)) {
        report('place', `The place '${place}' is not in the catalog`);
      }

      if (
        nameRef &&
        owner &&
        (system || !entry.system) &&
        (place || !entry.place)
      ) {
        const content = toYaml(site, { ...entry, owner, system, place });
        files.push({ macAddress, path, content });
      }
    });

    const hash = createHash('sha256')
      .update(
        JSON.stringify(
          files.map(({ path, content }) => [path, content]).sort(),
        ),
      )
      .digest('hex')
      .slice(0, 12);
    const branch = `${UBIQUITI_BRANCH_PREFIX}import-${site.console}-${site.site}-${hash}`;
    return {
      files,
      problems,
      branch,
      openUrl: pullRequests.find(p => p.branch === branch)?.url,
      snapshot,
    };
  }
}

function toRef(
  value: string,
  defaultKind: string,
  kinds: string[],
): string | undefined {
  try {
    const ref = parseEntityRef(value.trim(), { defaultKind });
    const isValid =
      kinds.includes(ref.kind.toLowerCase()) &&
      validator.isValidNamespace(ref.namespace) &&
      validator.isValidEntityName(ref.name);
    return isValid ? stringifyEntityRef(ref) : undefined;
  } catch {
    return undefined;
  }
}

function toYaml(site: UbiquitiSiteRef, entry: UbiquitiClientImport): string {
  const { name, title, description, macAddress, type, owner } = entry;
  const { system, place, kasaType } = entry;
  const document = new Document({
    apiVersion: kasaType ? DEVICE_API_VERSION : 'backstage.io/v1alpha1',
    kind: kasaType ? DEVICE_KIND : 'Resource',
    metadata: {
      name,
      ...(title?.trim() && { title: title.trim() }),
      ...(description?.trim() && { description: description.trim() }),
      annotations: {
        [UBIQUITI_SITE_ANNOTATION]: getUbiquitiSiteEntityRef(site),
        [UBIQUITI_CLIENT_MAC_ANNOTATION]: macAddress,
        ...(place && { [LOCATED_IN_ANNOTATION]: place }),
      },
    },
    spec: {
      type: kasaType ?? type,
      owner,
      ...(system && { system }),
      ...(kasaType && {
        provider: 'kasa',
        deviceId: macAddress,
        vendor: 'Kasa',
        capabilities: [kasaType === 'dimmer' ? 'light' : 'switch'],
      }),
    },
  });
  // Some YAML parsers read one with only digits as a number.
  for (const path of [
    ['metadata', 'annotations', UBIQUITI_CLIENT_MAC_ANNOTATION],
    ...(kasaType ? [['spec', 'deviceId']] : []),
  ]) {
    (document.getIn(path, true) as Scalar).type = 'QUOTE_SINGLE';
  }
  return document.toString({ lineWidth: 0, singleQuote: true });
}

function describe(options: ImportOptions & { user: string }): string {
  const { site, imports, user } = options;
  return [
    `Adds clients of the UniFi site ${code(
      `${site.console}-${site.site}`,
    )} to the catalog. Asked for by ${code(user)} in Backstage.`,
    '',
    ...imports.map(({ name, title, macAddress }) =>
      [name, title, macAddress]
        .filter(text => text?.trim())
        .map(text => code(text!))
        .join(' ')
        .replace(/^/, '- '),
    ),
    '',
  ].join('\n');
}
