import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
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

/** The refs of the entities in a file. */
export function entityRefsIn(content: string): string[] {
  return documentsIn(content).flatMap(value => {
    const { name, namespace } = value?.metadata ?? {};
    return typeof value?.kind === 'string' && typeof name === 'string'
      ? stringifyEntityRef({
          kind: value.kind,
          namespace: typeof namespace === 'string' ? namespace : undefined,
          name,
        })
      : [];
  });
}
