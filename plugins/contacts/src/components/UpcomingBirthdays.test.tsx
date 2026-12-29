import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen } from '@testing-library/react';
import { UpcomingBirthdays } from './UpcomingBirthdays';

const user = (name: string, birthday?: string, namespace = 'contacts') =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { namespace, name },
    spec: { memberOf: [], details: { birthday, location: 'Springfield' } },
  } as Entity);

const render = (
  entities: Entity[],
  options: { count?: number; days?: number } = {},
) =>
  renderInTestApp(
    <TestApiProvider apis={[[catalogApiRef, catalogApiMock({ entities })]]}>
      <UpcomingBirthdays count={5} days={90} {...options} />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

const shown = async () =>
  (await screen.findAllByRole('listitem')).map(item => item.textContent);

describe('UpcomingBirthdays', () => {
  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date(2026, 11, 30, 23, 30),
      doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'nextTick'],
    }),
  );
  afterEach(() => jest.useRealTimers());

  it('has the next ones first, also in the new year', async () => {
    await render([
      user('leap', '1988-02-29'),
      user('january', '01-05'),
      user('yesterday', '1990-12-29'),
      user('b-today', '1990-12-30'),
      user('a-today', '12-30'),
      user('eve', '2000-12-31', 'default'),
    ]);
    expect(await shown()).toEqual([
      'a-todayTodayDecember 30',
      'b-todayTodayDecember 30 · turns 36',
      'eveDecember 31 · tomorrow · turns 26',
      'januaryJanuary 5 · in 6 days',
      'leapFebruary 29 · in 61 days · turns 39',
    ]);
    expect(screen.getByRole('link', { name: 'eve' })).toHaveAttribute(
      'href',
      '/catalog/default/user/eve',
    );
  });

  it('shows at most `count`, and none after `days`', async () => {
    const people = [
      user('one', '12-31'),
      user('two', '01-01'),
      user('three', '01-02'),
    ];
    const { unmount } = await render(people, { count: 2 });
    expect(await shown()).toHaveLength(2);
    unmount();
    await render(people, { days: 2 });
    expect(await shown()).toHaveLength(2);
  });

  it('says so if there are none, and not that some may be hidden', async () => {
    await render([
      user('later', '06-14'),
      user('wrong', '02-30'),
      user('without'),
      user('elsewhere', '12-31', 'other'),
    ]);
    expect(
      await screen.findByText('No birthdays in the next 90 days'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
