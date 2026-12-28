import {
  useAppLocation,
  useAppSearchParams,
} from '@backstage/frontend-plugin-api';
import { Button, Flex } from '@backstage/ui';

/** The cursors of the pages before this one. Shared links don't have it. */
interface PageState {
  previous?: Array<string | null>;
}

/** Goes through the pages of a list, with the cursor in the URL. */
export function PageButtons(props: {
  nextCursor?: string;
  isLoading: boolean;
}) {
  const { nextCursor, isLoading } = props;
  const [params, setParams] = useAppSearchParams();
  const previous = (useAppLocation().state as PageState | null)?.previous ?? [];
  const cursor = params.get('cursor');

  const goTo = (next: string | null, state: PageState = {}) => {
    const target = new URLSearchParams(params);
    target.delete('cursor');
    if (next) {
      target.set('cursor', next);
    }
    setParams(target, { state });
  };

  if (!cursor && !nextCursor) {
    return null;
  }
  return (
    <Flex gap="2" justify="end">
      <Button
        variant="tertiary"
        isDisabled={!cursor}
        onPress={() => goTo(null)}
      >
        First page
      </Button>
      <Button
        variant="secondary"
        isDisabled={!previous.length}
        onPress={() =>
          goTo(previous[previous.length - 1], {
            previous: previous.slice(0, -1),
          })
        }
      >
        Previous page
      </Button>
      <Button
        variant="secondary"
        // Until then, it is the next page of what was there before.
        isDisabled={isLoading || !nextCursor}
        onPress={() => goTo(nextCursor!, { previous: [...previous, cursor] })}
      >
        Next page
      </Button>
    </Flex>
  );
}
