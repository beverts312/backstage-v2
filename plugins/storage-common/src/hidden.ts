const isHiddenName = (name: string) => /^(\.|@eaDir$|#recycle$)/.test(name);

/**
 * Whether a file or folder is one that a NAS or a Mac keeps for itself: thumbnails, deleted
 * files and hidden files. It only looks at the name, and not at the folders that it is in.
 *
 * @public
 */
export function isHidden(path: string): boolean {
  return isHiddenName(path.slice(path.lastIndexOf('/') + 1));
}

/** Whether a file, or any folder that it is in, is hidden as in {@link isHidden}. @public */
export function hasHiddenPart(path: string): boolean {
  return path.split('/').some(isHiddenName);
}
