import { expect, Page, test } from '@playwright/test';

/**
 * The ring plugin against its dev app and packages/dev-backend, which has a fake
 * Ring with a linked account. Nothing here asks the real one.
 *
 * Each test makes the events that it needs, so they can run again on the same backend.
 */

const BACKEND = 'http://localhost:7023';
const FAKE = `${BACKEND}/fixtures/ring`;
const DOORBELL_ID = 'ava1.ring.device.FAKE-Doorbell';
const DOORBELL = '/catalog/default/device/ring-doorbell-b980a7b36897';

// The camera of the live test is another page of this browser. Without this, it would
// have to look up the names that Chrome gives to local addresses.
test.use({
  launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] },
});

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const as = (user: string) => ({
  Authorization: `Bearer mock-user-token:${JSON.stringify({
    sub: `user:default/${user}`,
  })}`,
});

/** Makes something happen at the doorbell. Its recording is there `seconds` later. */
async function trigger(page: Page, event: object) {
  const answer = await page.request.post(`${FAKE}/trigger/${DOORBELL_ID}`, {
    data: { seconds: 1, ...event },
  });
  expect(answer.status()).toBe(204);
}

/** The table of events, and not that of exports. */
const events = (page: Page) =>
  page.getByRole('grid').filter({ hasText: 'Length' });
const newest = (page: Page) => events(page).getByRole('row').nth(1);

/** Opens the doorbell's events after a person was there, whose event is the newest. */
async function openNewEvent(page: Page, user: string) {
  const since = Date.now();
  await trigger(page, { type: 'motion', detection: 'person' });
  // The backend keeps a list for 10 seconds, and an open page looks every 30.
  await expect
    .poll(async () => {
      const answer = await page.request.get(
        `${BACKEND}/api/ring/events?deviceId=${DOORBELL_ID}`,
        { headers: as('admin') },
      );
      return Date.parse((await answer.json()).items?.[0]?.start);
    })
    .toBeGreaterThanOrEqual(since);
  await signInTo(page, user, `${DOORBELL}/events`);
  await expect(newest(page)).toContainText('Motion: person');
}

/** Plays a test pattern as the camera of each live session, for `durationMs`. */
async function playCamera(page: Page, durationMs: number) {
  const camera = await page.context().newPage();
  await camera.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const context = canvas.getContext('2d')!;
    setInterval(() => {
      context.fillStyle = `hsl(${Date.now() / 20}, 50%, 50%)`;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }, 40);
    const sound = new AudioContext().createMediaStreamDestination();
    Object.assign(window, {
      answer: async (sdp: string, ms: number) => {
        const connection = new RTCPeerConnection();
        await connection.setRemoteDescription({ type: 'offer', sdp });
        const media = canvas.captureStream(25);
        for (const track of [
          ...media.getVideoTracks(),
          ...sound.stream.getAudioTracks(),
        ]) {
          connection.addTrack(track, media);
        }
        await connection.setLocalDescription(await connection.createAnswer());
        await new Promise<void>(resolve => {
          const check = () =>
            connection.iceGatheringState === 'complete' && resolve();
          connection.onicegatheringstatechange = check;
          check();
        });
        setTimeout(() => connection.close(), ms);
        return connection.localDescription!.sdp;
      },
    });
  });
  // The backend still starts each session at the fake Ring, which has no video.
  await page.route(/\/api\/smart-home\/devices\/.+\/live$/, async route => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const { offer } = route.request().postDataJSON();
    const answer = await camera.evaluate(
      ([sdp, ms]) => (window as any).answer(sdp, ms),
      [offer, durationMs] as const,
    );
    await route.fulfill({
      response,
      json: { ...(await response.json()), answer, durationMs },
    });
  });
  await page.bringToFront();
}

test.describe('ring', () => {
  // The tests share one fake account.
  test.describe.configure({ mode: 'serial' });

  // The backend answers before the devices are in its catalog, and pages don't look again.
  test.beforeAll(async ({ request }) => {
    await expect
      .poll(
        async () => {
          const answer = await request.get(
            `${BACKEND}/api/catalog/entities/by-name/device/default/ring-doorbell-b980a7b36897`,
            { headers: as('admin') },
          );
          return answer.status();
        },
        { timeout: 60_000 },
      )
      .toBe(200);
  });

  // Harmless: a list changed size while it was being positioned. But the dev server
  // would cover the page with it.
  test.beforeEach(({ context }) =>
    context.addInitScript(() =>
      window.addEventListener('error', event => {
        if (event.message.startsWith('ResizeObserver loop')) {
          event.stopImmediatePropagation();
        }
      }),
    ),
  );

  test('a doorbell press shows at once, and is listed when it is over', async ({
    page,
  }) => {
    const subscribed = new Promise<void>(resolve => {
      page.on('websocket', socket =>
        socket.on('framesent', ({ payload }) => {
          if (/"subscribe".*"ring"/.test(String(payload))) {
            resolve();
          }
        }),
      );
    });
    await signInTo(page, 'Ada Admin', '/ring');
    await expect(
      page.getByRole('link', { name: 'smart home page' }),
    ).toHaveAttribute('href', /\/smart-home\?vendor=Ring$/);
    await expect(newest(page)).toBeVisible();
    const before = await newest(page).innerText();

    // A press before that would only be seen in the next list.
    await subscribed;
    await trigger(page, { type: 'ding' });
    // Well under the 30 seconds after which it looks anyway, so signals work.
    await expect(page.getByText(/^Doorbell press at Front door, /)).toBeVisible(
      { timeout: 10_000 },
    );
    await expect
      .poll(() => newest(page).innerText(), { timeout: 45_000 })
      .not.toBe(before);
    await expect(newest(page)).toContainText('Doorbell press');
  });

  test('an admin sees the snapshot of an event', async ({ page }) => {
    await openNewEvent(page, 'Ada Admin');
    await newest(page)
      .getByRole('button', { name: /^Show the snapshot from/ })
      .click();
    const image = page.getByRole('dialog').getByAltText(/^Snapshot/);
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('an admin exports a recording and imports it, and it plays', async ({
    page,
  }) => {
    await openNewEvent(page, 'Ada Admin');
    const dialog = page.getByRole('dialog');
    const choose = async () => {
      // The box itself is hidden, and its label takes the click.
      await newest(page).locator('label').click();
      await page.getByRole('button', { name: 'Export', exact: true }).click();
    };
    await choose();
    await dialog.getByText('Import as media assets').click();
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(
      dialog.getByText('1 recording will be exported and imported'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    const asset = newest(page).getByRole('link', { name: 'Media asset' });
    await expect(asset).toBeVisible({ timeout: 45_000 });

    // It isn't copied twice.
    await choose();
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(
      dialog.getByText('1 recording had been exported before'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).last().click();

    await asset.click();
    await expect(page).toHaveURL(/\/catalog\/default\/mediaasset\//);
    const video = page.locator('video');
    await video.evaluate(async (element: HTMLVideoElement) => {
      element.muted = true;
      await element.play();
    });
    await expect
      .poll(() => video.evaluate((e: HTMLVideoElement) => e.currentTime))
      .toBeGreaterThan(0.2);
  });

  test('an admin sees the last snapshot, and motion at once', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', DOORBELL);
    await page.getByRole('button', { name: 'Show last snapshot' }).click();
    const image = page.getByAltText(/^Snapshot/);
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    // The reading, and not only the last event.
    await trigger(page, { type: 'motion' });
    await expect(
      page.getByRole('group', { name: 'Readings', exact: true }),
    ).toContainText('Detected', { timeout: 10_000 });
  });

  test('an admin watches live from one session to the next', async ({
    page,
  }) => {
    // A session is renewed 8 seconds before its end.
    await playCamera(page, 12_000);
    const requests: string[] = [];
    page.on('request', request => {
      if (/\/live(\/|$)/.test(new URL(request.url()).pathname)) {
        requests.push(request.method());
      }
    });
    const count = (method: string) =>
      requests.filter(one => one === method).length;
    await signInTo(page, 'Ada Admin', DOORBELL);
    await page.getByRole('button', { name: 'Watch live' }).click();
    const video = page.getByLabel('Live video').last();
    const time = () =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime);
    await expect.poll(time).toBeGreaterThan(0.5);

    // The first one is over when the third one starts.
    await expect.poll(() => count('POST')).toBeGreaterThan(2);
    await expect(page.getByLabel('Live video')).toHaveCount(1);
    const now = await time();
    await expect.poll(time).not.toBe(now);
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);

    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
      .last()
      .click();
    await expect.poll(() => count('DELETE')).toBe(count('POST'));
  });

  test('a reader sees events, but no images and no exports', async ({
    page,
  }) => {
    await openNewEvent(page, 'Alice Owner');
    await expect(events(page).getByRole('checkbox')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /snapshot|^Export$/ }),
    ).toHaveCount(0);
    await page.goto(DOORBELL);
    await expect(page.getByText(/^(Motion|Doorbell press) /)).toBeVisible();
    await expect(
      page.getByRole('button', { name: /snapshot|Watch live/ }),
    ).toHaveCount(0);

    // Nor when they ask the backend.
    const headers = as('alice');
    const at = encodeURIComponent(new Date().toISOString());
    const device = `${BACKEND}/api/smart-home/devices/default/ring-doorbell-b980a7b36897`;
    const answers = await Promise.all([
      page.request.get(
        `${BACKEND}/api/ring/devices/${DOORBELL_ID}/snapshot?at=${at}`,
        { headers },
      ),
      page.request.get(`${device}/snapshot`, { headers }),
      page.request.post(`${device}/live`, { headers, data: { offer: 'v=0' } }),
      page.request.get(`${BACKEND}/api/ring/exports`, { headers }),
    ]);
    expect(answers.map(answer => answer.status())).toEqual([
      403, 403, 403, 403,
    ]);
  });

  test('others see nothing of it', async ({ page }) => {
    await signInTo(page, 'Bob Reader', '/ring');
    await expect(page.getByText(/not allowed to see/).first()).toBeVisible();
    await expect(page.getByRole('grid')).toHaveCount(0);
    const answer = await page.request.get(`${BACKEND}/api/ring/events`, {
      headers: as('bob'),
    });
    expect(answer.status()).toBe(403);
  });

  // The last one, as nothing from before the account is linked can be seen.
  test('an admin unlinks the account and links it again', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/ring');
    await page.getByRole('button', { name: 'Unlink account' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Unlink/ })
      .click();
    await expect(page.getByText('No Ring account is linked')).toBeVisible();

    // As if the app was added at Ring.
    await page.goto(`${FAKE}/link`);
    await expect(page).toHaveURL(/\/ring\/link\?/);
    await page.getByRole('button', { name: 'Link account' }).click();
    await expect(page).toHaveURL(/\/ring$/);
    await expect(page.getByText('A Ring account is linked')).toBeVisible();
    await expect(
      page.getByRole('row').filter({ hasText: 'Front door' }).first(),
    ).toBeVisible();
  });
});
