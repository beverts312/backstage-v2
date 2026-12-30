import { Alert } from '@backstage/ui';

/** Says why where things are, and how big they are, is missing or old. */
export function LayoutError(props: { error?: Error }) {
  return props.error ? (
    <Alert
      status="warning"
      icon
      role="alert"
      title="Could not load location and size"
      description={`Only what the catalog has is shown. ${props.error.message}`}
    />
  ) : null;
}
