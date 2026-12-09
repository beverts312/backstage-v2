import { useApi } from '@backstage/frontend-plugin-api';
import { DateTime } from 'luxon';
import useAsync from 'react-use/esm/useAsync';
import { calendarApiRef } from '../../api';

/** Options shared by the upcoming events components. */
export interface UpcomingOptions {
  /** The most events to show. Defaults to 5. */
  count?: number;
  /** How many days ahead to look. Defaults to 90. */
  days?: number;
  /** Only show events in these categories. */
  categories?: string[];
  /** Only show events related to this entity. */
  entityRef?: string;
}

/** Loads the next occurrences from now, filtered and capped. */
export function useUpcoming(options: UpcomingOptions) {
  const { count = 5, days = 90, categories, entityRef } = options;
  const calendarApi = useApi(calendarApiRef);
  const categoryKey = categories?.join(',') ?? '';

  return useAsync(async () => {
    const now = DateTime.now();
    const occurrences = await calendarApi.listOccurrences({
      from: now.toJSDate(),
      to: now.plus({ days }).toJSDate(),
      // The API filters by one category; several are filtered here.
      category: categories?.length === 1 ? categories[0] : undefined,
      entityRef,
    });
    return occurrences
      .filter(o => !categories?.length || categories.includes(o.category ?? ''))
      .slice(0, count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarApi, count, days, categoryKey, entityRef]);
}
