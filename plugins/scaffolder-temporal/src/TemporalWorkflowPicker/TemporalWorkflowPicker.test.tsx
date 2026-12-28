import { CatalogApi } from '@backstage/catalog-client';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { Stepper } from '@backstage/plugin-scaffolder-react/alpha';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { temporalWorkflowPicker } from '.';

const worker = (
  name: string,
  taskQueue: string,
  types?: string,
  namespace = 'default',
) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    namespace: 'default',
    annotations: {
      'temporal.io/namespace': namespace,
      'temporal.io/task-queue': taskQueue,
      ...(types && { 'temporal.io/workflow-types': types }),
    },
  },
});

const ENTITIES = [
  worker('samples', 'samples-queue', 'greet, provision'),
  worker('infra', 'infra-queue', 'cleanup', 'platform'),
  worker('unlisted', 'other-queue'),
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name: 'website', namespace: 'default' },
  },
];

/** The field in the scaffolder's own form, with a review step after it. */
async function renderForm({
  options = {},
  required = true,
  initial,
  catalog = catalogApiMock({ entities: ENTITIES }),
}: {
  options?: object;
  required?: boolean;
  initial?: object;
  catalog?: CatalogApi;
} = {}) {
  const onCreate = jest.fn(async (_: unknown) => {});
  await renderInTestApp(
    <Stepper
      manifest={{
        title: 'Test',
        steps: [
          {
            title: 'Workflow',
            schema: {
              type: 'object',
              ...(required && { required: ['workflow'] }),
              properties: {
                workflow: {
                  title: 'What to run',
                  type: 'object',
                  'ui:field': 'TemporalWorkflowPicker',
                  'ui:options': options as any,
                },
              },
            },
          },
        ],
      }}
      extensions={[temporalWorkflowPicker as any]}
      initialState={initial ? { workflow: initial as any } : {}}
      onCreate={onCreate}
    />,
    { apis: [[catalogApiRef, catalog]] },
  );
  const user = userEvent.setup();
  return {
    user,
    /** Chooses an option of a select. */
    choose: async (label: string, option: RegExp) => {
      await user.click(
        await screen.findByRole('button', { name: new RegExp(label) }),
      );
      await user.click(await screen.findByRole('option', { name: option }));
    },
    /** Goes through the review step. The value that the template gets. */
    submit: async () => {
      await user.click(screen.getByRole('button', { name: 'Review' }));
      await user.click(await screen.findByRole('button', { name: 'Create' }));
      await waitFor(() => expect(onCreate).toHaveBeenCalled());
      return (onCreate.mock.calls[0][0] as any).workflow;
    },
  };
}

const optionNames = () =>
  screen.getAllByRole('option').map(option => option.textContent);

const GREET = {
  namespace: 'default',
  taskQueue: 'samples-queue',
  workflowType: 'greet',
};

describe('TemporalWorkflowPicker', () => {
  it('picks a worker and one of its workflow types', async () => {
    // The field explorer has an empty list for no limit.
    const { choose, submit, user } = await renderForm({
      options: { allowedWorkflowTypes: [] },
    });
    await user.click(await screen.findByRole('button', { name: /Worker/ }));
    // Not those without workflow types.
    expect(optionNames()).toEqual([
      expect.stringMatching(/^infra.*infra-queue in platform/),
      expect.stringMatching(/^samples.*samples-queue in default/),
    ]);
    await user.click(screen.getByRole('option', { name: /samples/ }));
    await choose('Workflow type', /greet/);
    await expect(submit()).resolves.toEqual(GREET);
  });

  it('does not go on without a choice, if it is required', async () => {
    const { choose, submit, user } = await renderForm();
    await screen.findByRole('button', { name: /Worker/ });
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(
      (await screen.findAllByText(/Choose a workflow$/)).length,
    ).toBeGreaterThan(0);
    // A worker alone isn't enough either, if it has more than one.
    await choose('Worker', /samples/);
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
    await choose('Workflow type', /provision/);
    await expect(submit()).resolves.toEqual({
      ...GREET,
      workflowType: 'provision',
    });
  });

  it('forgets the workflow type of another worker', async () => {
    const { choose, submit } = await renderForm({ initial: GREET });
    // Has only one workflow type, which it picks.
    await choose('Worker', /infra/);
    await expect(submit()).resolves.toEqual({
      namespace: 'platform',
      taskQueue: 'infra-queue',
      workflowType: 'cleanup',
    });
  });

  it('can stay empty, also after a choice, if it is not required', async () => {
    const { choose, submit } = await renderForm({ required: false });
    await choose('Worker', /samples/);
    await choose('Workflow type', /greet/);
    await choose('Workflow type', /None/);
    expect((await submit()) ?? {}).toEqual({});
  });

  it('keeps a value that it had', async () => {
    const kept = await renderForm({ initial: GREET });
    await screen.findByRole('button', { name: /greet/ });
    await expect(kept.submit()).resolves.toEqual(GREET);
  });

  it('drops a value that the template does not offer', async () => {
    const { user } = await renderForm({
      initial: GREET,
      options: { allowedWorkflowTypes: ['provision', 'cleanup'] },
    });
    await screen.findByRole('button', { name: /Worker/ });
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(
      (await screen.findAllByText(/Choose a workflow$/)).length,
    ).toBeGreaterThan(0);
  });

  it('only offers what the options allow', async () => {
    const { submit } = await renderForm({
      options: { namespace: 'default', allowedWorkflowTypes: ['greet'] },
    });
    // The only worker and workflow type that are left.
    await screen.findByRole('button', { name: /greet/ });
    await expect(submit()).resolves.toEqual(GREET);
  });

  it.each(['samples', 'component:default/samples'])(
    'does not ask for a worker if the template has %s',
    async pinned => {
      const { choose, submit } = await renderForm({
        options: { worker: pinned },
      });
      await choose('Workflow type', /greet/);
      expect(screen.queryByRole('button', { name: /Worker/ })).toBeNull();
      await expect(submit()).resolves.toEqual(GREET);
    },
  );

  it('says when there is nothing to choose from', async () => {
    await renderForm({ options: { namespace: 'nope' } });
    await screen.findByText(
      /^There is no worker for the namespace 'nope' in the catalog/,
    );
  });

  it('says when the worker of the template is missing', async () => {
    await renderForm({ options: { worker: 'nope' } });
    await screen.findByText(/^The worker 'nope' is not in the catalog/);
  });

  it('says when the catalog fails, and does not go on', async () => {
    const catalog = catalogApiMock.mock({
      // eslint-disable-next-line require-yield
      streamEntities: async function* fail() {
        throw new Error('no catalog');
      },
    });
    const { user } = await renderForm({ catalog });
    await screen.findByText('no catalog');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(
      (await screen.findAllByText(/Choose a workflow$/)).length,
    ).toBeGreaterThan(0);
  });
});
