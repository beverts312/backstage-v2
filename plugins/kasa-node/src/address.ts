/** Where a device is. */
export interface KasaAddress {
  host: string;
  port: number;
}

const DEFAULT_PORT = 9999;
const HOST = /^([a-z0-9]([a-z0-9.-]*[a-z0-9])?)(?::(\d{1,5}))?$/;

/** Reads an IP address or host name, with an optional port. */
export function parseAddress(value: string): KasaAddress | undefined {
  const match = HOST.exec(value.trim().toLowerCase());
  const port = Number(match?.[3] ?? DEFAULT_PORT);
  return match && port >= 1 && port <= 65535
    ? { host: match[1], port }
    : undefined;
}

/** As `00:00:5e:00:53:31`, or `undefined` if it isn't a MAC address. */
export function normalizeMacAddress(value: string): string | undefined {
  const digits = value.trim().toLowerCase();
  return /^([0-9a-f]{12}|[0-9a-f]{2}(:[0-9a-f]{2}){5}|[0-9a-f]{2}(-[0-9a-f]{2}){5})$/.test(
    digits,
  )
    ? digits.replace(/[:-]/g, '').match(/../g)!.join(':')
    : undefined;
}
