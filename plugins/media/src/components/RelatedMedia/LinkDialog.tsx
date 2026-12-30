import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import { ReactNode } from 'react';
import { LinkState } from './useLinkAssets';

export const countAssets = (n: number) =>
  `${n} ${n === 1 ? 'asset' : 'assets'}`;

export const titleOf = ({ metadata }: Entity) =>
  metadata.title ?? metadata.name;

function Outcome({ state }: { state: LinkState }) {
  const { total, done, failed } = state;
  const skipped = total - done.length - failed.length;
  return (
    <Flex direction="column" gap="3">
      {done.length > 0 && (
        <Alert
          status="success"
          icon
          role="status"
          title={`Saved ${countAssets(done.length)}`}
          description="The catalog normally shows it in a few seconds."
        />
      )}
      {failed.length > 0 && (
        <>
          <Alert
            status="danger"
            icon
            role="alert"
            title={`Could not save ${countAssets(failed.length)}`}
          />
          <ul
            style={{
              margin: 0,
              paddingInlineStart: 20,
              overflowWrap: 'anywhere',
            }}
          >
            {failed.map(({ asset, message }) => (
              <li key={stringifyEntityRef(asset)}>
                <Text>
                  {titleOf(asset)}: {message}
                </Text>
              </li>
            ))}
          </ul>
        </>
      )}
      {skipped > 0 && (
        <Alert
          status="info"
          icon
          title={`Stopped before ${countAssets(skipped)}`}
        />
      )}
    </Flex>
  );
}

/** Asks what to relate, and then shows how that goes. */
export function LinkDialog(props: {
  title: string;
  /** The form. */
  children: ReactNode;
  state: LinkState;
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const { state, onClose } = props;
  const { status, isStopping } = state;
  const isRunning = status === 'running';
  return (
    <Dialog
      isOpen
      // While it runs, it has to be stopped first.
      onOpenChange={isOpen => !isOpen && !isRunning && onClose()}
      width={560}
    >
      <DialogHeader>{props.title}</DialogHeader>
      <DialogBody>
        {status === 'idle' && props.children}
        {isRunning && (
          <Text role="status">
            {isStopping
              ? 'Stopping after this asset…'
              : `${state.done.length + state.failed.length} of ${countAssets(
                  state.total,
                )} done…`}
          </Text>
        )}
        {status === 'finished' && <Outcome state={state} />}
      </DialogBody>
      <DialogFooter>
        {isRunning ? (
          <Button
            variant="secondary"
            isDisabled={isStopping}
            onPress={props.onStop}
          >
            Stop
          </Button>
        ) : (
          <Button variant="secondary" onPress={onClose}>
            {status === 'idle' ? 'Cancel' : 'Close'}
          </Button>
        )}
        {status === 'idle' && (
          <Button isDisabled={!props.canSubmit} onPress={props.onSubmit}>
            {props.submitLabel}
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
