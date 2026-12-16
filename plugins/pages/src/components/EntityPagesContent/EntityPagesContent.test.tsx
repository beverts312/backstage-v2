import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  responseError,
} from '../../__testUtils__';
import { PagesApi, pagesApiRef } from '../../api';
import { rootRouteRef } from '../../routes';
import { EntityPagesContent } from './EntityPagesContent';

const PAYMENTS: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'payments', namespace: 'default', title: 'Payments' },
  spec: { type: 'service', owner: 'group:default/sre' },
  relations: [{ type: 'ownedBy', targetRef: 'group:default/sre' }],
};

function render(
  api: PagesApi,
  {
    ownership = ['user:default/alice', 'group:default/sre'],
    admins = [] as string[],
    canCreate = true,
  } = {},
) {
  return renderInTestApp(
    <EntityProvider entity={PAYMENTS}>
      <EntityPagesContent />
    </EntityProvider>,
    {
      config: {
        app: { baseUrl: 'http://localhost:3000' },
        backend: { baseUrl: 'http://localhost:7007' },
        pages: { admins },
      },
      mountedRoutes: {
        '/pages': rootRouteRef,
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [
        [pagesApiRef, api],
        mockApis.identity({
          userEntityRef: ownership[0],
          ownershipEntityRefs: ownership,
        }),
        mockApis.permission({
          authorize: canCreate ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ],
    },
  );
}

const runbook = makePage({ title: 'Runbook' });
const alerts = makePage({
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Alerts',
  parentId: runbook.id,
  status: 'draft',
  publishedRevisionId: null,
});

describe('EntityPagesContent', () => {
  it("lists the entity's pages as a tree", async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [alerts, runbook] });
    render(api);

    const link = await screen.findByRole('link', { name: 'Runbook' });
    expect(link).toHaveAttribute('href', `/pages/${runbook.id}`);
    const child = screen.getByRole('link', { name: 'Alerts' });
    expect(link.closest('li')).toContainElement(child);
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(api.listPages).toHaveBeenCalledWith({
      limit: 100,
      cursor: undefined,
      entityRef: 'component:default/payments',
    });
  });

  it('lets owners add a page attached to the entity', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [runbook] });
    api.createPage.mockResolvedValue(
      makePageWithContent({
        id: '33333333-3333-4333-8333-333333333333',
        title: 'On-call',
        entityRef: 'component:default/payments',
      }),
    );
    render(api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'New page' }),
    );
    await userEvent.type(screen.getByLabelText(/Title/), 'On-call');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(api.createPage).toHaveBeenCalledWith({
        title: 'On-call',
        entityRef: 'component:default/payments',
      }),
    );
  });

  it('shows why a page could not be added', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [] });
    api.createPage.mockRejectedValue(
      await responseError(
        403,
        'NotAllowedError',
        'Only owners of component:default/payments may attach pages to it',
      ),
    );
    render(api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'New page' }),
    );
    await userEvent.type(screen.getByLabelText(/Title/), 'On-call');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(
      await screen.findByText(
        'Could not create the page: Only owners of component:default/payments may attach pages to it',
      ),
    ).toBeInTheDocument();
  });

  it('offers no new page to users who do not own the entity', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [] });
    render(api, { ownership: ['user:default/bob'] });

    expect(await screen.findByText('No pages for Payments yet')).toBeVisible();
    expect(
      screen.getByText('Owners of this entity can add pages about it here.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'New page' })).toBeNull();
  });

  it('lets pages admins add pages to entities they do not own', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [] });
    render(api, {
      ownership: ['user:default/carol', 'group:default/Page-Admins'],
      admins: ['group:default/page-admins'],
    });
    expect(
      await screen.findByRole('button', { name: 'New page' }),
    ).toBeVisible();
  });

  it('offers no new page without permission to create pages', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({ items: [runbook] });
    render(api, { canCreate: false });

    expect(await screen.findByRole('link', { name: 'Runbook' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'New page' })).toBeNull();
  });

  it('shows errors', async () => {
    const api = mockPagesApi();
    api.listPages.mockRejectedValue(
      await responseError(500, 'Error', 'Database is down'),
    );
    render(api);
    expect(await screen.findByText(/Database is down/)).toBeInTheDocument();
  });
});
