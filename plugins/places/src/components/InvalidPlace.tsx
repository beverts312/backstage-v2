import { Alert } from '@backstage/ui';

/** For a place whose `spec` can't be read. The catalog should refuse those. */
export function InvalidPlace(props: { errors: string[] }) {
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="This place is not valid"
      description={props.errors.join('; ')}
    />
  );
}
