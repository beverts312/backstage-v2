import { createDevApp } from '@backstage/frontend-dev-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';

import plugin from '../src';

// The catalog provides the owner filter's groups and the owner links. Run
// the glossary-backend dev backend alongside for terms.
createDevApp({ features: [plugin, catalogPlugin] });
