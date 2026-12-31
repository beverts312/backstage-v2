import { Alert, AlertProps } from '@backstage/ui';
import { DeviceProviderInfo } from '@beverts312/backstage-plugin-smart-home-common';

const PROBLEMS: Record<
  Exclude<DeviceProviderInfo['status'], 'ok'>,
  { status: AlertProps['status']; title: string; description: string }
> = {
  partial: {
    status: 'warning',
    title: "Some devices of $ can't be reached",
    description: 'This page updates when they are back.',
  },
  unavailable: {
    status: 'warning',
    title: '$ is not available',
    description: 'This page updates when it is back.',
  },
  'not-linked': {
    status: 'info',
    title: '$ has no linked account',
    description: 'An admin has to link it.',
  },
  'not-configured': {
    status: 'info',
    title: '$ is not set up',
    description: 'It is installed, but its settings are missing.',
  },
};

/** What is wrong with the connections to vendors. */
export function ProviderProblems(props: { providers: DeviceProviderInfo[] }) {
  return (
    <>
      {props.providers.map(({ id, status, title }) => {
        if (status === 'ok') {
          return null;
        }
        const problem = PROBLEMS[status];
        return (
          <Alert
            key={id}
            status={problem.status}
            icon
            role="status"
            title={problem.title.replace('$', () => title)}
            description={problem.description}
          />
        );
      })}
    </>
  );
}
