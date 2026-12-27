/*
 * Shows what Govee's cloud says about the lights in an account, for when one is
 * missing or behaves oddly. It needs only Node.js 22 or later, and the API key in
 * GOVEE_API_KEY. docs/real-lights.md explains how to run it.
 *
 *   check-real-lights.mjs [--change NAME | --watch NAME]
 *
 * Nothing is changed without --change, which dims one light and puts it back.
 * Names are only shown on stderr. The report, on stdout, has no names,
 * API key or device IDs, so it can be shared.
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { env } = process;
const API =
  env.GOVEE_CHECK_API_URL ?? 'https://openapi.api.govee.com/router/api/v1';
/** Tests use shorter waits. */
const SPEED = Number(env.GOVEE_CHECK_SPEED ?? 1);
const wait = ms => sleep(ms / SPEED);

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

async function checkCloud({ change, watch }) {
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

async function main() {
  const { values } = parseArgs({
    options: { change: { type: 'string' }, watch: { type: 'string' } },
  });
  if (values.change && values.watch) {
    throw new UserError('Use --change or --watch, not both');
  }
  return checkCloud(values);
}

try {
  const report = await main();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  say(
    error instanceof UserError || error.code?.startsWith('ERR_PARSE_ARGS')
      ? `Error: ${error.message}`
      : error.stack,
  );
  process.exitCode = 1;
}
