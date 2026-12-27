import {
  AuthService,
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import {
  makeValidator,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  InputError,
  NotImplementedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  createGithubClient,
  GithubClient,
  listOpenPullRequests,
  publishPullRequest,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-catalog-repo-node';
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
import {
  UBIQUITI_BRANCH_PREFIX,
  UbiquitiCatalogRepo,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { createHash } from 'crypto';
import { Document, Scalar } from 'yaml';
import { CatalogRepoReader } from './CatalogRepoReader';
import { findAnnotatedEntities } from './ClientMatcher';
import { entityRefsIn, macAddressesIn } from './repoFiles';

const BLOB_ROUTE = 'GET /repos/{owner}/{repo}/git/blobs/{file_sha}';
const MAX_BLOBS = 5000;

const validator = makeValidator();

export interface ImportOptions {
  site: UbiquitiSiteRef;
  imports: UbiquitiClientImport[];
  /** The clients that are connected to the site now. */
  connected: UbiquitiClient[];
  /** Of who asks for it. */
  credentials: BackstageCredentials;
}

interface PreparedImport {
  files: UbiquitiImportFile[];
  problems: UbiquitiImportProblem[];
  /** Always the same for the same files. */
  branch: string;
  /** The open pull request from that branch. */
  openUrl?: string;
  client: GithubClient;
  baseSha: string;
}

/**
 * Adds connected clients to the catalog, by pull request on the catalog repo.
 * Does not check permissions.
 */
export class ClientImporter {
  /** Files by SHA, which never change. Reading a whole repo takes many calls. */
  private readonly blobs = new Map<string, Promise<{ data: any }>>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      catalogRepo: CatalogRepoReader;
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      repo?: UbiquitiCatalogRepo;
    },
  ) {}

  /** What `import` would do, and why it would refuse. */
  preview(options: ImportOptions): Promise<PreparedImport> {
    return this.prepare(this.repo(), options);
  }

  /** Opens one pull request for all of them, or none if there is a problem. */
  async import(
    options: ImportOptions & {
      /** The ref of who asks for it. */
      user: string;
    },
  ): Promise<UbiquitiImportResult> {
    const repo = this.repo();
    // One at a time, so that two can't both find that nothing is in the way.
    const result = this.queue.then(() => this.publish(repo, options));
    this.queue = result.catch(() => {});
    return result;
  }

  private repo(): UbiquitiCatalogRepo {
    if (!this.options.repo) {
      throw new NotImplementedError(
        'Clients can only be imported when ubiquiti.catalogRepo is configured',
      );
    }
    return this.options.repo;
  }

  private async publish(
    repo: UbiquitiCatalogRepo,
    options: ImportOptions & { user: string },
  ): Promise<UbiquitiImportResult> {
    const { site, imports } = options;
    const prepared = await this.prepare(repo, options);
    const { files, problems, branch, openUrl, client, baseSha } = prepared;
    if (openUrl && files.length === imports.length) {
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
    const { status, url } = await this.github('open a pull request', () =>
      publishPullRequest({
        client,
        repo,
        branch,
        baseSha,
        changes: files.map(({ path, content }) => ({ path, content })),
        title: `Add ${what} from UniFi site ${site.console}-${site.site}`,
        body: describe(options),
        logger: this.options.logger,
      }),
    );
    this.options.catalogRepo.forget();
    return {
      status: status === 'created' ? 'created' : 'already-open',
      pullRequestUrl: url,
    };
  }

  private async prepare(
    repo: UbiquitiCatalogRepo,
    options: ImportOptions,
  ): Promise<PreparedImport> {
    const { site, imports, connected, credentials } = options;
    const { auth, catalog, integrations } = this.options;
    const own = await auth.getOwnServiceCredentials();

    const refs = imports.map(({ owner, system }) => ({
      owner: toRef(owner, 'group', ['group', 'user']),
      system: system ? toRef(system, 'system', ['system']) : undefined,
    }));
    const nameRefs = imports.map(({ name }) =>
      validator.isValidEntityName(name)
        ? stringifyEntityRef({ kind: 'Resource', name })
        : undefined,
    );
    const [annotated, takenNames, known, inRepo] = await Promise.all([
      findAnnotatedEntities(catalog, own),
      // With the plugin's own credentials: a name is also taken when the user
      // can't see by what.
      this.existing(nameRefs, own),
      this.existing(
        refs.flatMap(({ owner, system }) => [owner, system]),
        credentials,
      ),
      this.github('read the catalog repo', async () => {
        const client = this.withBlobCache(
          await createGithubClient({ integrations, repoUrl: repo.url }),
        );
        const [base, pullRequests] = await Promise.all([
          readGithubRepoFiles({ client, repo: { ...repo, path: '' } }),
          listOpenPullRequests({
            client,
            repo,
            branchPrefix: UBIQUITI_BRANCH_PREFIX,
          }),
        ]);
        return { client, base, pullRequests };
      }),
    ]);
    const { client, base, pullRequests } = inRepo;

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
      const { owner, system } = refs[i];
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
        if (nameRefs.indexOf(nameRef) < i) {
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

      if (nameRef && owner && (system || !entry.system)) {
        const content = toYaml(site, { ...entry, owner, system });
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
      client,
      baseSha: base.sha,
    };
  }

  /** Those of the refs that are in the catalog, as far as one may see. */
  private async existing(
    refs: Array<string | undefined>,
    credentials: BackstageCredentials,
  ): Promise<Set<string>> {
    const entityRefs = [...new Set(refs.flatMap(ref => ref ?? []))];
    if (!entityRefs.length) {
      return new Set();
    }
    const { items } = await this.options.catalog.getEntitiesByRefs(
      {
        entityRefs,
        fields: ['kind', 'metadata.name', 'metadata.namespace'],
      },
      { credentials },
    );
    return new Set(
      items.flatMap(item => (item ? stringifyEntityRef(item) : [])),
    );
  }

  /** The log says why GitHub failed, and the caller only that it did. */
  private async github<T>(what: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      this.options.logger.error(
        `Could not ${what} on ${this.options.repo?.url}: ${
          (error as Error).message
        }`,
      );
      throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
    }
  }

  private withBlobCache(client: GithubClient): GithubClient {
    return {
      request: (route, params) => {
        if (route !== BLOB_ROUTE) {
          return client.request(route, params);
        }
        const key = String(params?.file_sha);
        let blob = this.blobs.get(key);
        if (!blob) {
          if (this.blobs.size >= MAX_BLOBS) {
            this.blobs.clear();
          }
          blob = client.request(route, params);
          this.blobs.set(key, blob);
          blob.catch(() => this.blobs.delete(key));
        }
        return blob;
      },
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
  const { name, title, description, macAddress, type, owner, system } = entry;
  const document = new Document({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name,
      ...(title?.trim() && { title: title.trim() }),
      ...(description?.trim() && { description: description.trim() }),
      annotations: {
        [UBIQUITI_SITE_ANNOTATION]: getUbiquitiSiteEntityRef(site),
        [UBIQUITI_CLIENT_MAC_ANNOTATION]: macAddress,
      },
    },
    spec: { type, owner, ...(system && { system }) },
  });
  // Some YAML parsers read one with only digits as a number.
  const value = document.getIn(
    ['metadata', 'annotations', UBIQUITI_CLIENT_MAC_ANNOTATION],
    true,
  ) as Scalar;
  value.type = 'QUOTE_SINGLE';
  return document.toString({ lineWidth: 0, singleQuote: true });
}

/** In code, so that nothing a user typed is a link or mentions someone. */
const code = (text: string) => `\`${text.replace(/[`\s]+/g, ' ').trim()}\``;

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
