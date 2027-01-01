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
  Relationship,
  SocialProfile,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  fromEntity,
  getRelationshipChanges,
  newEntity,
  withExtras,
  withFields,
  withInverses,
  withoutMetThrough,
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
      return this.withOthers(
        snapshot,
        { path, content: entityToYaml(newEntity(name, person)) },
        { name, before: [], after: person.relationships },
      );
    });
  }

  async update(name: string, version: string, input: unknown, user: string) {
    const person = check(input, name);
    return this.change(`Change person ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      const ref = entityOf(name);
      const raw = getEntityFromYaml(content, ref)!;
      const entity = withFields(raw, person);
      return this.withOthers(
        snapshot,
        { path, content: updateEntityInYaml(content, ref, entity) },
        {
          name,
          before: fromEntity(raw).relationships,
          after: person.relationships,
        },
      );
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

  /**
   * Gives several people the same relationship with someone, who gets the other
   * side of each. Needs no version, like `addProfiles`. All or nothing.
   */
  async addRelationships(
    names: string[],
    added: Pick<Relationship, 'type' | 'target' | 'service'>,
    user: string,
  ) {
    // By their refs, so that nobody is there twice.
    const people = new Map(
      names.map(name => [stringifyEntityRef(entityOf(name)), name]),
    );
    const title = `Add relationships to ${people.size} ${
      people.size === 1 ? 'person' : 'people'
    }`;
    // Checks it, and gives the whole ref of the target.
    const [relationship] = [...people.values()].map(
      name =>
        check(
          {
            displayName: name,
            details: { phones: [], usernames: [] },
            profiles: [],
            relationships: [added],
          },
          name,
        ).relationships[0],
    );
    const { type, target } = relationship;
    return this.change(title, user, ({ files }) => {
      const missing = new Set(people.keys());
      if (isPersonRef(target)) {
        missing.add(target);
      }
      // What those who already have it say stays, for the target too.
      const existing = new Map<string, Relationship>();
      for (const { path, content } of files) {
        for (const ref of this.peopleIn({ path, content })) {
          const key = stringifyEntityRef(ref);
          const name = people.get(key);
          const own =
            name !== undefined &&
            fieldsOf(getEntityFromYaml(content, ref)!, name).relationships.find(
              r => r.type === type && r.target === target,
            );
          if (own) {
            existing.set(key, own);
          }
        }
      }
      const changes = files.map(({ path, content }) => {
        let edited = content;
        for (const ref of this.peopleIn({ path, content })) {
          const key = stringifyEntityRef(ref);
          const name = people.get(key);
          missing.delete(key);
          if (name !== undefined) {
            if (!existing.has(key)) {
              const raw = getEntityFromYaml(edited, ref)!;
              const fields = fieldsOf(raw, name);
              const relationships = [...fields.relationships, relationship];
              edited = updateEntityInYaml(
                edited,
                ref,
                withFields(raw, check({ ...fields, relationships }, name)),
              );
            }
          } else if (key === target) {
            const raw = [...people.keys()].reduce(
              (entity, self) =>
                withInverses(entity, self, [
                  { after: existing.get(self) ?? relationship },
                ]),
              getEntityFromYaml(edited, ref)!,
            );
            edited = updateEntityInYaml(edited, ref, raw);
          }
        }
        return { path, content: edited };
      });
      if (missing.size > 0) {
        throw new NotFoundError(
          `There is no file with ${[...missing].join(', ')}`,
        );
      }
      return changes;
    });
  }

  async delete(name: string, version: string, user: string) {
    return this.change(`Delete person ${name}`, user, snapshot => {
      const { path, content } = this.findVersion(snapshot, name, version);
      const ref = entityOf(name);
      const changes = this.withOthers(
        snapshot,
        { path, content: removeEntityFromYaml(content, ref) },
        {
          name,
          before: relationshipsOf(getEntityFromYaml(content, ref)!),
          after: [],
        },
      );
      return this.withoutMetThrough(snapshot, changes, ref);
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
    if (
      person.relationships.some(
        ({ target, metThrough }) => target === old || metThrough === old,
      )
    ) {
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

  /**
   * A change to a person, and what it changes for those they have relationships
   * with, who have the other side of each. Not for those who can sign in, as everyone
   * would see the person's name there.
   */
  private withOthers(
    { files }: Snapshot,
    change: FileChange,
    relationships: {
      name: string;
      before: Relationship[];
      after: Relationship[];
    },
  ): FileChange[] {
    const { name, before, after } = relationships;
    const self = stringifyEntityRef(entityOf(name));
    const changed = getRelationshipChanges(before, after);
    if (changed.length === 0) {
      return [change];
    }
    const contents = new Map([[change.path, change.content]]);
    for (const file of files) {
      for (const ref of this.peopleIn(file)) {
        const key = stringifyEntityRef(ref);
        const ofOther = changed.filter(
          r => (r.after ?? r.before)!.target === key,
        );
        // Several people can be in the same file, also the one who is changed.
        const content = contents.has(file.path)
          ? contents.get(file.path)!
          : file.content;
        if (key !== self && ofOther.length > 0 && content !== null) {
          const raw = getEntityFromYaml(content, ref)!;
          contents.set(
            file.path,
            updateEntityInYaml(content, ref, withInverses(raw, self, ofOther)),
          );
        }
      }
    }
    return [...contents].map(([path, content]) => ({ path, content }));
  }

  /** The changes to delete a person, who then isn't whom any others met through either. */
  private withoutMetThrough(
    { files }: Snapshot,
    changes: FileChange[],
    deleted: CompoundEntityRef,
  ): FileChange[] {
    const self = stringifyEntityRef(deleted);
    const contents = new Map(
      changes.map(({ path, content }) => [path, content]),
    );
    for (const file of files) {
      for (const ref of this.peopleIn(file)) {
        const content = contents.has(file.path)
          ? contents.get(file.path)!
          : file.content;
        if (stringifyEntityRef(ref) !== self && content !== null) {
          const raw = getEntityFromYaml(content, ref)!;
          const edited = withoutMetThrough(raw, self);
          if (edited !== raw) {
            contents.set(file.path, updateEntityInYaml(content, ref, edited));
          }
        }
      }
    }
    return [...contents].map(([path, content]) => ({ path, content }));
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

/** Says who it is if the file has a mistake, for a change to several people. */
function fieldsOf(raw: Parameters<typeof fromEntity>[0], name: string) {
  try {
    return fromEntity(raw);
  } catch (error) {
    throw new ConflictError(`${name}: ${(error as Error).message}`);
  }
}

/** None if the file has a mistake, which doesn't keep anyone from deleting it. */
function relationshipsOf(raw: Parameters<typeof fromEntity>[0]) {
  try {
    return fromEntity(raw).relationships;
  } catch {
    return [];
  }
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
