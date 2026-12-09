import { startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { pagesPlugin } from './plugin';

describe('pagesPlugin', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startTestBackend({
      features: [pagesPlugin],
    });

    await request(server)
      .get('/api/pages/health')
      .set('Authorization', 'Bearer mock-none-token')
      .expect(200, { status: 'ok' });
  });
});
