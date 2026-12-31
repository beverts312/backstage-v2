import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  readUbiquitiConsoleConfig,
  readUbiquitiConsoleEntry,
  UbiquitiConsoleConfig,
} from '@beverts312/backstage-plugin-ubiquiti-node';

function readConsole(
  config: Config,
  entry: Config,
  path: string,
): UbiquitiConsoleConfig {
  if (entry.has('host')) {
    return readUbiquitiConsoleEntry(entry, path);
  }
  if (entry.has('certificate')) {
    throw new InputError(
      `Invalid config at ${path}.certificate: it is only for a console with a host`,
    );
  }
  const name = entry.getString('name');
  const apiKey = entry.getOptionalString('apiKey');
  const found = readUbiquitiConsoleConfig(config, name, {
    ...(apiKey && { apiKey: { value: apiKey, path: `${path}.apiKey` } }),
  });
  if (!found) {
    throw new InputError(
      `Invalid config at ${path}: '${name}' is not in ubiquiti.consoles, and has no host`,
    );
  }
  return found;
}

/** Reads and checks `protect.consoles`; a bad config stops the backend. */
export function readProtectConfig(config: Config): UbiquitiConsoleConfig[] {
  const consoles = (
    config.getOptionalConfigArray('protect.consoles') ?? []
  ).map((entry, index) =>
    readConsole(config, entry, `protect.consoles[${index}]`),
  );
  const names = consoles.map(({ name }) => name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) {
    throw new InputError(
      `Invalid config at protect.consoles: console '${duplicate}' is listed twice`,
    );
  }
  return consoles;
}
