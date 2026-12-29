import { Alert, Flex } from '@backstage/ui';
import { ReactNode } from 'react';
import { ChangeState, messageOf } from './useChange';

function getAlert(state: ChangeState) {
  switch (state.status) {
    case 'failed':
      return (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not save"
          description={messageOf(state.error)}
        />
      );
    case 'waiting':
      return (
        <Alert
          status="info"
          icon
          role="status"
          title="Saved"
          description="Waiting for the catalog to show it. You can close this."
        />
      );
    case 'late':
      return (
        <Alert
          status="info"
          icon
          role="status"
          title="Saved"
          description="The catalog doesn't show it yet, but will later."
        />
      );
    default:
      return undefined;
  }
}

/**
 * How a change is going, if there is something to say. Goes between the body and
 * the footer of a dialog, as the body scrolls.
 */
export function ChangeStatus(props: {
  state: ChangeState;
  action?: ReactNode;
}) {
  const alert = getAlert(props.state);
  return alert ? (
    <Flex direction="column" gap="2" p="3">
      {alert}
      {props.action && <div>{props.action}</div>}
    </Flex>
  ) : null;
}
