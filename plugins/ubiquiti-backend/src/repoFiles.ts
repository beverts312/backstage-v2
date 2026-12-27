import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UBIQUITI_SITE_ANNOTATION,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { parseAllDocuments } from 'yaml';

/**
 * The documents in a YAML file. People edit the files, so what isn't valid is
 * passed over.
 */
function documentsIn(content: string): any[] {
  return [...parseAllDocuments(content)].flatMap(document => {
    try {
      return document.errors.length ? [] : [document.toJS()];
    } catch {
      return []; // such as an alias to nothing
    }
  });
}

/**
 * The clients that a file is about, whether it has entities or is an
 * associations file.
 */
export function macAddressesIn(content: string): string[] {
  return documentsIn(content).flatMap(value => {
    const entries = Array.isArray(value?.entities) ? value.entities : [];
    return [
      value?.metadata?.annotations?.[UBIQUITI_CLIENT_MAC_ANNOTATION],
      ...entries.map((entry: any) => entry?.clientMac),
    ].flatMap(text => normalizeMacAddress(String(text)) ?? []);
  });
}

/**
 * What an associations file lists, with the ref of its site. Unlike the
 * catalog, this also reads what it can of a file with mistakes.
 */
export function associationsIn(
  content: string,
): Array<{ site?: string; ref: string; clientMac?: string }> {
  return documentsIn(content).flatMap(value => {
    const entries = Array.isArray(value?.entities) ? value.entities : [];
    return entries.flatMap((entry: any) => {
      try {
        return {
          site: stringifyEntityRef(parseEntityRef(value.site)),
          ref: stringifyEntityRef(parseEntityRef(entry.ref)),
          clientMac: normalizeMacAddress(String(entry.clientMac)),
        };
      } catch {
        return [];
      }
    });
  });
}

/** An entity in a file, and which site and client its annotations say. */
export interface FileEntity {
  ref: string;
  /** As written, which may not be the ref of a site. */
  site?: string;
  clientMac?: string;
}

export function entitiesIn(content: string): FileEntity[] {
  return documentsIn(content).flatMap(value => {
    const { name, namespace, annotations } = value?.metadata ?? {};
    if (typeof value?.kind !== 'string' || typeof name !== 'string') {
      return [];
    }
    const site = annotations?.[UBIQUITI_SITE_ANNOTATION];
    return {
      ref: stringifyEntityRef({
        kind: value.kind,
        namespace: typeof namespace === 'string' ? namespace : undefined,
        name,
      }),
      site: typeof site === 'string' ? site : undefined,
      clientMac: normalizeMacAddress(
        String(annotations?.[UBIQUITI_CLIENT_MAC_ANNOTATION]),
      ),
    };
  });
}

/** The refs of the entities in a file. */
export const entityRefsIn = (content: string): string[] =>
  entitiesIn(content).map(({ ref }) => ref);
