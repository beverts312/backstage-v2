import { Config, readDurationFromConfig } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';

/** Where a device is. */
export interface KasaAddress {
  host: string;
  port: number;
}

/** One entry of `kasa.protected`. */
export interface KasaProtection {
  /** As `normalizeMacAddress` writes it. */
  macAddress: string;
  /** From 1. The whole device if there is none. */
  outlet?: number;
}

export interface KasaConfig {
  addresses: KasaAddress[];
  protections: KasaProtection[];
  pollIntervalMs: number;
}

const DEFAULT_PORT = 9999;
const DEFAULT_POLL_MS = 10_000;
const MIN_POLL_MS = 2_000;
const MAX_POLL_MS = 60 * 60 * 1000;
const HOST = /^([a-z0-9]([a-z0-9.-]*[a-z0-9])?)(?::(\d{1,5}))?$/;

/** As `00:00:5e:00:53:31`, or `undefined` if it isn't a MAC address. */
export function normalizeMacAddress(value: string): string | undefined {
  const digits = value.trim().toLowerCase();
  return /^([0-9a-f]{12}|[0-9a-f]{2}(:[0-9a-f]{2}){5}|[0-9a-f]{2}(-[0-9a-f]{2}){5})$/.test(
    digits,
  )
    ? digits.replace(/[:-]/g, '').match(/../g)!.join(':')
    : undefined;
}

function readAddress(value: string, path: string): KasaAddress {
  const match = HOST.exec(value.trim().toLowerCase());
  const port = Number(match?.[3] ?? DEFAULT_PORT);
  if (!match || port < 1 || port > 65535) {
    throw new InputError(
      `Invalid config at ${path}: '${value}' is not an IP address or host name`,
    );
  }
  return { host: match[1], port };
}

function readProtection(value: string, path: string): KasaProtection {
  const [mac, outlet, ...rest] = value.split('/');
  const macAddress = normalizeMacAddress(mac);
  if (
    !macAddress ||
    rest.length ||
    (outlet !== undefined && !/^[1-9]\d?$/.test(outlet))
  ) {
    throw new InputError(
      `Invalid config at ${path}: '${value}' must be a MAC address, such as 00:00:5e:00:53:31, or that and an outlet, such as 00:00:5e:00:53:31/2`,
    );
  }
  return { macAddress, ...(outlet && { outlet: Number(outlet) }) };
}

/** Reads and checks `kasa`; a bad config stops the backend. */
export function readKasaConfig(config: Config): KasaConfig {
  const read = <T>(key: string, parse: (value: string, path: string) => T) =>
    (config.getOptionalStringArray(key) ?? []).map((value, i) =>
      parse(value, `${key}[${i}]`),
    );
  const addresses = read('kasa.hosts', readAddress);
  const names = addresses.map(({ host, port }) => `${host}:${port}`);
  const duplicate = names.findIndex((name, i) => names.indexOf(name) !== i);
  if (duplicate >= 0) {
    throw new InputError(
      `Invalid config at kasa.hosts: '${addresses[duplicate].host}' is listed twice`,
    );
  }
  const pollIntervalMs = config.has('kasa.pollInterval')
    ? durationToMilliseconds(
        readDurationFromConfig(config, { key: 'kasa.pollInterval' }),
      )
    : DEFAULT_POLL_MS;
  if (!(pollIntervalMs >= MIN_POLL_MS && pollIntervalMs <= MAX_POLL_MS)) {
    throw new InputError(
      'Invalid config at kasa.pollInterval: it must be from 2 seconds to 1 hour',
    );
  }
  return {
    addresses,
    protections: read('kasa.protected', readProtection),
    pollIntervalMs,
  };
}
