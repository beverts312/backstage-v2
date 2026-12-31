import { stringifyEntityRef } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import {
  createLayoutFile,
  LayoutSave,
} from '@beverts312/backstage-plugin-places-common';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { house, layoutsOf, split } from '../../__testUtils__/house';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { planContent, planExtensionsApi } from '../../plugin';

const HOUSE = 'place:default/house';
const OFFICE = 'place:default/office';
const save = (id: number, more: Partial<LayoutSave> = {}): LayoutSave => ({
  id,
  kind: 'save',
  savedBy: 'user:default/ann',
  savedAt: new Date(Date.UTC(2026, 0, id, 12)).toISOString(),
  placeRefs: [OFFICE],
  ...more,
});

/** Now, the office has no outline. It had one in version 1. */
function setup() {
  const { entities, layouts } = split(house());
  const now = layouts.filter(({ placeRef }) => placeRef !== OFFICE);
  const placesApi = layoutsOf([...now]);
  placesApi.getLayoutHistory.mockImplementation(async (_ref, before) =>
    before
      ? { saves: [save(1, { kind: 'first' })], hasMore: false }
      : { saves: [save(3), save(2, { kind: 'restore' })], hasMore: true },
  );
  placesApi.getLayoutsAt.mockImplementation(async (_ref, id) => ({
    save: save(id),
    layouts,
  }));
  const building = entities.find(e => stringifyEntityRef(e) === HOUSE)!;
  renderTestApp({
    extensions: [
      createTestEntityPage({ entity: building }),
      planContent,
      planExtensionsApi,
    ],
    apis: [
      [catalogApiRef, catalogApiMock({ entities })],
      [placesApiRef, placesApi],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  } as Parameters<typeof renderTestApp>[0]);
  return { placesApi, building, layouts };
}

const openHistory = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'History' }));
  return screen.findByRole('dialog', { name: 'Layout history' });
};
const findPlan = () =>
  screen.findByRole('group', { name: 'My house, Ground floor' });
const officeOn = (plan: HTMLElement) =>
  within(plan).queryByRole('link', { name: 'Office' });

describe('layout history', () => {
  it('shows an earlier version on the plan, and restores it', async () => {
    const { placesApi } = setup();
    const dialog = await openHistory();
    await within(dialog).findByText(/restored an earlier layout/);
    expect(within(dialog).getByText('ann changed Office')).toBeVisible();
    // The newest is what is shown already.
    expect(within(dialog).getAllByRole('link')).toHaveLength(1);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Show older' }),
    );
    await within(dialog).findByText(/The first one known/);
    expect(placesApi.getLayoutHistory).toHaveBeenLastCalledWith(HOUSE, 2);
    expect(
      within(dialog).queryByRole('button', { name: 'Show older' }),
    ).toBeNull();

    await userEvent.click(within(dialog).getAllByRole('link')[1]);
    await screen.findByText(/^This is the layout of/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(placesApi.getLayoutsAt).toHaveBeenLastCalledWith(HOUSE, 1);
    expect(officeOn(await findPlan())).toBeInTheDocument();
    expect(placesApi.restoreLayouts).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.queryByText(/^This is the layout of/)).toBeNull(),
    );
    expect(placesApi.restoreLayouts).toHaveBeenCalledWith(HOUSE, 1);
  });

  it('goes back to now without changing anything', async () => {
    const { placesApi } = setup();
    const dialog = await openHistory();
    await userEvent.click(await within(dialog).findByRole('link'));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Back to now' }),
    );
    await waitFor(() =>
      expect(screen.queryByText(/^This is the layout of/)).toBeNull(),
    );
    await waitFor(async () => expect(officeOn(await findPlan())).toBeNull());
    expect(placesApi.restoreLayouts).not.toHaveBeenCalled();
  });

  it('says why a version cannot be shown or restored', async () => {
    const { placesApi } = setup();
    placesApi.restoreLayouts.mockRejectedValue(new Error('Too late'));
    const dialog = await openHistory();
    await userEvent.click(await within(dialog).findByRole('link'));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Restore' }),
    );
    expect(await screen.findByText('Too late')).toBeInTheDocument();
    expect(screen.getByText(/^This is the layout of/)).toBeInTheDocument();
  });

  it('imports a file, and names what is not in the building', async () => {
    const { placesApi, building, layouts } = setup();
    const dialog = await openHistory();
    const input = within(dialog).getByLabelText('Layout file');
    const choose = (text: string) => {
      const file = new File([text], 'layout.json');
      file.text = async () => text;
      fireEvent.change(input, { target: { files: [file] } });
    };
    choose('{}');
    expect(
      await within(dialog).findByText('Could not import the file'),
    ).toBeInTheDocument();
    expect(placesApi.saveLayouts).not.toHaveBeenCalled();

    choose(
      createLayoutFile(building, [
        ...layouts,
        { placeRef: 'place:default/shed', layout: {} },
      ]),
    );
    expect(
      await within(dialog).findByText(/place:default\/shed/),
    ).toBeInTheDocument();
    const [saved] = placesApi.saveLayouts.mock.calls[0];
    expect(saved).toHaveLength(layouts.length);
    expect(saved).toEqual(
      expect.arrayContaining([
        // There is one of the house already, but none of the office.
        expect.objectContaining({ placeRef: HOUSE, version: 1 }),
        expect.objectContaining({ placeRef: OFFICE, version: 0 }),
      ]),
    );
  });
});
