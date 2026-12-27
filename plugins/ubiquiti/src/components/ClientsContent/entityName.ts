const MAX_LENGTH = 63;

/** A name for the entity of a client, from its name in UniFi. */
export function toEntityName(name: string, macAddress: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug || `client-${macAddress.replace(/:/g, '')}`;
}

/** The same names, but with a number after those that were there already. */
export function withoutDuplicates(names: string[]): string[] {
  const used = new Set<string>();
  return names.map(name => {
    let unique = name;
    for (let n = 2; used.has(unique); n++) {
      const suffix = `-${n}`;
      unique = `${name.slice(0, MAX_LENGTH - suffix.length)}${suffix}`;
    }
    used.add(unique);
    return unique;
  });
}
