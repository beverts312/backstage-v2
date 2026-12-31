/*
 * Hi!
 *
 * Note that this is an EXAMPLE Backstage backend. Please check the README.
 *
 * Happy hacking!
 */

import { createBackend } from '@backstage/backend-defaults';
import { catalogModuleBackstageApis } from './backstageApis';

const backend = createBackend();

backend.add(import('@backstage/plugin-app-backend'));
backend.add(import('@backstage/plugin-proxy-backend'));

// scaffolder plugin
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('@backstage/plugin-scaffolder-backend-module-github'));
backend.add(
  import('@backstage/plugin-scaffolder-backend-module-notifications'),
);
// Templates that start Temporal workflows; see plugins/scaffolder-backend-module-temporal
backend.add(
  import('@beverts312/backstage-plugin-scaffolder-backend-module-temporal'),
);

// techdocs plugin
backend.add(import('@backstage/plugin-techdocs-backend'));

// auth plugin
backend.add(import('@backstage/plugin-auth-backend'));
// See https://backstage.io/docs/auth/google/provider
backend.add(import('@backstage/plugin-auth-backend-module-google-provider'));

// catalog plugin
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(
  import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'),
);

// See https://backstage.io/docs/integrations/github/discovery
backend.add(import('@backstage/plugin-catalog-backend-module-github'));

// See https://backstage.io/docs/features/software-catalog/configuration#subscribing-to-catalog-errors
backend.add(import('@backstage/plugin-catalog-backend-module-logs'));

// Adds an API entity for each plugin that serves an OpenAPI spec
backend.add(catalogModuleBackstageApis);

// Lists the entities that failed to process or are pending, on a tab of DevTools
backend.add(import('@backstage/plugin-catalog-backend-module-unprocessed'));

// Validates cloud resource entities and emits their relations; see plugins/cloud-resources
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-cloud-resources'),
);

// Adds buildings and rooms (the Place kind); see plugins/catalog-backend-module-places
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-places'),
);
backend.add(import('@beverts312/backstage-plugin-places-backend'));

// Adds smart home devices (the Device kind); see plugins/catalog-backend-module-smart-home
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-smart-home'),
);

// Checks contacts, and relates them to each other; see plugins/catalog-backend-module-contacts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-contacts'),
);
backend.add(import('@beverts312/backstage-plugin-contacts-backend'));

// Finds where buildings and contacts are, for the map; see plugins/maps-backend
backend.add(import('@beverts312/backstage-plugin-maps-backend'));

// Adds media assets (the MediaAsset kind); see plugins/catalog-backend-module-media
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-media'),
);

// permission plugin
backend.add(import('@backstage/plugin-permission-backend'));
// The app's permission policy; see plugins/permission-backend-module-app-policy
backend.add(
  import('@internal/backstage-plugin-permission-backend-module-app-policy'),
);

// search plugin
backend.add(import('@backstage/plugin-search-backend'));

// search engine
// See https://backstage.io/docs/features/search/search-engines
backend.add(import('@backstage/plugin-search-backend-module-pg'));

// search collators
backend.add(import('@backstage/plugin-search-backend-module-catalog'));
backend.add(import('@backstage/plugin-search-backend-module-techdocs'));
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-glossary'),
);
backend.add(import('@beverts312/backstage-plugin-search-backend-module-pages'));
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-security'),
);

// kubernetes plugin
backend.add(import('@backstage/plugin-kubernetes-backend'));

// user settings plugin
backend.add(import('@backstage/plugin-user-settings-backend'));

// notifications and signals plugins
backend.add(import('@backstage/plugin-notifications-backend'));
backend.add(import('@backstage/plugin-signals-backend'));

// devtools plugin
backend.add(import('@backstage/plugin-devtools-backend'));

// mcp actions plugin
backend.add(import('@backstage/plugin-mcp-actions-backend'));

// pages plugin
backend.add(import('@beverts312/backstage-plugin-pages-backend'));

// glossary plugin
backend.add(import('@beverts312/backstage-plugin-glossary-backend'));

// company calendar plugin; see plugins/calendar
backend.add(import('@beverts312/backstage-plugin-calendar-backend'));

// rss feed plugin; see plugins/rss
backend.add(import('@beverts312/backstage-plugin-rss-backend'));

// gcs plugin: serves Google Cloud Storage buckets over HTTP; see plugins/gcs-backend
backend.add(import('@beverts312/backstage-plugin-gcs-backend'));
// Adds entities from YAML files in buckets; see plugins/catalog-backend-module-gcs
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-gcs'));

// s3 plugin: serves Amazon S3 buckets over HTTP; see plugins/s3-backend
backend.add(import('@beverts312/backstage-plugin-s3-backend'));

// storage plugin: browse the buckets in the catalog; see plugins/storage
backend.add(import('@beverts312/backstage-plugin-storage-backend'));

// media plugin: serves the files of media assets; see plugins/media-backend
backend.add(import('@beverts312/backstage-plugin-media-backend'));

// TP-Link Kasa devices, for the smart home plugin; see plugins/kasa-node
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-kasa'),
);

// Ring: links the account and exports recordings; see plugins/ring-backend. Its cameras are
// in the smart home plugin
backend.add(import('@beverts312/backstage-plugin-ring-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-ring'));
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-ring'),
);

// security plugin: policies, findings and CVEs; see plugins/security-backend
backend.add(import('@beverts312/backstage-plugin-security-backend'));

// smart home plugin: the devices of every vendor; see plugins/smart-home-backend
backend.add(import('@beverts312/backstage-plugin-smart-home-backend'));

// Govee lights, for the smart home plugin; see plugins/govee-node
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-govee'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-govee'),
);

// Nest thermostats, likewise; see plugins/nest-node
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-nest'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-nest'));

// Philips Hue devices, likewise; see plugins/hue-node
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-hue'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-hue'));

// UniFi Protect sensors, cameras and floodlights, likewise; see plugins/protect-node
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-protect'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-protect'),
);

// temporal plugin: browse Temporal clusters; see plugins/temporal-backend
backend.add(import('@beverts312/backstage-plugin-temporal-backend'));

// ubiquiti plugin: Ubiquiti UniFi networks; see plugins/ubiquiti-backend
backend.add(import('@beverts312/backstage-plugin-ubiquiti-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-ubiquiti'),
);

backend.start();
