import { createRouteRef } from '@backstage/frontend-plugin-api';

/**
 * The calendar page, at `/calendar`. It reads `view` (`month`, `week` or
 * `agenda`), `date` (`YYYY-MM-DD`), `category`, and `event` with `at` (an
 * occurrence's original start) to open that occurrence.
 */
export const rootRouteRef = createRouteRef();
