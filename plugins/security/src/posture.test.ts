import { Entity } from '@backstage/catalog-model';
import { PostureLoader } from './posture';
import { entityPosture, failure, mockApi, summary } from './__testUtils__';

const entityOf = (kind: string, name = 'thing'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name },
  spec: {},
});

/** What the filter says in the end, as React would call it. */
async function visible(loader: PostureLoader, entity: Entity) {
  for (;;) {
    try {
      return loader.isVisible(entity);
    } catch (e) {
      if (!(e instanceof Promise)) {
        throw e;
      }
      await e;
    }
  }
}

afterEach(() => jest.useRealTimers());

describe('PostureLoader', () => {
  it.each([
    ['nothing at all', entityPosture(), false],
    [
      'a policy that was not evaluated',
      entityPosture({ policies: { notEvaluated: 1 } }),
      true,
    ],
    ['a CVE', entityPosture({ vulnerabilities: { low: 1 } }), true],
    [
      'a scan, but no policies',
      entityPosture({ lastScannedAt: '2027-01-01T00:00:00Z' }),
      true,
    ],
    [
      'a scan that failed',
      { ...entityPosture(), scans: [{ source: 's', scope: 'config' }] },
      true,
    ],
  ])('for a resource with %s', async (_, posture, expected) => {
    const api = mockApi({ getEntityPosture: async () => posture });
    expect(await visible(new PostureLoader(api), entityOf('Resource'))).toBe(
      expected,
    );
    expect(api.getApplicationPosture).not.toHaveBeenCalled();
  });

  it.each(['System', 'Component'])(
    'shows a %s if only a part has something',
    async kind => {
      const own = summary();
      const application = (parts: ReturnType<typeof summary>[]) => ({
        summary: own,
        hasHiddenParts: true,
        parts: [own, ...parts],
      });
      const loaderWith = (parts: ReturnType<typeof summary>[]) =>
        new PostureLoader(
          mockApi({ getApplicationPosture: async () => application(parts) }),
        );
      expect(await visible(loaderWith([summary()]), entityOf(kind))).toBe(
        false,
      );
      expect(
        await visible(
          loaderWith([summary({ policies: { pass: 1 } })]),
          entityOf(kind),
        ),
      ).toBe(true);
    },
  );

  it('does not ask about other kinds', async () => {
    const api = mockApi();
    const loader = new PostureLoader(api);
    expect(loader.isVisible(entityOf('User'))).toBe(false);
    expect(loader.isVisible(entityOf('API'))).toBe(false);
    expect(api.getEntityPosture).not.toHaveBeenCalled();
  });

  it.each([
    [403, false],
    [404, false],
    [500, true],
  ])('on a %d', async (code, expected) => {
    const api = mockApi({
      getEntityPosture: async () => {
        throw await failure(code);
      },
    });
    expect(await visible(new PostureLoader(api), entityOf('Resource'))).toBe(
      expected,
    );
  });

  it('hides an application if either answer is refused', async () => {
    const api = mockApi({
      getEntityPosture: async () => entityPosture({ policies: { pass: 1 } }),
      getApplicationPosture: async () => {
        throw await failure(403);
      },
    });
    expect(await visible(new PostureLoader(api), entityOf('System'))).toBe(
      false,
    );
  });

  it('does not hold up the page for long', async () => {
    jest.useFakeTimers();
    const api = mockApi({ getEntityPosture: () => new Promise(() => {}) });
    const answer = visible(new PostureLoader(api), entityOf('Resource'));
    await jest.advanceTimersByTimeAsync(3_000);
    expect(await answer).toBe(true);
  });

  it('asks again for a later page, but never while one is open', async () => {
    jest.useFakeTimers();
    const api = mockApi();
    const loader = new PostureLoader(api);
    const first = entityOf('Resource');
    await visible(loader, first);
    await visible(loader, entityOf('Resource'));
    expect(api.getEntityPosture).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(31_000);
    expect(loader.isVisible(first)).toBe(false);
    expect(api.getEntityPosture).toHaveBeenCalledTimes(1);
    await visible(loader, entityOf('Resource'));
    expect(api.getEntityPosture).toHaveBeenCalledTimes(2);
  });

  it('tries again soon after an error', async () => {
    const api = mockApi({
      getEntityPosture: async () => {
        throw new Error('Offline');
      },
    });
    const loader = new PostureLoader(api);
    await visible(loader, entityOf('Resource'));
    await visible(loader, entityOf('Resource'));
    expect(api.getEntityPosture).toHaveBeenCalledTimes(2);
  });
});
