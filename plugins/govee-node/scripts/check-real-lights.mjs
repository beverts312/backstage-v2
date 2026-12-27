/*
 * Checks what real Govee lights do, for
 * https://github.com/beverts312/backstage-v2/issues/230. It needs only Node.js
 * 22 or later. docs/real-lights.md explains how to run it.
 *
 *   cloud [--change NAME | --watch NAME]
 *     What Govee's cloud says about the lights in the account. Needs the
 *     API key in GOVEE_API_KEY.
 *   local [ADDRESS...] [--change ADDRESS]
 *     Whether lights with LAN Control on answer from here.
 *
 * Nothing is changed without --change, which dims one light and puts it back.
 * Names and addresses are only shown on stderr. The report, on stdout, has
 * neither those nor the API key or device IDs, so it can be shared.
 */
import { randomUUID } from 'node:crypto';
import dgram from 'node:dgram';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { env } = process;
const API =
  env.GOVEE_CHECK_API_URL ?? 'https://openapi.api.govee.com/router/api/v1';
const [SCAN_PORT, REPLY_PORT, COMMAND_PORT] = (
  env.GOVEE_CHECK_PORTS ?? '4001,4002,4003'
)
  .split(',')
  .map(Number);
/** Tests use shorter waits. */
const SPEED = Number(env.GOVEE_CHECK_SPEED ?? 1);
const wait = ms => sleep(ms / SPEED);

const MULTICAST = '239.255.255.250';
const LIGHT_TYPE = 'devices.types.light';
/** The only capabilities whose values are in the report. */
const KNOWN = [
  'powerSwitch',
  'brightness',
  'colorRgb',
  'colorTemperatureK',
  'online',
];
const LIMIT_HEADER = /limit|retry-after/i;

const say = text => process.stderr.write(`${text}\n`);
const secondsSince = start =>
  Math.round((performance.now() - start) * SPEED) / 1000;

class UserError extends Error {}

/* The cloud */

let requests = 0;

async function ask(method, path, payload) {
  requests++;
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'govee-api-key': env.GOVEE_API_KEY,
      },
      ...(payload && {
        body: JSON.stringify({ requestId: randomUUID(), payload }),
      }),
      // A redirect would send the key somewhere else.
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new UserError(
      `Govee's cloud can't be reached: ${error.cause?.code ?? error.name}`,
    );
  }
  const answer = await response.json().catch(() => ({}));
  const status = response.status === 200 ? answer.code : response.status;
  if (status === 401 || status === 403) {
    throw new UserError('Govee refused the API key');
  }
  return {
    status: status ?? 200,
    answer,
    limits: Object.fromEntries(
      [...response.headers].filter(([name]) => LIMIT_HEADER.test(name)),
    ),
  };
}

const getState = async ({ sku, device }) => {
  const { status, answer, limits } = await ask('POST', '/device/state', {
    sku,
    device,
  });
  const capabilities = answer.payload?.capabilities ?? [];
  return {
    status,
    limits,
    capabilities,
    values: Object.fromEntries(
      capabilities
        .filter(({ instance }) => KNOWN.includes(instance))
        .map(({ instance, state }) => [instance, state?.value]),
    ),
  };
};

/** What a device can do, without names of scenes and the like. */
const describe = device => ({
  type: device.type,
  capabilities: (device.capabilities ?? []).map(
    ({ type, instance, parameters }) => ({
      type,
      instance,
      ...(KNOWN.includes(instance) && {
        dataType: parameters?.dataType,
        range: parameters?.range,
      }),
    }),
  ),
});

function findByName(devices, name) {
  const found = devices.filter(
    ({ deviceName }) =>
      deviceName?.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  if (found.length !== 1) {
    throw new UserError(
      `${
        found.length || 'No'
      } lights are called '${name}'. Use a name from the list above.`,
    );
  }
  return found[0];
}

const other = brightness => (brightness > 50 ? 30 : 80);

/** How long the cloud takes to know a change that was made through it. */
async function changeInCloud(device) {
  const { values } = await getState(device);
  if (values.powerSwitch !== 1 || !values.brightness) {
    throw new UserError(
      'Turn that light on first, and check that it can be dimmed',
    );
  }
  const { type } = device.capabilities.find(c => c.instance === 'brightness');
  const set = value =>
    ask('POST', '/device/control', {
      sku: device.sku,
      device: device.device,
      capability: { type, instance: 'brightness', value },
    });
  const target = other(values.brightness);
  say(`Setting the brightness to ${target}. It is put back after.`);
  const start = performance.now();
  try {
    const { status, answer, limits } = await set(target);
    const report = {
      command: { status, state: answer.capability?.state?.status, limits },
      commandSeconds: secondsSince(start),
      stateKnownAfterSeconds: null,
    };
    for (let i = 0; i < 12; i++) {
      const state = await getState(device);
      if (state.values.brightness === target) {
        report.stateKnownAfterSeconds = secondsSince(start);
        break;
      }
      await wait(2_500);
    }
    return report;
  } finally {
    const { status } = await set(values.brightness);
    say(
      status === 200
        ? 'Put back.'
        : `Could not put it back: status ${status}. It was ${values.brightness}.`,
    );
  }
}

/** What the cloud notices of what the user does elsewhere. */
async function watchCloud(device) {
  let { values: before } = await getState(device);
  say('Now change it, in the Govee Home app or by unplugging it.');
  say('Watching for 3 minutes. Stop sooner with Ctrl+C, without a report.');
  const start = performance.now();
  const changes = [];
  while (secondsSince(start) < 180) {
    await wait(5_000);
    const { status, values } = await getState(device);
    if (status !== 200) {
      changes.push({ afterSeconds: secondsSince(start), status });
      continue;
    }
    for (const key of KNOWN) {
      if (values[key] !== before[key]) {
        const change = { from: before[key], to: values[key] };
        changes.push({
          afterSeconds: secondsSince(start),
          what: key,
          ...change,
        });
        say(
          `  after ${Math.round(secondsSince(start))} s: ${key} ${
            change.from
          } -> ${change.to}`,
        );
      }
    }
    before = values;
  }
  return changes;
}

async function cloud({ change, watch }) {
  if (!env.GOVEE_API_KEY) {
    throw new UserError('GOVEE_API_KEY is not set');
  }
  const { status, answer, limits } = await ask('GET', '/user/devices');
  if (status !== 200 || !Array.isArray(answer.data)) {
    throw new UserError(`Govee answered the list with status ${status}`);
  }
  const lights = answer.data.filter(({ type }) => type === LIGHT_TYPE);
  const report = {
    list: { status, limits },
    otherDeviceTypes: answer.data
      .filter(({ type }) => type !== LIGHT_TYPE)
      .map(({ type }) => type ?? null),
    lights: [],
  };
  for (const [index, device] of lights.entries()) {
    say(`Light ${index + 1}: ${device.deviceName} (${device.sku})`);
    const state = await getState(device);
    report.lights.push({
      light: index + 1,
      model: device.sku,
      ...describe(device),
      sendsEvents: Boolean(
        device.capabilities?.some(
          ({ type }) => type === 'devices.capabilities.event',
        ),
      ),
      state: {
        status: state.status,
        limits: state.limits,
        values: state.values,
        otherInstances: state.capabilities
          .map(({ instance }) => instance)
          .filter(instance => !KNOWN.includes(instance)),
      },
    });
  }
  const chosen = change ?? watch;
  if (chosen) {
    const device = findByName(lights, chosen);
    const light = lights.indexOf(device) + 1;
    if (change) {
      report.change = { light, ...(await changeInCloud(device)) };
    } else {
      report.watch = { light, changes: await watchCloud(device) };
    }
  }
  report.requests = requests;
  return report;
}

/* Local control */

const encode = (cmd, data) => JSON.stringify({ msg: { cmd, data } });

async function openSocket() {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: false });
  await new Promise((resolve, reject) => {
    socket.once('error', error =>
      reject(
        new UserError(
          error.code === 'EADDRINUSE'
            ? `Something else on this machine uses UDP port ${REPLY_PORT}, such as Home Assistant or Homebridge`
            : `Can't listen on UDP port ${REPLY_PORT}: ${error.code}`,
        ),
      ),
    );
    socket.bind(REPLY_PORT, resolve);
  });
  return socket;
}

async function local(addresses, { change }) {
  const socket = await openSocket();
  const sendErrors = new Set();
  const listeners = new Set();
  socket.on('error', error => sendErrors.add(error.code));
  socket.on('message', (message, { address }) => {
    try {
      const { cmd, data } = JSON.parse(message.toString('utf8')).msg;
      listeners.forEach(listener => listener({ cmd, data, address }));
    } catch {
      // Not from a light.
    }
  });
  const send = (cmd, data, port, address) =>
    socket.send(encode(cmd, data), port, address, error => {
      if (error) {
        sendErrors.add(error.code);
      }
    });
  /** All answers that come within a time, or until there are enough. */
  const collect = async (cmd, ms, ask_, enough = Infinity) => {
    const answers = [];
    const start = performance.now();
    let done;
    const complete = new Promise(resolve => {
      done = resolve;
    });
    const listener = answer => {
      if (answer.cmd === cmd && answer.data) {
        answers.push({ ...answer, ms: Math.round(performance.now() - start) });
        if (answers.length >= enough) {
          done();
        }
      }
    };
    listeners.add(listener);
    ask_();
    await Promise.race([complete, wait(ms)]);
    listeners.delete(listener);
    return answers;
  };

  const found = new Map();
  const lightOf = (address, model) => {
    if (!found.has(address)) {
      found.set(address, { light: found.size + 1, model });
    }
    return found.get(address);
  };
  const scan = async to => {
    const answers = await collect('scan', 3_000, () =>
      send('scan', { account_topic: 'reserve' }, SCAN_PORT, to),
    );
    const seen = new Set();
    return answers
      .filter(({ data }) => data.ip && !seen.has(data.ip) && seen.add(data.ip))
      .map(({ data, address }) => {
        const { light, model } = lightOf(data.ip, data.sku);
        say(`  light ${light}: ${data.ip} (${model})`);
        return { light, senderIsLight: address === data.ip };
      });
  };

  try {
    say('Looking for lights by multicast:');
    const report = { multicast: await scan(MULTICAST), direct: [], lights: [] };
    if (!report.multicast.length) {
      say('  none answered');
    }
    for (const [index, address] of addresses.entries()) {
      say(`Asking ${address}:`);
      const answers = await scan(address);
      if (!answers.length) {
        say('  no answer');
      }
      report.direct.push({ given: index + 1, answers });
    }

    const status = (address, ms = 2_000) =>
      collect(
        'devStatus',
        ms,
        () => send('devStatus', {}, COMMAND_PORT, address),
        1,
      );
    for (const [address, { light, model }] of found) {
      say(`Getting the state of light ${light} 10 times`);
      const times = [];
      let state;
      let senderIsLight;
      for (let i = 0; i < 10; i++) {
        const [answer] = await status(address);
        if (answer) {
          times.push(answer.ms);
          state = answer.data;
          senderIsLight = answer.address === address;
        }
        await wait(200);
      }
      report.lights.push({
        light,
        model,
        answered: `${times.length} of 10`,
        ...(times.length && { slowestMs: Math.max(...times), senderIsLight }),
        state,
      });
    }

    if (found.size > 1) {
      say('Getting the state of all lights at once');
      const answers = await collect(
        'devStatus',
        3_000,
        () =>
          [...found.keys()].forEach(address =>
            send('devStatus', {}, COMMAND_PORT, address),
          ),
        found.size,
      );
      report.together = {
        asked: found.size,
        answered: answers.length,
        // If this is less than what answered, they can't be told apart.
        senders: new Set(answers.map(({ address }) => address)).size,
      };
    }

    if (change) {
      if (!found.has(change)) {
        throw new UserError(`No light answered from ${change}`);
      }
      const [before] = await status(change);
      if (before?.data.onOff !== 1) {
        throw new UserError('Turn that light on first');
      }
      const { brightness } = before.data;
      const target = other(brightness);
      const set = value => send('brightness', { value }, COMMAND_PORT, change);
      say(`Setting the brightness to ${target}. It is put back after.`);
      const start = performance.now();
      report.change = {
        light: found.get(change).light,
        stateKnownAfterSeconds: null,
      };
      try {
        set(target);
        while (secondsSince(start) < 15) {
          const [answer] = await status(change);
          if (answer?.data.brightness === target) {
            report.change.stateKnownAfterSeconds = secondsSince(start);
            break;
          }
          await wait(500);
        }
      } finally {
        set(brightness);
        await wait(1_000);
        say('Put back.');
      }
    }
    return { ...report, sendErrors: [...sendErrors] };
  } finally {
    socket.close();
  }
}

/* The command line */

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { change: { type: 'string' }, watch: { type: 'string' } },
  });
  const [mode, ...addresses] = positionals;
  if (
    mode === 'cloud' &&
    !addresses.length &&
    !(values.change && values.watch)
  ) {
    return cloud(values);
  }
  if (mode === 'local' && values.watch === undefined) {
    return local(
      values.change ? [...new Set([...addresses, values.change])] : addresses,
      values,
    );
  }
  throw new UserError(
    'Usage: cloud [--change NAME | --watch NAME], or local [ADDRESS...] [--change ADDRESS]',
  );
}

try {
  const report = await main();
  process.stdout.write(
    `${JSON.stringify({ platform: process.platform, ...report }, null, 2)}\n`,
  );
} catch (error) {
  say(
    error instanceof UserError || error.code?.startsWith('ERR_PARSE_ARGS')
      ? `Error: ${error.message}`
      : error.stack,
  );
  process.exitCode = 1;
}
