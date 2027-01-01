import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { getEmbeddedMap } from './getEmbeddedMap';

/** Where a building or person is, or an asset was recorded, on a map from Google. */
export function MapCard() {
  const { entity } = useEntity();
  // Checked here too, as `app.extensions` can replace the filter of the card.
  const map = getEmbeddedMap(entity, useApi(configApiRef));
  if (!map) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Map
        </Text>
      </CardHeader>
      <CardBody>
        <iframe
          title={`Map of ${map.query}`}
          src={map.url}
          loading="lazy"
          allowFullScreen
          // Backstage sends no referrer by default, and then Google refuses a key that is
          // limited to the URL of the app. This sends the origin, without the path, which
          // has the name of the entity.
          referrerPolicy="strict-origin-when-cross-origin"
          // Google doesn't support maps below 200 pixels.
          style={{ display: 'block', width: '100%', height: 300, border: 0 }}
        />
      </CardBody>
    </Card>
  );
}
