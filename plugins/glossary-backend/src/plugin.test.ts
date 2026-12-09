import { startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { glossaryPlugin } from './plugin';

describe('glossaryPlugin', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startTestBackend({
      features: [glossaryPlugin],
    });

    await request(server)
      .get('/api/glossary/health')
      .set('Authorization', 'Bearer mock-none-token')
      .expect(200, { status: 'ok' });
  });
});
