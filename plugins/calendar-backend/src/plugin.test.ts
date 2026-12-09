import { startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { calendarPlugin } from './plugin';

describe('calendarPlugin', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startTestBackend({ features: [calendarPlugin] });

    const response = await request(server).get('/api/calendar/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
