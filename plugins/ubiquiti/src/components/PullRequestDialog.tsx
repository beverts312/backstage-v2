import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { messageOf } from './parts';

export interface Failure {
  title: string;
  message: string;
}

/** Runs one request at a time, and keeps why the last one failed. */
export function useRequest() {
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const run = async (failureTitle: string, action: () => Promise<void>) => {
    setIsBusy(true);
    setFailure(undefined);
    try {
      await action();
    } catch (e) {
      setFailure({ title: failureTitle, message: messageOf(e as Error) });
    } finally {
      setIsBusy(false);
    }
  };
  return { isBusy, failure, run, forget: () => setFailure(undefined) };
}

/** A dialog that leads to a pull request in some steps. */
export function PullRequestDialog(props: {
  title: string;
  /** Changes when the content is another step. */
  step: string;
  failure?: Failure;
  actions: ReactNode;
  children: ReactNode;
  onClose: () => void;
}) {
  const { title, step, failure, actions, children, onClose } = props;

  // The button that led to another step is gone, and the focus with it.
  const content = useRef<HTMLDivElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) {
      lastStep.current = step;
      content.current?.focus();
    }
  }, [step]);

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={640}>
      <DialogHeader>{title}</DialogHeader>
      <DialogBody>
        <Flex
          ref={content}
          tabIndex={-1}
          direction="column"
          gap="4"
          style={{ outline: 'none' }}
        >
          {failure && (
            <Alert
              status="danger"
              icon
              role="alert"
              title={failure.title}
              description={failure.message}
            />
          )}
          {children}
        </Flex>
      </DialogBody>
      {/* There can be three buttons, which is too many for a phone. */}
      <DialogFooter style={{ flexWrap: 'wrap' }}>{actions}</DialogFooter>
    </Dialog>
  );
}

const RESULT_TITLES = {
  created: 'Pull request opened',
  'already-open': 'The pull request was already open',
  committed: 'Imported',
};

/** The last step, as props for the dialog, so that it stays the same one. */
export const resultStep = (options: {
  result: {
    status: keyof typeof RESULT_TITLES;
    pullRequestUrl?: string;
    /** When it was done without a pull request. */
    commitUrl?: string;
  };
  /** What the pull request or commit does, after "that". */
  what: string;
  onClose: () => void;
}) => ({
  title: RESULT_TITLES[options.result.status],
  step: 'result',
  actions: (
    <Button variant="primary" onPress={options.onClose}>
      Done
    </Button>
  ),
  children: (
    <Text role="status">
      <Link
        href={options.result.commitUrl ?? options.result.pullRequestUrl}
        target="_blank"
      >
        {options.result.commitUrl ? 'See the commit' : 'See the pull request'}
      </Link>{' '}
      that {options.what}.{' '}
      {options.result.commitUrl
        ? 'It can take a few minutes until the catalog shows that.'
        : 'After it is merged, it can take a few minutes until the catalog shows that.'}
    </Text>
  ),
  onClose: options.onClose,
});

const lineColor = (line: string) => {
  if (line.startsWith('+')) {
    return 'var(--bui-fg-positive)';
  }
  return line.startsWith('-') ? 'var(--bui-fg-negative)' : undefined;
};

/** What is in a file, or a diff of it. */
export function FileContent(props: {
  path: string;
  content: string;
  isDiff?: boolean;
}) {
  const { path, content, isDiff } = props;
  return (
    <figure style={{ margin: 0 }}>
      <figcaption style={{ overflowWrap: 'anywhere' }}>
        <Text variant="body-small" weight="bold">
          {path}
        </Text>
      </figcaption>
      <pre
        // Can be scrolled, so it has to be reachable by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={path}
        style={{
          margin: 0,
          padding: 'var(--bui-space-3)',
          overflow: 'auto',
          background: 'var(--bui-bg-neutral-2)',
          borderRadius: 'var(--bui-radius-2)',
        }}
      >
        {isDiff
          ? content
              .trimEnd()
              .split('\n')
              // The path is above it already.
              .slice(2)
              .map((line, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <span key={i} style={{ color: lineColor(line) }}>
                  {line}
                  {'\n'}
                </span>
              ))
          : content}
      </pre>
    </figure>
  );
}
