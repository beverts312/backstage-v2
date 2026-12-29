import {
  AuditorService,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  contactsContactWritePermission,
  getContactRef,
} from '@beverts312/backstage-plugin-contacts-common';
import express from 'express';
import { CatalogRefresher } from './CatalogRefresher';
import { ContactsEditor } from './ContactsEditor';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  auditor: AuditorService;
  editor: ContactsEditor;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  refresher: CatalogRefresher;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, editor, httpAuth, permissions, refresher } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  /** Gives the user, as commits say who made them. */
  async function authorize(req: express.Request): Promise<string> {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [{ result }] = await permissions.authorize(
      [{ permission: contactsContactWritePermission }],
      { credentials },
    );
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        `Needs the permission ${contactsContactWritePermission.name}`,
      );
    }
    return credentials.principal.userEntityRef;
  }

  /** The events say who changed which contact, and never what. */
  async function change(
    eventId: string,
    req: express.Request,
    name: string,
    action: (user: string) => Promise<{ commitUrl?: string }>,
  ) {
    const contact = getContactRef(name);
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta: { contact },
    });
    try {
      const { commitUrl } = await action(await authorize(req));
      if (commitUrl) {
        await refresher.refresh(editor.repo);
      }
      await event.success({ meta: { commitUrl } });
      return { entityRef: contact, commitUrl };
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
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
    await authorize(req as unknown as express.Request);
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

  return router;
}
