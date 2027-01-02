import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Diagram } from './Diagram';
import { layoutDiagram } from './layout';
import { DiagramModel, DiagramNode, groupOfEntity } from './model';

jest.mock('./layout', () => {
  const actual = jest.requireActual('./layout');
  return { ...actual, layoutDiagram: jest.fn(actual.layoutDiagram) };
});

const ref = (name: string) => `resource:default/${name}`;
const resource = (name: string, spec: Record<string, unknown>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: { vendor: 'aws', ...spec } as Entity['spec'],
});
const node = (name: string, spec?: Record<string, unknown>): DiagramNode => ({
  type: 'node',
  id: ref(name),
  ref: ref(name),
  entity: spec && resource(name, spec),
});

const model: DiagramModel = {
  items: [
    groupOfEntity(
      ref('vpc'),
      resource('vpc', { type: 'network', cidrBlocks: ['10.0.0.0/16'] }),
      'network',
      [
        node('lb', {
          type: 'load-balancer',
          scheme: 'external',
          region: 'us-east-1',
          layer: 'l7',
        }),
        node('vm', { type: 'vm', zone: 'us-east-1a' }),
      ],
    ),
    node('gone'),
  ],
  edges: [
    { kind: 'routes-to', source: ref('lb'), target: ref('vm') },
    { kind: 'depends-on', source: ref('vm'), target: ref('gone') },
    { kind: 'attached-to', source: ref('vm'), target: ref('vpc') },
  ],
};

async function show(props: { compact?: boolean } = {}) {
  await renderInTestApp(
    <Diagram label="Shop" model={model} rootId={ref('vm')} {...props} />,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
    },
  );
}
const drawing = async () => {
  const svg = await screen.findByRole('group', { name: 'Shop' });
  await waitFor(() => expect(svg).toHaveAttribute('aria-busy', 'false'));
  return svg;
};
const edgesIn = (svg: HTMLElement) =>
  [...svg.querySelectorAll('[data-edge]')].map(e =>
    e.getAttribute('data-edge'),
  );

describe('Diagram', () => {
  it('links and names each resource, and draws the edges between them', async () => {
    await show();
    const svg = await drawing();
    expect(
      within(svg)
        .getAllByRole('link')
        .map(a => [a.getAttribute('aria-label'), a.getAttribute('href')]),
    ).toEqual([
      ['vpc, VPC · 10.0.0.0/16', '/catalog/default/resource/vpc'],
      [
        'lb, Elastic Load Balancer, us-east-1, Public',
        '/catalog/default/resource/lb',
      ],
      ['vm, EC2 instance, us-east-1a', '/catalog/default/resource/vm'],
    ]);
    expect(within(svg).getByRole('link', { name: /^vm/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    // Not the one to the network it is in.
    expect(edgesIn(svg)).toEqual(['routes-to', 'depends-on']);

    const legend = screen.getByRole('list', { name: 'Legend' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map(item => item.textContent),
    ).toEqual(['Routes to', 'Depends on', 'Not in catalog', 'Public']);
  });

  it('has the label of an edge on its line and in the list', async () => {
    await renderInTestApp(
      <Diagram
        label="Shop"
        model={{
          items: [
            node('role', { type: 'identity' }),
            node('assets', { type: 'bucket' }),
          ],
          edges: [
            {
              kind: 'can-access',
              source: ref('role'),
              target: ref('assets'),
              label: 'read',
            },
          ],
        }}
      />,
      {
        mountedRoutes: {
          '/catalog/:namespace/:kind/:name':
            convertLegacyRouteRef(entityRouteRef),
        },
      },
    );
    expect(within(await drawing()).getByText('read')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show as list' }));
    expect(screen.getByText('Can access assets (read)')).toBeInTheDocument();
    expect(screen.getByText('Accessible to role (read)')).toBeInTheDocument();
  });

  it('can be used with the keyboard, and shows details of what has focus', async () => {
    await show();
    const svg = await drawing();
    const lb = within(svg).getByRole('link', { name: /^lb/ });
    act(() => lb.focus());
    const details = await screen.findByRole('tooltip');
    expect(details).toHaveTextContent('Layer');
    expect(details).toHaveTextContent('l7');
    expect(details).toHaveTextContent('Public');
    expect(lb).toHaveAttribute('aria-describedby', details.id);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    const viewport = () =>
      svg.querySelector('[data-viewport]')!.getAttribute('transform');
    const before = viewport();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    await userEvent.keyboard('+');
    expect(viewport()).not.toBe(before);
    await userEvent.keyboard('0');
    expect(viewport()).toBe(before);

    // Also what has no page to go to.
    await userEvent.tab();
    await userEvent.tab();
    expect(
      within(svg).getByRole('img', { name: 'gone, resource, Not in catalog' }),
    ).toHaveFocus();
  });

  it('can leave out what is not in the catalog', async () => {
    await show();
    await drawing();
    await userEvent.click(
      screen.getByRole('switch', { name: 'Show resources not in the catalog' }),
    );
    const svg = await drawing();
    expect(within(svg).queryByRole('img')).not.toBeInTheDocument();
    expect(edgesIn(svg)).toEqual(['routes-to']);
    // To show them again.
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('can leave out kinds of edge', async () => {
    await show();
    const svg = await drawing();
    await userEvent.click(screen.getByRole('button', { name: 'Connections' }));
    await userEvent.click(
      await screen.findByRole('menuitemcheckbox', { name: 'Depends on' }),
    );
    expect(edgesIn(svg)).toEqual(['routes-to']);
  });

  it('has a list that says the same', async () => {
    await show();
    await drawing();
    await userEvent.click(screen.getByRole('button', { name: 'Show as list' }));
    const list = screen.getByRole('list', { name: 'Shop' });
    expect(within(list).getByRole('link', { name: 'vm' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/vm',
    );
    expect(list).toHaveTextContent('Routes to vm');
    expect(list).toHaveTextContent('Receives traffic from lb');
    expect(list).toHaveTextContent('gone resource · Not in catalog');
    // Being in its list says so.
    expect(list).not.toHaveTextContent('Attached to');
  });

  it('shows the list if it cannot be drawn', async () => {
    jest.mocked(layoutDiagram).mockRejectedValueOnce(new Error('no layout'));
    await show();
    expect(await screen.findByText(/no layout/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Shop' })).toBeInTheDocument();
  });

  it('has no controls when compact', async () => {
    await show({ compact: true });
    await drawing();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
