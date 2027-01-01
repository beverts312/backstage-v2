import { Alert } from '@backstage/ui';

/** Says why there is only a list, if there is no map. */
export function MapAlert(props: { isSetUp: boolean; hasFailed: boolean }) {
  if (!props.isSetUp) {
    return (
      <Alert
        status="info"
        icon
        title="The map isn't set up"
        description="It needs a key and a map ID from Google, under maps.javascript in the config."
      />
    );
  }
  return props.hasFailed ? (
    <Alert
      status="warning"
      icon
      role="alert"
      title="Could not load the map from Google"
      description="Everything is still in the list."
    />
  ) : null;
}
