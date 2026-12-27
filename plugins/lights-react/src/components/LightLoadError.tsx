import { ResponseError } from '@backstage/errors';
import { Alert } from '@backstage/ui';
import { LightTexts } from '../types';

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

/**
 * Why lights could not be shown.
 *
 * @public
 */
export function LightLoadError(props: { error: Error; texts: LightTexts }) {
  const { error, texts } = props;
  const status = ResponseError.is(error) ? error.statusCode : undefined;
  if (status === 503) {
    return (
      <Alert
        status="warning"
        icon
        role="status"
        title={texts.offline.title}
        description={texts.offline.description}
      />
    );
  }
  if (status === 403) {
    return <Alert status="info" icon title="You are not allowed to see this" />;
  }
  if (status === 404) {
    return (
      <Alert
        status="warning"
        icon
        title={texts.notFound.title}
        description={texts.notFound.description}
      />
    );
  }
  if (status === 429) {
    return (
      <Alert
        status="warning"
        icon
        role="status"
        title="Too many requests"
        description={messageOf(error)}
      />
    );
  }
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="Could not get the state"
      description={messageOf(error)}
    />
  );
}
