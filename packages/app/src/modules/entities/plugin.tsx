import {
  PageBlueprint,
  createFrontendPlugin,
  createRouteRef,
} from '@backstage/frontend-plugin-api';
import AccountIcon from '@material-ui/icons/AccountBalance';
import BucketIcon from '@material-ui/icons/Storage';
import DnsIcon from '@material-ui/icons/Dns';
import LocationIcon from '@material-ui/icons/LocationOn';
import NetworkIcon from '@material-ui/icons/DeviceHub';
import RepoIcon from '@material-ui/icons/Code';

const makeEntitiesPage = (options: {
  name: string;
  title: string;
  icon: JSX.Element;
  kind: string;
  /** The `spec.type`. Without it, the page has a filter for it. */
  type?: string;
}) => {
  const { name, title, icon, kind, type } = options;
  return PageBlueprint.make({
    name,
    params: {
      path: `/entities/${name}`,
      title,
      icon,
      routeRef: createRouteRef(),
      loader: () =>
        import('./EntitiesPage').then(m => (
          <m.EntitiesPage kind={kind} type={type} />
        )),
    },
  });
};

/**
 * Pages that list the entities of one kind, and sometimes type. APIs have one from
 * the api-docs plugin.
 */
export const entitiesPlugin = createFrontendPlugin({
  pluginId: 'entities',
  extensions: [
    makeEntitiesPage({
      name: 'locations',
      title: 'Locations',
      icon: <LocationIcon fontSize="inherit" />,
      kind: 'Location',
    }),
    makeEntitiesPage({
      name: 'accounts',
      title: 'Accounts',
      icon: <AccountIcon fontSize="inherit" />,
      kind: 'Resource',
      type: 'account',
    }),
    makeEntitiesPage({
      name: 'buckets',
      title: 'Buckets',
      icon: <BucketIcon fontSize="inherit" />,
      kind: 'Resource',
      type: 'bucket',
    }),
    makeEntitiesPage({
      name: 'dns',
      title: 'DNS',
      icon: <DnsIcon fontSize="inherit" />,
      kind: 'Resource',
      type: 'dns-zone',
    }),
    makeEntitiesPage({
      name: 'networks',
      title: 'Networks',
      icon: <NetworkIcon fontSize="inherit" />,
      kind: 'Resource',
      type: 'network',
    }),
    makeEntitiesPage({
      name: 'repos',
      title: 'Repos',
      icon: <RepoIcon fontSize="inherit" />,
      kind: 'Resource',
      type: 'github-repo',
    }),
  ],
});
