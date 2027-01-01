import {
  FileChange,
  RepoFile,
} from '@beverts312/backstage-plugin-catalog-repo-node';

/** The files of the people, as they were when they were read. */
export interface Snapshot {
  /** Only those directly in the folder, as the catalog reads no others. */
  files: RepoFile[];
  /**
   * Makes all of the changes or none, and has the catalog read them. Throws a
   * `ConflictError` if something changed since, and then it can be tried again with
   * another snapshot.
   */
  write(change: {
    changes: FileChange[];
    /** What it does, without personal details. */
    title: string;
    /** The entity ref of who does it. */
    user: string;
  }): Promise<{ commitUrl?: string }>;
}

/** Where the files of the people are. */
export interface PeopleStore {
  /** The folder of the people, which the paths of files start with. */
  readonly folder: string;
  read(): Promise<Snapshot>;
  /** Where someone can see a file. */
  urlOf(path: string): string;
}
