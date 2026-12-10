import { createDevApp } from '@backstage/frontend-dev-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';

import plugin from '../src';

// Run `yarn start` in plugins/pages-backend alongside. Owner and entity
// links go to the catalog, which the real app installs too.
createDevApp({ features: [plugin, catalogPlugin] });
