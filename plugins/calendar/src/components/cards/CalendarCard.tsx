import {
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Link,
  Text,
} from '@backstage/ui';
import { ReactNode } from 'react';
import { useCalendarLinks } from './useCalendarLinks';

/** A card with a title and a link to the calendar page. */
export function CalendarCard(props: { title: string; children: ReactNode }) {
  const { calendarHref } = useCalendarLinks();
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {props.title}
        </Text>
      </CardHeader>
      <CardBody>{props.children}</CardBody>
      {calendarHref && (
        <CardFooter>
          <Link href={calendarHref} variant="body-small">
            Open calendar
          </Link>
        </CardFooter>
      )}
    </Card>
  );
}
