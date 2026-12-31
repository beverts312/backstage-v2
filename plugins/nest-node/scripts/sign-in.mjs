/* eslint-disable no-console */
// Signs in to a Google account with Nest thermostats, and prints the settings
// for the backend. See "Connecting an account" in plugins/nest-node/README.md.
//
//   node plugins/nest-node/scripts/sign-in.mjs

import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const REDIRECT_URI = 'https://www.google.com';

let hidden = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) {
      process.stdout.write(chunk, encoding);
    }
    done();
  },
});
const input = createInterface({
  input: process.stdin,
  output,
  terminal: process.stdin.isTTY,
});
const lines = input[Symbol.asyncIterator]();

async function ask(question, options = {}) {
  process.stdout.write(question);
  hidden = options.hidden ?? false;
  const { value, done } = await lines.next();
  if (hidden) {
    process.stdout.write('\n');
  }
  hidden = false;
  if (done || !value.trim()) {
    throw new Error('Nothing was entered');
  }
  return value.trim();
}

async function request(what, url, init) {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason =
      body.error_description ?? body.error?.message ?? body.error ?? '';
    throw new Error(`${what} failed with ${response.status}: ${reason}`);
  }
  return body;
}

/** From the address that Google ends on, or the code itself. */
function codeOf(answer) {
  if (!URL.canParse(answer)) {
    return answer;
  }
  const params = new URL(answer).searchParams;
  const code = params.get('code');
  if (!code) {
    throw new Error(
      `There is no code in that address${
        params.has('error') ? `: ${params.get('error')}` : ''
      }`,
    );
  }
  return code;
}

async function main() {
  const projectId = await ask('Device Access project ID: ');
  const clientId = await ask('OAuth client ID: ');
  const clientSecret = await ask('OAuth client secret (not shown): ', {
    hidden: true,
  });

  const link = new URL(
    `https://nestservices.google.com/partnerconnections/${encodeURIComponent(
      projectId,
    )}/auth`,
  );
  link.search = new URLSearchParams({
    redirect_uri: REDIRECT_URI,
    access_type: 'offline',
    prompt: 'consent',
    client_id: clientId,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/sdm.service',
  }).toString();
  console.log(
    `\nOpen this with the account that owns the home, and allow access:\n\n${link}\n`,
  );
  const code = codeOf(
    await ask('Then paste the whole address of the page you end on: '),
  );

  const tokens = await request(
    'Signing in',
    'https://www.googleapis.com/oauth2/v4/token',
    {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: REDIRECT_URI,
      }),
    },
  );
  if (!tokens.refresh_token) {
    throw new Error('Google gave no refresh token. Run this again');
  }

  // Google sends no events until this was done once.
  const { devices = [] } = await request(
    'Listing the devices',
    `https://smartdevicemanagement.googleapis.com/v1/enterprises/${encodeURIComponent(
      projectId,
    )}/devices`,
    { headers: { Authorization: `Bearer ${tokens.access_token}` } },
  );
  const thermostats = devices.filter(({ type }) =>
    type?.endsWith('.THERMOSTAT'),
  );
  console.log(`\nSigned in. Thermostats: ${thermostats.length}`);
  for (const { traits, parentRelations } of thermostats) {
    const name = traits?.['sdm.devices.traits.Info']?.customName;
    console.log(
      `- ${name || parentRelations?.[0]?.displayName || 'without a name'}`,
    );
  }
  if (!thermostats.length) {
    console.log('Open the link again, and allow access to the thermostats.');
  }
  console.log(`
Settings for the backend. Keep them secret:

NEST_PROJECT_ID=${projectId}
NEST_CLIENT_ID=${clientId}
NEST_CLIENT_SECRET=${clientSecret}
NEST_REFRESH_TOKEN=${tokens.refresh_token}`);
}

main()
  .catch(error => {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => input.close());
