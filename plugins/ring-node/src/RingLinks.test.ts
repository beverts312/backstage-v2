import { MemoryLinkStore } from './testUtils/MemoryLinkStore';
import { RingLinkError, unavailable } from './errors';
import { RingLink, RingLinks } from './RingLinks';

const HOUR = 3600_000;
const KEY = 'k'.repeat(32);

function setup(options: { store?: MemoryLinkStore; tokenKey?: string } = {}) {
  const clock = { now: 1_000 * HOUR };
  const store = options.store ?? new MemoryLinkStore();
  let count = 1;
  const refresh = jest.fn(async (link: RingLink) => {
    if (link.refreshToken !== `refresh-${count}`) {
      throw new RingLinkError('expired');
    }
    count++;
    return {
      accessToken: `access-${count}`,
      refreshToken: `refresh-${count}`,
      expiresAt: clock.now + 4 * HOUR,
    };
  });
  const create = (tokenKey = KEY) => {
    const links = new RingLinks({ tokenKey, refresh, now: () => clock.now });
    links.useStore(store);
    return links;
  };
  const link: RingLink = {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: clock.now + 4 * HOUR,
    accountId: 'account',
    hardwareId: 'hardware',
    linkedAt: clock.now,
    refreshedAt: clock.now,
  };
  return { clock, store, refresh, create, links: create(), link };
}

describe('RingLinks', () => {
  it('keeps the link encrypted, and forgets it', async () => {
    const { links, link, store, refresh, create } = setup();
    await expect(links.get()).rejects.toMatchObject({ reason: 'not-linked' });
    expect(await links.getStatus()).toBe('not-linked');

    await links.set(link);
    expect(store.value).not.toMatch(/access|refresh|account/);
    expect(await links.get()).toEqual(link);
    expect(await create().get()).toEqual(link);
    expect(await links.getStatus()).toBe('linked');
    expect(refresh).not.toHaveBeenCalled();

    expect(await links.forget(() => false)).toBe(false);
    expect(await links.getStatus()).toBe('linked');
    expect(await links.forget()).toBe(true);
    expect(store.value).toBeUndefined();
    await expect(links.get()).rejects.toMatchObject({ reason: 'not-linked' });
  });

  it('refreshes once for all who ask, in every backend', async () => {
    const { links, link, clock, refresh, create } = setup();
    await links.set(link);
    clock.now += 4 * HOUR;
    const other = create();
    const all = await Promise.all([
      links.get(),
      links.get(),
      other.get(),
      other.get(),
    ]);
    expect(all.map(l => l.accessToken)).toEqual(Array(4).fill('access-2'));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(all[0]).toMatchObject({ linkedAt: link.linkedAt });
  });

  it('refreshes a token that Ring refuses', async () => {
    const { links, link, refresh } = setup();
    await links.set(link);
    const all = await Promise.all([
      links.get('access-1'),
      links.get('access-1'),
    ]);
    expect(all.map(l => l.accessToken)).toEqual(['access-2', 'access-2']);
    expect((await links.get('access-1')).accessToken).toBe('access-2');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('stores a new token before it is used, and again if that failed', async () => {
    const { links, link, clock, store, refresh, create } = setup();
    await links.set(link);
    clock.now += 4 * HOUR;
    store.failOnce = true;
    await expect(links.get()).rejects.toThrow('The database is gone');
    expect((await links.get()).accessToken).toBe('access-2');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect((await create().get()).refreshToken).toBe('refresh-2');
  });

  it('keeps the old token if a refresh fails', async () => {
    const { links, link, clock, store, refresh } = setup();
    await links.set(link);
    const before = store.value;
    clock.now += 4 * HOUR;
    refresh.mockRejectedValueOnce(unavailable('it is down'));
    await expect(links.get()).rejects.toThrow('it is down');
    expect(store.value).toBe(before);
    expect(await links.getStatus()).toBe('linked');
    expect((await links.get()).accessToken).toBe('access-2');
  });

  it('says that a link has expired, and does not ask again', async () => {
    const { links, link, clock, refresh } = setup();
    await links.set({ ...link, refreshToken: 'old' });
    clock.now += 4 * HOUR;
    await expect(links.get()).rejects.toMatchObject({ reason: 'expired' });
    await expect(links.get()).rejects.toMatchObject({ reason: 'expired' });
    await links.keepAlive();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(await links.getStatus()).toBe('expired');

    await links.set(link);
    expect(await links.getStatus()).toBe('linked');
  });

  it('refreshes a link every day, also if nobody uses it', async () => {
    const { links, link, clock, refresh } = setup();
    await links.keepAlive();
    await links.set(link);
    clock.now += 23 * HOUR;
    await links.keepAlive();
    expect(refresh).not.toHaveBeenCalled();
    clock.now += 2 * HOUR;
    await links.keepAlive();
    await links.keepAlive();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('gives a fresh token while the link is kept alive', async () => {
    const { links, link, clock } = setup();
    await links.set(link);
    clock.now += 5 * HOUR;
    // This needs no refresh, but the other does.
    const keeping = links.keepAlive();
    await Promise.resolve();
    expect((await links.get()).accessToken).toBe('access-2');
    await keeping;
  });

  it('says so if the key was changed', async () => {
    const { links, link, create } = setup();
    await links.set(link);
    const other = create('x'.repeat(32));
    expect(await other.getStatus()).toBe('not-linked');
    await expect(other.get()).rejects.toThrow(/ring\.tokenKey was changed/);
  });

  it('needs a store', async () => {
    const links = new RingLinks({ tokenKey: KEY, refresh: jest.fn() });
    expect(await links.getStatus()).toBe('not-linked');
    await expect(links.get()).rejects.toThrow(/ring-backend/);
  });
});
