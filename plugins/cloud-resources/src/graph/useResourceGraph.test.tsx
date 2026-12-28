import { Entity } from '@backstage/catalog-model';
import { TestApiProvider } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { ResourceGraphOptions } from './resourceGraph';
import { useResourceGraph } from './useResourceGraph';

// A new object each time, as callers may not memoize it.
const queue = (): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'orders', namespace: 'default', etag: '1' },
  spec: { type: 'queue', owner: 'team-a', deadLetterQueue: 'dlq' },
});

function render(initialProps: ResourceGraphOptions = {}) {
  const catalog = catalogApiMock({ entities: [queue()] });
  const request = jest.spyOn(catalog, 'getEntitiesByRefs');
  const hook = renderHook(
    (options: ResourceGraphOptions) => useResourceGraph(queue(), options),
    {
      initialProps,
      wrapper: ({ children }: { children?: ReactNode }) => (
        <TestApiProvider apis={[[catalogApiRef, catalog]]}>
          {children}
        </TestApiProvider>
      ),
    },
  );
  return { ...hook, request };
}

describe('useResourceGraph', () => {
  it('loads the graph once for the same options', async () => {
    const { result, rerender, request } = render({
      edgeKinds: ['dead-letters-to', 'triggers'],
    });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.graph?.nodes.map(node => node.ref)).toEqual([
      'resource:default/orders',
      'resource:default/dlq',
    ]);

    rerender({ edgeKinds: ['triggers', 'dead-letters-to'] });
    expect(result.current.loading).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('loads again when the options change', async () => {
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.graph?.nodes).toHaveLength(2));
    rerender({ edgeKinds: ['triggers'] });
    await waitFor(() => expect(result.current.graph?.nodes).toHaveLength(1));
  });

  it('returns the error of a failed request', async () => {
    const { result, request, rerender } = render({ depth: 0 });
    request.mockRejectedValue(new Error('no catalog'));
    rerender({ depth: 1 });
    await waitFor(() =>
      expect(result.current.error?.message).toBe('no catalog'),
    );
    expect(result.current.graph).toBeUndefined();
  });
});
