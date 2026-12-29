/*
 * Shows what real Kasa devices are, and how they behave, for issue #385 and for
 * when one is missing or behaves oddly. It needs only Node.js 22.2 or later.
 * docs/real-devices.md explains how to run it.
 *
 *   check-real-devices.mjs [HOST...] [--scan 192.0.2.0/24]
 *     [--hold HOST [--minutes 10]] [--watch HOST]
 *     [--switch HOST[/OUTLET] | --dim HOST] [--yes]
 *
 * Nothing is changed without --switch or --dim, which change one device and put
 * it back. They also need --yes, as they cut the power of what is plugged in.
 * Names and addresses are only shown on stderr. The report, on stdout, has no
 * names, addresses, IDs or location, so it can be shared.
 */
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { connect, isIPv4 } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { crc32 } from 'node:zlib';

const { env } = process;
/** Tests use other ports, and shorter waits. */
const PORT = Number(env.KASA_CHECK_PORT ?? 9999);
const LOGIN_PORTS = (env.KASA_CHECK_LOGIN_PORTS ?? '20002,20004')
  .split(',')
  .map(Number);
const SPEED = Number(env.KASA_CHECK_SPEED ?? 1);
const wait = ms => sleep(ms / SPEED);

const TIMEOUT_MS = 5_000;
const MAX_REPLY_BYTES = 1024 * 1024;
const MAX_SCAN = 1024;

/** The only fields of a device whose values are in the report. */
const KNOWN_FIELDS = new Set([
  'active_mode',
  'brightness',
  'child_num',
  'dev_name',
  'err_code',
  'feature',
  'hw_ver',
  'led_off',
  'mic_type',
  'model',
  'ntc_state',
  'obd_src',
  'on_time',
  'relay_state',
  'rssi',
  'state',
  'status',
  'sw_ver',
  'type',
  'updating',
]);
/** The same for what a device with a login says of itself. */
const KNOWN_LOGIN_FIELDS = new Set([
  'device_model',
  'device_type',
  'encrypt_type',
  'factory_default',
  'firmware_version',
  'hardware_version',
  'hw_ver',
  'fw_ver',
  'is_support_iot_cloud',
  'mgt_encrypt_schm',
  'obd_src',
  'protocol_version',
]);

const say = text => process.stderr.write(`${text}\n`);
const msSince = start => Math.round(performance.now() - start);
const secondsSince = start => Math.round(msSince(start) * SPEED) / 1000;
/** What went wrong, without the address that Node.js puts in its messages. */
const reason = error => error.code ?? error.message;

class UserError extends Error {}

/** Each byte is encoded with the encoded one before it, and decoded likewise. */
function encode(text) {
  let key = 171;
  return Buffer.from(text).map(byte => (key ^= byte));
}
function decode(bytes) {
  let key = 171;
  return Buffer.from(bytes)
    .map(byte => {
      const plain = key ^ byte;
      key = byte;
      return plain;
    })
    .toString();
}

/** One connection. It answers one request at a time. */
class Connection {
  #socket;
  #received = Buffer.alloc(0);
  #waiting;
  #error;

  static open(host) {
    return new Promise((resolve, reject) => {
      const socket = connect({ host, port: PORT, noDelay: true });
      const timer = setTimeout(
        () => socket.destroy(new Error('timeout')),
        TIMEOUT_MS,
      );
      socket.once('error', error => {
        clearTimeout(timer);
        reject(error);
      });
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(new Connection(socket));
      });
    });
  }

  constructor(socket) {
    this.#socket = socket;
    socket.on('data', data => this.#onData(data));
    socket.on('error', error => this.#fail(error));
    socket.on('close', () => this.#fail(new Error('closed by the device')));
  }

  #fail(error) {
    this.#error ??= error;
    this.#waiting?.reject(this.#error);
    this.#waiting = undefined;
  }

  #onData(data) {
    this.#received = Buffer.concat([this.#received, data]);
    if (this.#received.length < 4) return;
    const length = this.#received.readUInt32BE(0);
    if (length > MAX_REPLY_BYTES) {
      this.#socket.destroy(new Error('not a Kasa reply'));
      return;
    }
    if (this.#received.length < 4 + length) return;
    const text = decode(this.#received.subarray(4, 4 + length));
    this.#received = this.#received.subarray(4 + length);
    try {
      this.#waiting?.resolve(JSON.parse(text));
      this.#waiting = undefined;
    } catch {
      this.#socket.destroy(new Error('not a Kasa reply'));
    }
  }

  async ask(request) {
    if (this.#error) throw this.#error;
    const body = encode(JSON.stringify(request));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        this.#waiting = { resolve, reject };
        // A late reply would be taken for that of the next request.
        timer = setTimeout(
          () => this.#socket.destroy(new Error('timeout')),
          TIMEOUT_MS,
        );
        this.#socket.write(Buffer.concat([length, body]));
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async sysinfo() {
    const reply = await this.ask({ system: { get_sysinfo: {} } });
    const info = reply.system?.get_sysinfo;
    if (!info) throw new Error('no sysinfo in the reply');
    return info;
  }

  close() {
    this.#socket.destroy();
  }
}

async function withConnection(host, use) {
  const connection = await Connection.open(host);
  try {
    return await use(connection);
  } finally {
    connection.close();
  }
}

/** What devices answer that need a login, which don't use port 9999. */
function askLoginDevice(host) {
  askLoginDevice.query ??= (() => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const key = publicKey.export({ type: 'spki', format: 'pem' });
    const body = Buffer.from(JSON.stringify({ params: { rsa_key: key } }));
    const header = Buffer.alloc(16);
    header.writeUInt8(2, 0);
    header.writeUInt16BE(1, 2);
    header.writeUInt16BE(body.length, 4);
    header.writeUInt8(17, 6);
    randomBytes(4).copy(header, 8);
    header.writeUInt32BE(0x5a6b7c8d, 12);
    const query = Buffer.concat([header, body]);
    query.writeUInt32BE(crc32(query), 12);
    return query;
  })();
  return new Promise(resolve => {
    const socket = createSocket('udp4');
    const timers = [];
    const finish = result => {
      timers.forEach(clearTimeout);
      socket.close();
      resolve(result);
    };
    socket.on('error', () => finish(undefined));
    socket.on('message', (data, from) => {
      if (from.address !== host) return;
      try {
        const { result } = JSON.parse(data.subarray(16).toString());
        if (result) finish(result);
      } catch {
        // Something else answered.
      }
    });
    const send = () =>
      LOGIN_PORTS.forEach(port =>
        socket.send(askLoginDevice.query, port, host, () => {}),
      );
    send();
    // UDP gets lost.
    timers.push(setTimeout(send, 700), setTimeout(finish, 2_000));
  });
}

/** Random IDs can't be found from this, but it shows if one has changed. */
const fingerprint = id =>
  id && createHash('sha256').update(id).digest('hex').slice(0, 8);

/** Names can be guessed, so this only shows a change during one run. */
const SALT = randomBytes(16).toString('hex');

const zeros = value => String(value).replace(/[0-9a-zA-Z]/g, '0');

/** A device's sysinfo as it can be shared, and used by a fake. */
function anonymize(info, name = 'Device') {
  const result = {};
  const otherFields = [];
  for (const [key, value] of Object.entries(info)) {
    if (key === 'children' && Array.isArray(value)) {
      result.children = value.map((child, i) =>
        anonymize(child, `Outlet ${i + 1}`),
      );
    } else if (key === 'alias') {
      result.alias = name;
    } else if (/^(mac|mic_mac|id|deviceId)$/.test(key)) {
      result[key] = zeros(value);
    } else if (KNOWN_FIELDS.has(key)) {
      result[key] = value;
    } else {
      otherFields.push(key);
    }
  }
  return otherFields.length ? { ...result, otherFields } : result;
}

const macOf = info => info.mac ?? info.mic_mac;
const numbersOf = object =>
  Object.fromEntries(
    Object.entries(object ?? {}).filter(([, v]) => typeof v === 'number'),
  );

/** What a device measures: units, how long it takes, and its own calendar. */
async function checkPower(connection, info) {
  const targets = info.children?.length
    ? info.children.map(({ id }) => ({ context: { child_ids: [id] } }))
    : [{}];
  const start = performance.now();
  const now = [];
  for (const target of targets) {
    const reply = await connection.ask({
      ...target,
      emeter: { get_realtime: {} },
    });
    now.push(numbersOf(reply.emeter?.get_realtime));
  }
  const readAllMs = msSince(start);

  const { time } = await connection.ask({ time: { get_time: {} } });
  const { year, month, mday, hour, min, sec } = time?.get_time ?? {};
  // As if both were in UTC, so this includes the difference between time zones.
  const clockAheadSeconds = Math.round(
    (Date.UTC(year, month - 1, mday, hour, min, sec) - Date.now()) / 1000,
  );
  // One at a time, as some devices have little memory for a reply.
  const stat = async (command, args) => {
    const reply = await connection.ask({
      ...targets[0],
      emeter: { [command]: args },
    });
    const {
      day_list: days,
      month_list: months,
      err_code,
    } = reply.emeter?.[command] ?? {};
    const list = days ?? months ?? [];
    return {
      errorCode: err_code,
      entries: list.length,
      fields: Object.keys(list[0] ?? {}),
      // What was used on other days is nobody's business.
      hasCurrent: list.some(entry =>
        days ? entry.day === mday : entry.month === month,
      ),
    };
  };
  return {
    now,
    readAllMs,
    clockAheadOfUtcSeconds: clockAheadSeconds || 0,
    days: await stat('get_daystat', { year, month }),
    months: await stat('get_monthstat', { year }),
  };
}

async function checkDevice(host, device) {
  const start = performance.now();
  try {
    return await withConnection(host, async connection => {
      const connectMs = msSince(start);
      const asked = performance.now();
      const info = await connection.sysinfo();
      const sysinfoMs = msSince(asked);
      say(`Device ${device}: ${info.alias} (${info.model}) at ${host}`);
      info.children?.forEach((child, i) =>
        say(`  outlet ${i + 1}: ${child.alias}`),
      );
      const report = {
        device,
        needsLogin: false,
        connectMs,
        sysinfoMs,
        sysinfo: anonymize(info),
        ids: {
          device: fingerprint(info.deviceId),
          hasMac: Boolean(macOf(info)),
          outlets: info.children?.map(({ id }) => ({
            fingerprint: fingerprint(id),
            length: id.length,
            startsWithDeviceId: id.startsWith(info.deviceId),
          })),
        },
      };
      if (info.feature?.split(':').includes('ENE')) {
        try {
          report.power = await checkPower(connection, info);
        } catch (error) {
          report.power = { error: reason(error) };
        }
      }
      return report;
    });
  } catch (error) {
    const login = await askLoginDevice(host);
    if (login) {
      say(`Device ${device}: ${login.device_model} at ${host} needs a login`);
      return {
        device,
        needsLogin: true,
        port9999: reason(error),
        discovery: Object.fromEntries(
          Object.entries(login).filter(([key]) => KNOWN_LOGIN_FIELDS.has(key)),
        ),
        otherFields: Object.keys(login).filter(
          key => !KNOWN_LOGIN_FIELDS.has(key),
        ),
      };
    }
    say(`Device ${device}: nothing at ${host} answers as a Kasa device`);
    return { device, needsLogin: null, port9999: reason(error) };
  }
}

function hostsIn(range) {
  const [address, bits] = range.split('/');
  const size = 2 ** (32 - Number(bits));
  if (!isIPv4(address) || !/^\d+$/.test(bits ?? '') || !(size <= MAX_SCAN)) {
    throw new UserError(
      `'${range}' is not a range of up to ${MAX_SCAN} addresses, such as 192.0.2.0/24`,
    );
  }
  const number = address
    .split('.')
    .reduce((sum, n) => sum * 256 + Number(n), 0);
  const first = number - (number % size);
  return Array.from({ length: size }, (_, i) =>
    [24, 16, 8, 0].map(shift => ((first + i) >>> shift) & 255).join('.'),
  );
}

/** Finds devices by asking each address, as broadcasts don't leave Docker. */
async function scan(range) {
  const hosts = hostsIn(range);
  say(`Looking for devices at ${hosts.length} addresses...`);
  const found = new Set();
  const worker = async next => {
    for (const host of next) {
      const [kasa, login] = await Promise.all([
        new Promise(resolve => {
          const socket = connect({ host, port: PORT });
          const finish = isOpen => {
            socket.destroy();
            resolve(isOpen);
          };
          socket.setTimeout(3_000, () => finish(false));
          socket.once('connect', () => finish(true));
          socket.once('error', () => finish(false));
        }),
        askLoginDevice(host),
      ]);
      if (kasa || login) found.add(host);
    }
  };
  // Few at a time and twice, as a real device was missed by a faster scan.
  for (let round = 1; round <= 2; round++) {
    const next = hosts.filter(host => !found.has(host)).values();
    await Promise.all(Array.from({ length: 32 }, () => worker(next)));
    say(`Found ${found.size} after round ${round} of 2.`);
  }
  return hosts.filter(host => found.has(host));
}

/** Whether a connection stays open, and how many there can be. */
async function hold(host, minutes) {
  const connections = [];
  let refusedWith;
  try {
    for (let i = 0; i < 5; i++) {
      const connection = await Connection.open(host);
      connections.push(connection);
      await connection.sysinfo();
    }
  } catch (error) {
    refusedWith = reason(error);
  }
  let atOnce = 0;
  for (const connection of connections) {
    // Whether the earlier ones still work, too.
    if (await connection.sysinfo().catch(() => undefined)) atOnce++;
    connection.close();
  }
  await wait(2_000);

  say(`Asking every 10 s for ${minutes} minutes, over one connection.`);
  say('Use the Kasa app meanwhile, and note whether it works as usual.');
  const start = performance.now();
  const drops = [];
  const times = [];
  let connection;
  while (secondsSince(start) < minutes * 60) {
    try {
      connection ??= await Connection.open(host);
      const asked = performance.now();
      await connection.sysinfo();
      times.push(msSince(asked));
    } catch (error) {
      drops.push({ afterSeconds: secondsSince(start), why: reason(error) });
      say(`  after ${Math.round(secondsSince(start))} s: ${reason(error)}`);
      connection?.close();
      connection = undefined;
    }
    await wait(10_000);
  }
  connection?.close();
  times.sort((a, b) => a - b);
  return {
    connectionsAtOnce: { tried: 5, worked: atOnce, refusedWith },
    minutes,
    polls: times.length,
    medianMs: times[Math.floor(times.length / 2)],
    slowestMs: times.at(-1),
    drops,
  };
}

/** What changes while someone uses the device by hand or in the app. */
async function watch(host) {
  const read = async () => {
    try {
      const info = await withConnection(host, c => c.sysinfo());
      return {
        on: info.relay_state,
        outlets: info.children?.map(({ state }) => state).join(''),
        brightness: info.brightness,
        // Only whether they change, not what they are.
        name: fingerprint(
          [SALT, info.alias, ...(info.children ?? []).map(c => c.alias)].join(),
        ),
        deviceId: fingerprint(info.deviceId),
        outletIds: fingerprint(info.children?.map(({ id }) => id).join()),
      };
    } catch (error) {
      return { offline: reason(error) };
    }
  };
  let before = await read();
  say('Now press it, rename it, or unplug it and plug it back in.');
  say('Watching for 3 minutes. Stop sooner with Ctrl+C, without a report.');
  const start = performance.now();
  const changes = [];
  while (secondsSince(start) < 180) {
    await wait(1_000);
    const now = await read();
    for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) {
      if (now[key] === before[key]) continue;
      const change = {
        afterSeconds: secondsSince(start),
        what: key,
        from: before[key] ?? null,
        to: now[key] ?? null,
      };
      changes.push(change);
      say(
        `  after ${Math.round(change.afterSeconds)} s: ${key} ${
          change.from
        } -> ${change.to}`,
      );
    }
    before = now;
  }
  return changes;
}

/** Fails if the device refuses, which it says in the reply. */
async function command(connection, request) {
  const reply = await connection.ask(request);
  const { context, ...modules } = request;
  for (const [module, commands] of Object.entries(modules)) {
    for (const name of Object.keys(commands)) {
      const code = reply[module]?.[name]?.err_code ?? reply[module]?.err_code;
      if (code !== 0) throw new Error(`${name} failed with error ${code}`);
    }
  }
}

/** Keeps Ctrl+C from leaving a device changed. */
async function putBackAfter(change, putBack) {
  const ignore = () => say('Wait, it is being put back first.');
  process.on('SIGINT', ignore);
  process.on('SIGTERM', ignore);
  try {
    return await change();
  } finally {
    let error;
    for (let i = 0; i < 5; i++) {
      try {
        await putBack();
        error = undefined;
        break;
      } catch (e) {
        error = e;
        await wait(2_000);
      }
    }
    say(
      error
        ? `COULD NOT PUT IT BACK (${reason(error)}). Do it in the Kasa app.`
        : 'Put back.',
    );
    if (error) process.exitCode = 1;
    process.off('SIGINT', ignore);
    process.off('SIGTERM', ignore);
  }
}

/** Switches one device or outlet, reads it, and puts it back. */
async function trySwitch(target) {
  const [host, outlet] = target.split('/');
  const info = await withConnection(host, c => c.sysinfo());
  const children = info.children ?? [];
  if (children.length ? !children[outlet - 1] : outlet !== undefined) {
    throw new UserError(
      children.length
        ? `Say which outlet, from ${host}/1 to ${host}/${children.length}`
        : 'That device has no outlets to choose from',
    );
  }
  const child = children[outlet - 1];
  const was = child ? child.state : info.relay_state;
  if (was !== 0 && was !== 1) {
    throw new UserError('That device does not say whether it is on');
  }
  const set = state =>
    withConnection(host, c =>
      command(c, {
        ...(child && { context: { child_ids: [child.id] } }),
        system: { set_relay_state: { state } },
      }),
    );
  say(`Switching '${(child ?? info).alias}' ${was ? 'off' : 'on'} for 3 s.`);
  return putBackAfter(
    async () => {
      const start = performance.now();
      await set(1 - was);
      const commandMs = msSince(start);
      const after = await withConnection(host, c => c.sysinfo());
      await wait(3_000);
      const states = i => i.children?.map(({ state }) => state);
      return {
        was,
        commandMs,
        isKnownAtOnce:
          (child ? after.children[outlet - 1].state : after.relay_state) ===
          1 - was,
        othersUnchanged:
          child &&
          states(after).every(
            (state, i) => i === outlet - 1 || state === states(info)[i],
          ),
      };
    },
    () => set(was),
  );
}

/** Whether a brightness turns a dimmer on, if it was off. */
async function tryDim(host) {
  const info = await withConnection(host, c => c.sysinfo());
  if (info.brightness === undefined || info.relay_state === undefined) {
    throw new UserError('That device is not a dimmer');
  }
  const { relay_state: was, brightness } = info;
  const setBrightness = value =>
    withConnection(host, c =>
      command(c, {
        'smartlife.iot.dimmer': { set_brightness: { brightness: value } },
      }),
    );
  const setOn = state =>
    withConnection(host, c =>
      command(c, { system: { set_relay_state: { state } } }),
    );
  const read = async () => {
    const now = await withConnection(host, c => c.sysinfo());
    return { on: now.relay_state, brightness: now.brightness };
  };
  const target = brightness > 50 ? 30 : 80;
  say(`Turning '${info.alias}' off, then setting it to ${target} %.`);
  return putBackAfter(
    async () => {
      await setOn(0);
      await wait(2_000);
      const off = await read();
      await setBrightness(target);
      await wait(2_000);
      return {
        was: { on: was, brightness },
        off,
        target,
        afterBrightness: await read(),
      };
    },
    async () => {
      await setBrightness(brightness);
      await setOn(was);
    },
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      scan: { type: 'string' },
      hold: { type: 'string' },
      minutes: { type: 'string', default: '10' },
      watch: { type: 'string' },
      switch: { type: 'string' },
      dim: { type: 'string' },
      yes: { type: 'boolean' },
    },
  });
  const { yes, scan: range } = values;
  const minutes = Number(values.minutes);
  if (!(minutes > 0)) throw new UserError('--minutes has to be a number');
  const chosen = ['hold', 'watch', 'switch', 'dim'].filter(key => values[key]);
  if (chosen.length > 1) {
    throw new UserError(`Use one of --${chosen.join(' and --')}, not both`);
  }
  if ((values.switch || values.dim) && !yes) {
    throw new UserError(
      `This cuts the power of whatever is on ${
        values.switch ?? values.dim
      }. Add --yes if that is fine.`,
    );
  }
  const target = values[chosen[0]];
  const hosts = [
    ...new Set([
      ...positionals,
      ...(range ? await scan(range) : []),
      ...(target ? [target.split('/')[0]] : []),
    ]),
  ];
  if (!hosts.length) {
    throw new UserError(
      range ? 'No devices found' : 'Give the addresses of devices, or --scan',
    );
  }
  for (const host of hosts) {
    if (!isIPv4(host)) throw new UserError(`'${host}' is not an IP address`);
  }
  const report = { node: process.version, devices: [] };
  for (const [i, host] of hosts.entries()) {
    report.devices.push(await checkDevice(host, i + 1));
  }
  if (target) {
    const [key] = chosen;
    const device = hosts.indexOf(target.split('/')[0]) + 1;
    if (report.devices[device - 1].needsLogin !== false) {
      throw new UserError(`--${key} only works without a login`);
    }
    const actions = {
      hold: () => hold(target, minutes),
      watch: () => watch(target),
      switch: () => trySwitch(target),
      dim: () => tryDim(target),
    };
    report[key] = { device, result: await actions[key]() };
  }
  return report;
}

try {
  const report = await main();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  say(
    error instanceof UserError || error.code?.startsWith('ERR_PARSE_ARGS')
      ? `Error: ${error.message}`
      : `Error: ${reason(error)}`,
  );
  process.exitCode = 1;
}
