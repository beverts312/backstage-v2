import {
  AuditorService,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  contactsContactWritePermission,
  contactsProfilesSearchPermission,
  getContactRef,
} from '@beverts312/backstage-plugin-contacts-common';
import express from 'express';
import { CatalogRefresher } from './CatalogRefresher';
import { ContactsEditor } from './ContactsEditor';
import { ProfileSearches } from './ProfileSearches';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: ContactsEditor;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  refresher: CatalogRefresher;
  searches: ProfileSearches;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, catalog, editor, httpAuth, permissions } = options;
  const { refresher, searches } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  /** Gives the user, who needs all of the permissions. */
  async function authorize(req: express.Request, ...needed: BasicPermission[]) {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const decisions = await permissions.authorize(
      needed.map(permission => ({ permission })),
      { credentials },
    );
    const denied = needed.filter(
      (_, index) => decisions[index].result !== AuthorizeResult.ALLOW,
    );
    if (denied.length > 0) {
      throw new NotAllowedError(
        `Needs the permission ${denied.map(({ name }) => name).join(' and ')}`,
      );
    }
    return credentials;
  }

  /** Also checks that there is such a contact, and that the user may see it. */
  async function authorizeSearch(
    req: express.Request,
    name: string,
    ...more: BasicPermission[]
  ) {
    const credentials = await authorize(
      req,
      contactsProfilesSearchPermission,
      ...more,
    );
    // Refs in the catalog ignore case, but those in Temporal don't.
    const contact = getContactRef(name).toLocaleLowerCase('en-US');
    if (!(await catalog.getEntityByRef(contact, { credentials }))) {
      throw new NotFoundError('There is no such contact');
    }
    return { contact, user: credentials.principal.userEntityRef };
  }

  /** The events say who did what with which contact, and never the details. */
  async function audited<T>(
    eventId: string,
    req: express.Request,
    name: string,
    action: () => Promise<{ result: T; meta?: { commitUrl?: string } }>,
  ): Promise<T> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta: { contact: getContactRef(name) },
    });
    try {
      const { result, meta } = await action();
      await event.success({ meta });
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  /** Makes a commit. */
  function change(
    eventId: string,
    req: express.Request,
    name: string,
    action: (user: string) => Promise<{ commitUrl?: string }>,
    getUser = async () =>
      (await authorize(req, contactsContactWritePermission)).principal
        .userEntityRef,
  ) {
    return audited(eventId, req, name, async () => {
      const { commitUrl } = await action(await getUser());
      if (commitUrl) {
        await refresher.refresh(editor.repo);
      }
      return {
        result: { entityRef: getContactRef(name), commitUrl },
        meta: { commitUrl },
      };
    });
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.post('/contacts', async (req, res) => {
    const { name, fields } = req.body;
    const result = await change(
      'contact-create',
      req as express.Request,
      name,
      user => editor.create(name, fields, user),
    );
    res.status(201).json(result);
  });

  router.get('/contacts/:name', async (req, res) => {
    await authorize(
      req as unknown as express.Request,
      contactsContactWritePermission,
    );
    res.json(await editor.get(req.params.name));
  });

  router.put('/contacts/:name', async (req, res) => {
    const { name } = req.params;
    const { version, fields } = req.body;
    const result = await change(
      'contact-update',
      req as unknown as express.Request,
      name,
      user => editor.update(name, version, fields, user),
    );
    res.json(result);
  });

  router.delete('/contacts/:name', async (req, res) => {
    const { name } = req.params;
    const { version } = req.query;
    const result = await change(
      'contact-delete',
      req as unknown as express.Request,
      name,
      user => editor.delete(name, version, user),
    );
    res.json(result);
  });

  router.get('/profile-search', async (req, res) => {
    await authorize(req as express.Request, contactsProfilesSearchPermission);
    res.json(await searches.getStatus());
  });

  router.post('/contacts/:name/profile-searches', async (req, res) => {
    const { name } = req.params;
    const request = req as unknown as express.Request;
    const search = await audited(
      'profile-search-start',
      request,
      name,
      async () => {
        const { contact } = await authorizeSearch(request, name);
        return { result: await searches.start(contact, req.body.usernames) };
      },
    );
    res.status(201).json(search);
  });

  // Before the one with an ID.
  router.get('/contacts/:name/profile-searches/latest', async (req, res) => {
    const { contact } = await authorizeSearch(
      req as unknown as express.Request,
      req.params.name,
    );
    res.json({ search: await searches.getLatest(contact) });
  });

  router.get('/contacts/:name/profile-searches/:id', async (req, res) => {
    const { name, id } = req.params;
    const { contact } = await authorizeSearch(
      req as unknown as express.Request,
      name,
    );
    res.json(await searches.get(contact, id));
  });

  router.post(
    '/contacts/:name/profile-searches/:id/cancel',
    async (req, res) => {
      const { name, id } = req.params;
      const request = req as unknown as express.Request;
      await audited('profile-search-cancel', request, name, async () => {
        const { contact } = await authorizeSearch(request, name);
        return { result: await searches.cancel(contact, id) };
      });
      res.status(204).end();
    },
  );

  router.post(
    '/contacts/:name/profile-searches/:id/profiles',
    async (req, res) => {
      const { name, id } = req.params;
      const request = req as unknown as express.Request;
      let contact = '';
      const result = await change(
        'contact-add-profiles',
        request,
        name,
        async user => {
          const chosen = await searches.choose(contact, id, req.body.urls);
          return editor.addProfiles(name, chosen, user);
        },
        async () => {
          const allowed = await authorizeSearch(
            request,
            name,
            contactsContactWritePermission,
          );
          contact = allowed.contact;
          return allowed.user;
        },
      );
      res.json(result);
    },
  );

  return router;
}
