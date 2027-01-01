import { createHash } from 'crypto';
import { LoggerService } from '@backstage/backend-plugin-api';
import {
  CompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotFoundError,
  NotImplementedError,
} from '@backstage/errors';
import {
  entityToYaml,
  getEntityRefsFromYaml,
  FileChange,
  getEntityFromYaml,
  removeEntityFromYaml,
  RepoFile,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  Person,
  PersonInput,
  getPersonRef,
  isPersonName,
  isPersonRef,
  isSameProfile,
  parsePersonInput,
  SocialProfile,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  fromEntity,
  newEntity,
  withExtras,
  withFields,
  withTarget,
} from './personEntity';
import { PeopleStore, Snapshot } from './stores';

/** How often to try when something else changes at the same time. */
const ATTEMPTS = 4;

const noSuchPerson = () =>
  new NotFoundError('There is no file with this person');

const versionOf = (file: RepoFile) =>
  createHash('sha256').update(`${file.path}\n${file.content}`).digest('hex');

/**
 * Reads and changes people, in the repo or bucket that they are in.
 * Does not check permissions.
 */
export class PeopleEditor {
  constructor(
    private readonly options: {
      logger: LoggerService;
      /** Without it, everything throws a `NotImplementedError`. */
      store?: PeopleStore;
    },
  ) {}

  async get(name: string): Promise<Person> {
    const { store } = this;
    const file = this.find(await store.read(), name);
    if (!file) {
      throw noSuchPerson();
    }
    const entity = getEntityFromYaml(file.content, entityOf(name))!;
    return {
      name: entity.metadata.name,
      version: versionOf(file),
      fields: fromEntity(entity),
      url: store.urlOf(file.path),
    };
  }

  async create(name: string, input: unknown, user: string) {
    if (!isPersonName(name)) {
      throw new InputError(
        'The name must be at most 63 lower-case letters, digits, and single dashes, dots or underscores between them',
      );
    }
    const person = check(input, name);
    return this.change(`Add person ${name}`, user, snapshot => {
      const path = `${this.store.folder}/${name}.yaml`;
      const isTaken = snapshot.files.some(
        // The same file on a disk that ignores case.
        file => file.path.toLowerCase() === path.toLowerCase(),
      );
      if (isTaken || this.find(snapshot, name)) {
        throw new ConflictError('There already is a person with this name');
      }
      return { path, content: entityToYaml(newEntity(name, person)) };
    });
  }

  async update(name: string, version: string, input: unknown, user: string) {
    const person = check(input, name);
    return this.change(`Change person ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      const ref = entityOf(name);
      const entity = withFields(getEntityFromYaml(content, ref)!, person);
      return { path, content: updateEntityInYaml(content, ref, entity) };
    });
  }

  /**
   * Adds profiles and usernames that the person doesn't have yet. Needs no version,
   * as it changes nothing that someone else may have written.
   */
  async addProfiles(
    name: string,
    added: { profiles: SocialProfile[]; usernames: string[] },
    user: string,
  ) {
    return this.change(`Add profiles to person ${name}`, user, snapshot => {
      const file = this.find(snapshot, name);
      if (!file) {
        throw noSuchPerson();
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
      const person = check(
        { ...fields, details: { ...fields.details, usernames }, profiles },
        name,
      );
      return {
        path: file.path,
        content: updateEntityInYaml(file.content, ref, withFields(raw, person)),
      };
    });
  }

  async delete(name: string, version: string, user: string) {
    return this.change(`Delete person ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      return { path, content: removeEntityFromYaml(content, entityOf(name)) };
    });
  }

  /**
   * Gives a person the fields of both, and deletes the other one. Relationships
   * of anyone with the other one are then with this one. All or nothing,
   * so that nothing is lost if it fails.
   */
  async merge(
    name: string,
    version: string,
    other: { name: string; version: string },
    input: unknown,
    user: string,
  ) {
    const [ref, otherRef] = [entityOf(name), entityOf(other.name)];
    const [self, old] = [ref, otherRef].map(r => stringifyEntityRef(r));
    if (self === old) {
      throw new InputError('Must be two different people');
    }
    const person = check(input, name);
    if (person.relationships.some(({ target }) => target === old)) {
      throw new InputError(
        'relationships: Must not be with the person who is merged',
      );
    }
    const title = `Merge person ${other.name} into ${name}`;
    return this.change(title, user, snapshot => {
      // Throws unless both are there, as they were seen.
      this.findVersion(snapshot, name, version);
      const otherFile = this.findVersion(snapshot, other.name, other.version);
      const otherRaw = getEntityFromYaml(otherFile.content, otherRef)!;

      const changes: FileChange[] = [];
      for (const { path, content } of snapshot.files) {
        let edited: string | null = content;
        for (const entityRef of this.peopleIn({ path, content })) {
          const key = stringifyEntityRef(entityRef);
          if (key !== old) {
            const raw = getEntityFromYaml(edited, entityRef)!;
            edited = updateEntityInYaml(
              edited,
              entityRef,
              key === self
                ? withExtras(withFields(raw, person), otherRaw)
                : withTarget(raw, old, self),
            );
          }
        }
        // Last, as there may be nothing left of the file.
        if (path === otherFile.path) {
          edited = removeEntityFromYaml(edited, otherRef);
        }
        if (edited !== content) {
          changes.push({ path, content: edited });
        }
      }
      return changes;
    });
  }

  private get store(): PeopleStore {
    if (!this.options.store) {
      throw new NotImplementedError(
        'People can only be changed when people.catalogRepo or people.catalogBucket is configured',
      );
    }
    return this.options.store;
  }

  /**
   * Makes changes to files, if there are any. If something else changed by then, it
   * starts again from that, and `edit` sees whether the person is still the
   * same.
   */
  private async change(
    title: string,
    user: string,
    edit: (snapshot: Snapshot) => FileChange | FileChange[],
  ): Promise<{ isChanged: boolean; commitUrl?: string }> {
    for (let attempt = 1; ; attempt++) {
      const snapshot = await this.store.read();
      const changes = [edit(snapshot)]
        .flat()
        .filter(
          change =>
            !snapshot.files.some(
              ({ path, content }) =>
                path === change.path && content === change.content,
            ),
        );
      if (changes.length === 0) {
        return { isChanged: false };
      }
      try {
        const { commitUrl } = await snapshot.write({ changes, title, user });
        return { isChanged: true, commitUrl };
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /** The people in a file. None if it can't be read, as in `find`. */
  private peopleIn({ path, content }: RepoFile): CompoundEntityRef[] {
    try {
      return getEntityRefsFromYaml(content).filter(ref =>
        isPersonRef(stringifyEntityRef(ref)),
      );
    } catch (error) {
      this.options.logger.warn(
        `Could not read ${path}: ${(error as Error).message}`,
      );
      return [];
    }
  }

  /** The file that a person is in, which can have any name. */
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
      throw noSuchPerson();
    }
    if (versionOf(file) !== version) {
      throw new ConflictError(
        'Someone else changed this person in the meantime',
      );
    }
    return file;
  }
}

/** Of a name from a URL, which can have anything in it. */
function entityOf(name: string) {
  if (!/^[\w.-]+$/.test(name)) {
    throw noSuchPerson();
  }
  return parseEntityRef(getPersonRef(name));
}

function check(input: unknown, name: string): PersonInput {
  const result = parsePersonInput(input, name);
  if (!result.success) {
    throw new InputError(
      result.problems
        .map(({ path, message }) => `${path}: ${message}`)
        .join('; '),
    );
  }
  return result.data;
}
