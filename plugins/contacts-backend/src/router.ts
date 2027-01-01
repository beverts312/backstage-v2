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
  peoplePersonWritePermission,
  peopleProfilesSearchPermission,
  getPersonRef,
} from '@beverts312/backstage-plugin-contacts-common';
import express from 'express';
import { PeopleEditor } from './PeopleEditor';
import { ProfileSearches } from './ProfileSearches';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: PeopleEditor;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  searches: ProfileSearches;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, catalog, editor, httpAuth, permissions } = options;
  const { searches } = options;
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

  /** Also checks that there is such a person, and that the user may see it. */
  async function authorizeSearch(
    req: express.Request,
    name: string,
    ...more: BasicPermission[]
  ) {
    const credentials = await authorize(
      req,
      peopleProfilesSearchPermission,
      ...more,
    );
    // Refs in the catalog ignore case, but those in Temporal don't.
    const person = getPersonRef(name).toLocaleLowerCase('en-US');
    if (!(await catalog.getEntityByRef(person, { credentials }))) {
      throw new NotFoundError('There is no such person');
    }
    return { person, user: credentials.principal.userEntityRef };
  }

  /** The events say who did what with which person, and never the details. */
  async function audited<T>(
    eventId: string,
    req: express.Request,
    /** One person, or all of several. */
    name: string | string[],
    action: () => Promise<{ result: T; meta?: { commitUrl?: string } }>,
    more?: { mergedPerson: string },
  ): Promise<T> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta: {
        ...(Array.isArray(name)
          ? { people: name.map(getPersonRef) }
          : { person: getPersonRef(name) }),
        ...more,
      },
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

  /** Changes people. */
  function change(
    eventId: string,
    req: express.Request,
    name: string,
    action: (
      user: string,
    ) => Promise<{ isChanged: boolean; commitUrl?: string }>,
    getUser = async () =>
      (await authorize(req, peoplePersonWritePermission)).principal
        .userEntityRef,
    more?: { mergedPerson: string },
  ) {
    const run = async () => {
      const { isChanged, commitUrl } = await action(await getUser());
      return {
        result: { entityRef: getPersonRef(name), isChanged, commitUrl },
        meta: { commitUrl },
      };
    };
    return audited(eventId, req, name, run, more);
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.post('/people', async (req, res) => {
    const { name, fields } = req.body;
    const result = await change(
      'person-create',
      req as express.Request,
      name,
      user => editor.create(name, fields, user),
    );
    res.status(201).json(result);
  });

  router.post('/relationships', async (req, res) => {
    const { people, type, target, service } = req.body;
    const request = req as express.Request;
    const result = await audited(
      'person-add-relationships',
      request,
      people,
      async () => {
        const credentials = await authorize(
          request,
          peoplePersonWritePermission,
        );
        const { isChanged, commitUrl } = await editor.addRelationships(
          people,
          { type, target, service },
          credentials.principal.userEntityRef,
        );
        return { result: { isChanged, commitUrl }, meta: { commitUrl } };
      },
    );
    res.json(result);
  });

  router.get('/people/:name', async (req, res) => {
    await authorize(
      req as unknown as express.Request,
      peoplePersonWritePermission,
    );
    res.json(await editor.get(req.params.name));
  });

  router.put('/people/:name', async (req, res) => {
    const { name } = req.params;
    const { version, fields } = req.body;
    const result = await change(
      'person-update',
      req as unknown as express.Request,
      name,
      user => editor.update(name, version, fields, user),
    );
    res.json(result);
  });

  router.delete('/people/:name', async (req, res) => {
    const { name } = req.params;
    const { version } = req.query;
    const result = await change(
      'person-delete',
      req as unknown as express.Request,
      name,
      user => editor.delete(name, version, user),
    );
    res.json(result);
  });

  router.post('/people/:name/merge', async (req, res) => {
    const { name } = req.params;
    const { version, other, otherVersion, fields } = req.body;
    const result = await change(
      'person-merge',
      req as unknown as express.Request,
      name,
      user =>
        editor.merge(
          name,
          version,
          { name: other, version: otherVersion },
          fields,
          user,
        ),
      undefined,
      { mergedPerson: getPersonRef(other) },
    );
    res.json(result);
  });

  router.get('/profile-search', async (req, res) => {
    await authorize(req as express.Request, peopleProfilesSearchPermission);
    res.json(await searches.getStatus());
  });

  router.post('/people/:name/profile-searches', async (req, res) => {
    const { name } = req.params;
    const request = req as unknown as express.Request;
    const search = await audited(
      'profile-search-start',
      request,
      name,
      async () => {
        const { person } = await authorizeSearch(request, name);
        return { result: await searches.start(person, req.body.usernames) };
      },
    );
    res.status(201).json(search);
  });

  // Before the one with an ID.
  router.get('/people/:name/profile-searches/latest', async (req, res) => {
    const { person } = await authorizeSearch(
      req as unknown as express.Request,
      req.params.name,
    );
    res.json({ search: await searches.getLatest(person) });
  });

  router.get('/people/:name/profile-searches/:id', async (req, res) => {
    const { name, id } = req.params;
    const { person } = await authorizeSearch(
      req as unknown as express.Request,
      name,
    );
    res.json(await searches.get(person, id));
  });

  router.post('/people/:name/profile-searches/:id/cancel', async (req, res) => {
    const { name, id } = req.params;
    const request = req as unknown as express.Request;
    await audited('profile-search-cancel', request, name, async () => {
      const { person } = await authorizeSearch(request, name);
      return { result: await searches.cancel(person, id) };
    });
    res.status(204).end();
  });

  router.post(
    '/people/:name/profile-searches/:id/profiles',
    async (req, res) => {
      const { name, id } = req.params;
      const request = req as unknown as express.Request;
      let person = '';
      const result = await change(
        'person-add-profiles',
        request,
        name,
        async user => {
          const chosen = await searches.choose(person, id, req.body.urls);
          return editor.addProfiles(name, chosen, user);
        },
        async () => {
          const allowed = await authorizeSearch(
            request,
            name,
            peoplePersonWritePermission,
          );
          person = allowed.person;
          return allowed.user;
        },
      );
      res.json(result);
    },
  );

  return router;
}
