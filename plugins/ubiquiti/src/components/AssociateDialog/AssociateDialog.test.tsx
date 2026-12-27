import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  UbiquitiAssociationChange,
  UbiquitiAssociationPreview,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType } from 'react';
import { SWRConfig } from 'swr';
import { ubiquitiApiRef } from '../../api';
import { UbiquitiClientsContent } from '../ClientsContent';
import { UbiquitiSiteAssociatedCard } from '../SiteCards';

const SITE = { console: 'home', site: 'default' };
const PULL_REQUEST = 'https://github.test/org/catalog/pull/7';
const FILE = 'entities/home.yaml';
const LIST_FILE = 'ubiquiti-associations/home-default.yaml';
const MAC = '00:00:5e:00:53:13';

const resource = (
  name: string,
  title: string,
  type = 'appliance',
  annotations = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { namespace: 'default', name, title, annotations },
  spec: { type },
});
const ON_SITE = {
  'ubiquiti.beverts312.io/console': 'home',
  'ubiquiti.beverts312.io/site-reference': 'default',
};
const refOf = (name: string) => `resource:default/${name}`;
const site: Entity = {
  ...resource('ubiquiti-site-home-default', 'Home', 'ubiquiti-site', ON_SITE),
  relations: ['nas', 'gone'].map(name => ({
    type: 'dependencyOf',
    targetRef: refOf(name),
  })),
};
const CATALOG = [
  site,
  resource('ubiquiti-switch-1', 'Switch', 'ubiquiti-switch', {
    ...ON_SITE,
    'ubiquiti.beverts312.io/device-mac': '00:00:5e:00:53:02',
  }),
  resource('nas', 'NAS', 'server'),
  resource('tv', 'TV'),
  resource('bridge', 'Hue Bridge', 'hue-bridge'),
];

const failure = (status: number, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

async function render(
  Component: ComponentType = UbiquitiSiteAssociatedCard,
  allowed = true,
) {
  const api = {
    listDevices: jest.fn(),
    previewImport: jest.fn(),
    importClients: jest.fn(),
    listClients: jest.fn(async () => ({
      items: [
        {
          id: '1',
          name: 'Doorbell',
          type: 'wireless' as const,
          macAddress: MAC,
          hasRandomizedMacAddress: true,
          catalog: { status: 'not-in-catalog' as const },
        },
        {
          id: '2',
          name: 'Laptop',
          type: 'vpn' as const,
          hasRandomizedMacAddress: false,
          catalog: { status: 'not-in-catalog' as const },
        },
      ],
    })),
    previewAssociation: jest.fn(
      async (
        _site: UbiquitiSiteRef,
        changes: UbiquitiAssociationChange[],
      ): Promise<UbiquitiAssociationPreview> => {
        // The TV has a file, and nothing else.
        const entities = changes.map(({ entityRef }) =>
          entityRef === refOf('tv')
            ? { entityRef, recordedIn: 'entity-file' as const, path: FILE }
            : {
                entityRef,
                recordedIn: 'associations-file' as const,
                path: LIST_FILE,
              },
        );
        return {
          entities,
          files: [...new Set(entities.map(({ path }) => path))].map(path => ({
            path,
            diff: `--- a/${path}\n+++ b/${path}\n@@ -1,1 +1,2 @@\n site\n+to ${path}\n`,
          })),
          problems: [],
        };
      },
    ),
    associateEntities: jest.fn(
      async (_site: UbiquitiSiteRef, _: UbiquitiAssociationChange[]) => ({
        status: 'created' as const,
        pullRequestUrl: PULL_REQUEST,
      }),
    ),
  };
  await renderInTestApp(
    // Permission decisions are kept in the cache.
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [ubiquitiApiRef, api],
          [catalogApiRef, catalogApiMock({ entities: CATALOG })],
          mockApis.permission({
            authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          }),
        ]}
      >
        <EntityProvider entity={site}>
          <Component />
        </EntityProvider>
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return api;
}

async function open(name: string) {
  await userEvent.click(await screen.findByRole('button', { name }));
  return within(await screen.findByRole('dialog'));
}
const press = async (dialog: ReturnType<typeof within>, name: string) =>
  userEvent.click(await dialog.findByRole('button', { name }));
const expectResult = async (
  dialog: ReturnType<typeof within>,
  text: RegExp,
) => {
  expect(await dialog.findByText('Pull request opened')).toBeInTheDocument();
  expect(dialog.getByText(text)).toBeInTheDocument();
  expect(
    dialog.getByRole('link', { name: /See the pull request/ }),
  ).toHaveAttribute('href', PULL_REQUEST);
};

describe('associating entities', () => {
  it('picks entities with and without a file, and opens a pull request', async () => {
    const { previewAssociation, associateEntities } = await render();
    const dialog = await open('Associate entities');
    const inSite = await dialog.findByRole('checkbox', { name: /NAS/ });
    expect(inSite).toBeDisabled();
    expect(inSite).toBeChecked();
    expect(dialog.getByText(/already in this site/)).toBeInTheDocument();
    expect(dialog.getAllByRole('checkbox')).toHaveLength(3);
    expect(dialog.getByRole('button', { name: 'Preview' })).toBeDisabled();

    await userEvent.click(dialog.getByRole('checkbox', { name: /TV/ }));
    // It stays picked when it is not among what is found.
    await userEvent.type(
      dialog.getByRole('searchbox', { name: /Search the catalog/ }),
      'hue',
    );
    await waitFor(() =>
      expect(dialog.queryByRole('checkbox', { name: /TV/ })).toBeNull(),
    );
    await userEvent.click(
      await dialog.findByRole('checkbox', { name: /Hue Bridge/ }),
    );
    expect(dialog.getByText('2 picked')).toBeInTheDocument();

    await press(dialog, 'Preview');
    const where = within(
      await dialog.findByRole('list', { name: 'Where it is recorded' }),
    );
    expect(where.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'TVin its own file',
      "Hue Bridgein the site's associations file",
    ]);
    expect(dialog.getByLabelText(FILE)).toHaveTextContent(`+to ${FILE}`);
    expect(dialog.getByLabelText(LIST_FILE)).not.toHaveTextContent('+++');
    expect(associateEntities).not.toHaveBeenCalled();

    await press(dialog, 'Open pull request');
    await expectResult(dialog, /that associates 2 entities with Home/);
    const changes = ['tv', 'bridge'].map(name => ({
      entityRef: refOf(name),
      action: 'associate',
    }));
    expect(previewAssociation).toHaveBeenCalledWith(SITE, changes);
    expect(associateEntities).toHaveBeenCalledWith(SITE, changes);
    await press(dialog, 'Done');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says what is wrong, and goes on without it', async () => {
    const { previewAssociation, associateEntities } = await render();
    const dialog = await open('Associate entities');
    await userEvent.click(await dialog.findByRole('checkbox', { name: /TV/ }));
    await userEvent.click(dialog.getByRole('checkbox', { name: /Hue/ }));
    previewAssociation.mockResolvedValueOnce({
      files: [],
      entities: [],
      problems: [
        {
          entityRef: refOf('tv'),
          field: 'entityRef',
          message: 'This entity is in another site',
        },
      ],
    });
    await press(dialog, 'Preview');
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'There is a problem with 1 entity',
    );
    const picked = within(
      dialog.getByRole('list', { name: 'Picked entities' }),
    );
    expect(
      picked.getByText('This entity is in another site').closest('li'),
    ).toHaveTextContent('TV');
    await press(dialog, 'Leave out TV');
    expect(dialog.queryByRole('alert')).toBeNull();

    await press(dialog, 'Preview');
    associateEntities.mockRejectedValueOnce(await failure(503, 'No GitHub'));
    await press(dialog, 'Open pull request');
    expect(await dialog.findByRole('alert')).toHaveTextContent('No GitHub');
    await press(dialog, 'Back');
    expect(dialog.getByText('1 picked')).toBeInTheDocument();
    expect(dialog.queryByRole('alert')).toBeNull();
  });

  it('says when nothing is found', async () => {
    await render();
    const dialog = await open('Associate entities');
    await userEvent.type(dialog.getByRole('searchbox'), 'nothing like it');
    expect(
      await dialog.findByText('No entity that can be associated was found.'),
    ).toBeInTheDocument();
  });

  it('is only for those who may', async () => {
    await render(UbiquitiSiteAssociatedCard, false);
    expect(await screen.findByText(refOf('gone'))).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('removing an entity', () => {
  it.each([
    ['NAS', 'nas'],
    // One that is gone from the catalog.
    [refOf('gone'), 'gone'],
  ])('shows the changes and opens a pull request: %s', async (title, name) => {
    const { associateEntities } = await render();
    const dialog = await open(`Remove ${title} from this site`);
    expect(
      await dialog.findByText("in the site's associations file"),
    ).toBeInTheDocument();
    await press(dialog, 'Open pull request');
    await expectResult(dialog, new RegExp(`that removes ${title} from Home`));
    expect(associateEntities).toHaveBeenCalledWith(SITE, [
      { entityRef: refOf(name), action: 'remove' },
    ]);
  });

  it('says why it can not', async () => {
    const { previewAssociation } = await render();
    previewAssociation.mockResolvedValue({
      files: [],
      entities: [],
      problems: [
        {
          entityRef: refOf('nas'),
          field: 'entityRef',
          message: 'Remove it there',
        },
      ],
    });
    const dialog = await open('Remove NAS from this site');
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'Remove it there',
    );
    expect(
      dialog.queryByRole('button', { name: 'Open pull request' }),
    ).toBeNull();
  });

  it('can try again', async () => {
    const { previewAssociation } = await render();
    previewAssociation.mockRejectedValueOnce(await failure(503, 'No GitHub'));
    const dialog = await open('Remove NAS from this site');
    expect(await dialog.findByRole('alert')).toHaveTextContent('No GitHub');
    await press(dialog, 'Try again');
    expect(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    ).toBeEnabled();
    expect(dialog.queryByRole('alert')).toBeNull();
  });
});

describe('linking a client', () => {
  it('links it to one entity, also one in the site', async () => {
    const { associateEntities, listClients } = await render(
      UbiquitiClientsContent,
    );
    const dialog = await open('Link Doorbell to an existing entity');
    expect(
      screen.queryByRole('button', { name: /^Link Laptop/, hidden: true }),
    ).toBeNull();
    expect(
      dialog.getByText('This client uses a randomized MAC address'),
    ).toBeInTheDocument();
    await userEvent.click(await dialog.findByRole('radio', { name: /TV/ }));
    await userEvent.click(dialog.getByRole('radio', { name: /NAS/ }));
    expect(dialog.getByText('1 picked')).toBeInTheDocument();
    await press(dialog, 'Preview');
    await press(dialog, 'Open pull request');
    await expectResult(dialog, /that links NAS to Doorbell/);
    expect(associateEntities).toHaveBeenCalledWith(SITE, [
      { entityRef: refOf('nas'), action: 'associate', clientMac: MAC },
    ]);
    expect(listClients).toHaveBeenCalledTimes(2);
  });

  it('is only for those who may', async () => {
    await render(UbiquitiClientsContent, false);
    expect(await screen.findByText('Doorbell')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Link/ })).toBeNull();
  });
});
