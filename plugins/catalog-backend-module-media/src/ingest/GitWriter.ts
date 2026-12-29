import { LoggerService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { ConflictError } from '@backstage/errors';
import {
  GithubClient,
  commitToBaseBranch,
  createBlobCache,
  getBranchSha,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { parseAllDocuments } from 'yaml';
import { IngestConfig, WriteTo } from './config';
import { Fields, getScan, isFields, toEntity } from './entities';
import { AssetGroup } from './grouping';
import {
  newContent,
  relativeKey,
  scanOf,
  toText,
  updateContent,
} from './managed';

/** How often to try when something else in the repo changes at the same time. */
const ATTEMPTS = 4;

/** An asset to write. */
export interface GitAsset {
  group: AssetGroup;
  /** What the YAML beside the files says, for an asset that isn't in the repo yet. */
  sidecar?: Fields;
  /** Why that can't be used. */
  problem?: string;
}

function parse(content: string): Fields[] | undefined {
  const documents = parseAllDocuments(content);
  return documents.some(({ errors }) => errors.length)
    ? undefined
    : documents.map(document => document.toJS()).filter(isFields);
}

function refOf({ kind, metadata }: Fields): string | undefined {
  const { name, namespace } = isFields(metadata) ? metadata : {};
  return typeof kind === 'string' && typeof name === 'string'
    ? stringifyEntityRef({
        kind,
        name,
        namespace: typeof namespace === 'string' ? namespace : undefined,
      })
    : undefined;
}

/** Keeps the YAML of assets in a catalog repo up to date, with one commit for a scan. */
export class GitWriter {
  private readonly withBlobCache = createBlobCache({ maxFiles: 20_000 });
  /** What was in the store and the repo when they were last the same. */
  private last?: { sha: string; assets: string; problems: Map<string, string> };

  constructor(
    private readonly options: {
      config: IngestConfig;
      target: Extract<WriteTo, { type: 'git' }>;
      createClient: () => Promise<GithubClient>;
      logger: LoggerService;
    },
  ) {}

  /** Gives what is wrong, by the key of the group. */
  async write(
    assets: GitAsset[],
    /** Groups that can't be read yet. Their YAML stays as it is. */
    waiting: AssetGroup[],
    sizes: Map<string, number>,
    signal?: AbortSignal,
  ): Promise<Map<string, string>> {
    const { config, target, createClient, logger } = this.options;
    const { repo } = target;
    const fingerprint = JSON.stringify([assets, waiting.map(({ key }) => key)]);
    const client = this.withBlobCache(await createClient());
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      if (
        this.last?.assets === fingerprint &&
        this.last.sha === (await getBranchSha({ client, repo }))
      ) {
        return this.last.problems;
      }
      const { files, sha } = await readGithubRepoFiles({ client, repo });
      const texts = new Map(files.map(f => [f.path, f.content]));
      const { changed, problems } = this.plan(assets, waiting, sizes, texts);
      if (!changed.size) {
        this.last = { sha, assets: fingerprint, problems };
        return problems;
      }
      signal?.throwIfAborted();
      try {
        const commit = await commitToBaseBranch({
          client,
          repo,
          baseSha: sha,
          changes: [...changed].map(([path, content]) => ({ path, content })),
          message: `chore(media): update ${changed.size} ${
            changed.size === 1 ? 'file' : 'files'
          } of scan ${config.id}`,
          logger,
        });
        this.last = { sha: commit.sha, assets: fingerprint, problems };
        return problems;
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /** What to change in the repo as it is now. */
  private plan(
    assets: GitAsset[],
    waiting: AssetGroup[],
    sizes: Map<string, number>,
    texts: Map<string, string>,
  ) {
    const { config, target } = this.options;
    const changed = new Map<string, string>();
    const problems = new Map<string, string>();
    const refs = new Map<string, string>();
    const byScan = new Map<string, { path: string; content: Fields }>();
    const broken: string[] = [];
    for (const [path, text] of texts) {
      const entities = parse(text);
      if (!entities) {
        broken.push(path);
      }
      for (const content of entities ?? []) {
        const ref = refOf(content);
        const scan = getScan(content);
        if (ref) {
          refs.set(ref, path);
        }
        if (scan && byScan.has(scan)) {
          problems.set(
            path,
            `${path} is left as it is, as ${
              byScan.get(scan)!.path
            } is about the same files`,
          );
        } else if (scan) {
          byScan.set(scan, { path, content });
        }
      }
    }

    const known = new Set(waiting.map(group => scanOf(group, config)));
    for (const { group, sidecar, problem } of assets) {
      const scan = scanOf(group, config);
      known.add(scan);
      try {
        const existing = byScan.get(scan);
        if (existing) {
          const { path, content } = existing;
          const updated = updateContent(content, group, config, sizes);
          if (!updated) {
            known.delete(scan);
            continue;
          }
          toEntity(group, updated, config, { anyFile: true });
          const text = changed.get(path) ?? texts.get(path)!;
          const next = toText(updated, text);
          if (next !== text) {
            changed.set(path, next);
          }
          continue;
        }
        const unreadable = broken.find(path => texts.get(path)!.includes(scan));
        if (unreadable) {
          throw new Error(`${unreadable} in the repo is not valid YAML`);
        }
        if (problem) {
          throw new Error(problem);
        }
        if (!group.type && !sidecar) {
          continue;
        }
        const content = newContent(group, sidecar, config);
        const ref = refOf(content)!;
        const path = `${target.repo.path}/${relativeKey(group, config)}.yaml`;
        if (refs.has(ref)) {
          throw new Error(`${refs.get(ref)} in the repo already is ${ref}`);
        }
        if (texts.has(path)) {
          throw new Error(
            `${path} is in the repo, but isn't about these files`,
          );
        }
        changed.set(path, toText(content));
        refs.set(ref, path);
      } catch (error) {
        problems.set(
          group.key,
          `${group.key} is not updated in the repo: ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
    }
    for (const [scan, { path }] of byScan) {
      if (scan.startsWith(`${config.id}/`) && !known.has(scan)) {
        problems.set(
          path,
          `${path} in the repo is about files that are gone. Delete it if they don't come back`,
        );
      }
    }
    return { changed, problems };
  }
}
