import { Content } from '@backstage/core-components';
import { BreadcrumbEntry } from '@backstage/frontend-plugin-api';
import { Button, Flex, Header, Link, Skeleton } from '@backstage/ui';
import { ReactNode } from 'react';
import { Loaded } from '../useLoad';
import { LoadError } from './LoadError';

/** The page of one thing in a namespace. */
export function DetailPage<T extends { uiUrl?: string }>(props: {
  title: string;
  href: string;
  namespace: string;
  /** The tab that lists it. */
  listHref: string;
  loaded: Loaded<T>;
  /** What it is, for errors. */
  what: string;
  notFound: string;
  actions?: (value: T) => ReactNode;
  children: (value: T) => ReactNode;
}) {
  const { title, href, namespace, listHref, loaded, what, notFound } = props;
  const { value, error, isLoading, reload } = loaded;

  let body: ReactNode = (
    <div role="status" aria-label="Loading">
      <Skeleton height={200} />
    </div>
  );
  if (error) {
    body = <LoadError error={error} what={what} notFound={notFound} />;
  } else if (value) {
    body = props.children(value);
  }

  return (
    <BreadcrumbEntry entry={{ label: namespace, href: listHref }}>
      <BreadcrumbEntry entry={{ label: title, href }}>
        <Header
          title={title}
          customActions={
            <Flex gap="3" align="center">
              {value?.uiUrl && (
                <Link href={value.uiUrl} target="_blank">
                  Open in Temporal
                </Link>
              )}
              <Button
                variant="secondary"
                onPress={reload}
                isPending={isLoading}
              >
                Refresh
              </Button>
            </Flex>
          }
        />
        <Content>
          <Flex direction="column" gap="4">
            {value && props.actions?.(value)}
            {body}
          </Flex>
        </Content>
      </BreadcrumbEntry>
    </BreadcrumbEntry>
  );
}
