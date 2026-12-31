import { createHash } from 'crypto';
import { LoggerService } from '@backstage/backend-plugin-api';
import { parseEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotFoundError,
  NotImplementedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  commitToBaseBranch,
  createBlobCache,
  createGithubClient,
  entityToYaml,
  FileChange,
  getEntityFromYaml,
  GithubClient,
  readGithubRepoFiles,
  removeEntityFromYaml,
  RepoFile,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  Contact,
  ContactInput,
  getContactRef,
  isContactName,
  isSameProfile,
  parseContactInput,
  SocialProfile,
} from '@beverts312/backstage-plugin-contacts-common';
import { ContactsRepo } from './config';
import { fromEntity, newEntity, withFields } from './contactEntity';

/** How often to try when something else in the repo changes at the same time. */
const ATTEMPTS = 4;

interface Snapshot {
  client: GithubClient;
  sha: string;
  files: RepoFile[];
}

const notInRepo = () =>
  new NotFoundError('This contact is not in the catalog repo');

const versionOf = (file: RepoFile) =>
  createHash('sha256').update(`${file.path}\n${file.content}`).digest('hex');

/**
 * Reads and changes contacts in the catalog repo, with a commit for each change.
 * Does not check permissions.
 */
export class ContactsEditor {
  private readonly withBlobCache = createBlobCache();

  constructor(
    private readonly options: {
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      repo?: ContactsRepo;
    },
  ) {}

  async get(name: string): Promise<Contact> {
    const file = this.find(await this.read(), name);
    if (!file) {
      throw notInRepo();
    }
    const entity = getEntityFromYaml(file.content, entityOf(name))!;
    const { url, branch } = this.repo;
    const path = file.path.split('/').map(encodeURIComponent).join('/');
    return {
      name: entity.metadata.name,
      version: versionOf(file),
      fields: fromEntity(entity),
      url: `${url}/blob/${encodeURI(branch)}/${path}`,
    };
  }

  async create(name: string, input: unknown, user: string) {
    if (!isContactName(name)) {
      throw new InputError(
        'The name must be at most 63 lower-case letters, digits, and single dashes, dots or underscores between them',
      );
    }
    const contact = check(input, name);
    return this.change(`Add contact ${name}`, user, snapshot => {
      const path = `${this.repo.path}/${name}.yaml`;
      const isTaken = snapshot.files.some(
        // The same file on a disk that ignores case.
        file => file.path.toLowerCase() === path.toLowerCase(),
      );
      if (isTaken || this.find(snapshot, name)) {
        throw new ConflictError('There already is a contact with this name');
      }
      return { path, content: entityToYaml(newEntity(name, contact)) };
    });
  }

  async update(name: string, version: string, input: unknown, user: string) {
    const contact = check(input, name);
    return this.change(`Change contact ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      const ref = entityOf(name);
      const entity = withFields(getEntityFromYaml(content, ref)!, contact);
      return { path, content: updateEntityInYaml(content, ref, entity) };
    });
  }

  /**
   * Adds profiles and usernames that the contact doesn't have yet. Needs no version,
   * as it changes nothing that someone else may have written.
   */
  async addProfiles(
    name: string,
    added: { profiles: SocialProfile[]; usernames: string[] },
    user: string,
  ) {
    return this.change(`Add profiles to contact ${name}`, user, snapshot => {
      const file = this.find(snapshot, name);
      if (!file) {
        throw notInRepo();
      }
      const ref = entityOf(name);
      const raw = getEntityFromYaml(file.content, ref)!;
      const fields = fromEntity(raw);
      const profiles = [...fields.profiles];
      for (const profile of added.profiles) {
        if (!profiles.some(({ url }) => isSameProfile(url, profile.url))) {
          profiles.push(profile);
        }
      }
      const usernames = [...fields.details.usernames];
      for (const username of added.usernames) {
        const lower = username.toLowerCase();
        if (!usernames.some(known => known.toLowerCase() === lower)) {
          usernames.push(username);
        }
      }
      const contact = check(
        { ...fields, details: { ...fields.details, usernames }, profiles },
        name,
      );
      return {
        path: file.path,
        content: updateEntityInYaml(
          file.content,
          ref,
          withFields(raw, contact),
        ),
      };
    });
  }

  async delete(name: string, version: string, user: string) {
    return this.change(`Delete contact ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      return { path, content: removeEntityFromYaml(content, entityOf(name)) };
    });
  }

  /** Throws if there is no repo to change. */
  get repo(): ContactsRepo {
    if (!this.options.repo) {
      throw new NotImplementedError(
        'Contacts can only be changed when contacts.catalogRepo is configured',
      );
    }
    return this.options.repo;
  }

  /**
   * Commits a change to a file, if it is one. If the repo has a new commit by then,
   * it starts again from that, and `edit` sees whether the contact is still the
   * same.
   */
  private async change(
    title: string,
    user: string,
    edit: (snapshot: Snapshot) => FileChange,
  ): Promise<{ commitUrl?: string }> {
    for (let attempt = 1; ; attempt++) {
      const snapshot = await this.read();
      const change = edit(snapshot);
      const isSame = snapshot.files.some(
        ({ path, content }) =>
          path === change.path && content === change.content,
      );
      if (isSame) {
        return {};
      }
      try {
        const { url } = await this.github('commit to the catalog repo', () =>
          commitToBaseBranch({
            client: snapshot.client,
            repo: this.repo,
            baseSha: snapshot.sha,
            changes: [change],
            // Never what changed, as that is personal.
            message: `${title}\n\nBy ${user} in Backstage.`,
            logger: this.options.logger,
          }),
        );
        return { commitUrl: url };
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  private read(): Promise<Snapshot> {
    const { repo } = this;
    return this.github('read the catalog repo', async () => {
      const client = this.withBlobCache(
        await createGithubClient({
          integrations: this.options.integrations,
          repoUrl: repo.url,
        }),
      );
      const { files, sha } = await readGithubRepoFiles({ client, repo });
      // As the catalog does, not those in folders in it.
      const isDirect = ({ path }: RepoFile) =>
        !path.slice(repo.path.length + 1).includes('/');
      return { client, sha, files: files.filter(isDirect) };
    });
  }

  /** The file that a contact is in, which can have any name. */
  private find({ files }: Snapshot, name: string): RepoFile | undefined {
    const ref = entityOf(name);
    return files.find(({ path, content }) => {
      try {
        return getEntityFromYaml(content, ref) !== undefined;
      } catch (error) {
        // Another file may still have it. The catalog shows what is wrong.
        this.options.logger.warn(
          `Could not read ${path}: ${(error as Error).message}`,
        );
        return false;
      }
    });
  }

  private findVersion(snapshot: Snapshot, name: string, version: string) {
    const file = this.find(snapshot, name);
    if (!file) {
      throw notInRepo();
    }
    if (versionOf(file) !== version) {
      throw new ConflictError(
        'Someone else changed this contact in the meantime',
      );
    }
    return file;
  }

  /**
   * The log says why GitHub failed, and the caller only that it did. Unless it is
   * a conflict, which the caller can do something about.
   */
  private async github<T>(what: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ConflictError) {
        throw error;
      }
      this.options.logger.error(
        `Could not ${what} ${this.repo.url}: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
    }
  }
}

/** Of a name from a URL, which can have anything in it. */
function entityOf(name: string) {
  if (!/^[\w.-]+$/.test(name)) {
    throw notInRepo();
  }
  return parseEntityRef(getContactRef(name));
}

function check(input: unknown, name: string): ContactInput {
  const result = parseContactInput(input, name);
  if (!result.success) {
    throw new InputError(
      result.problems
        .map(({ path, message }) => `${path}: ${message}`)
        .join('; '),
    );
  }
  return result.data;
}
