import { Entity } from '@backstage/catalog-model';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { listEntities } from './listEntities';

const entity = (name: string, title?: string): Entity => ({
  apiVersion: 'x/v1',
  kind: 'X',
  metadata: { name, namespace: 'default', ...(title && { title }) },
});

describe('listEntities', () => {
  it('has the first ones, and counts them all', async () => {
    const catalogApi = catalogApiMock({
      entities: [entity('a', 'Zoo'), entity('b'), entity('c', 'Ant')],
    });
    const queryEntities = jest.spyOn(catalogApi, 'queryEntities');
    const list = (limit: number) =>
      listEntities(catalogApi, {
        filter: { kind: 'X' },
        order: [{ field: 'metadata.title', order: 'asc' }],
        limit,
      });
    const { items, totalItems } = await list(3);
    expect(items.map(({ metadata }) => metadata.name)).toEqual(['c', 'a', 'b']);
    expect(totalItems).toBe(3);
    expect(await list(1)).toMatchObject({
      items: [{ metadata: { name: 'c' } }],
      totalItems: 3,
    });
    // The real one leaves out those without the field, which the mock doesn't.
    for (const [request] of queryEntities.mock.calls) {
      expect(request).not.toHaveProperty('orderFields');
    }
  });
});
