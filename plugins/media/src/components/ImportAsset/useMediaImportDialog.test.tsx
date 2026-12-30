import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { mediaApiRef } from '../../api';
import { useMediaImportDialog } from './useMediaImportDialog';

function Probe() {
  return <p>{useMediaImportDialog() ? 'can import' : 'no import'}</p>;
}

const render = (result: AuthorizeResult, isInstalled = true) => {
  const permissionApi = { authorize: jest.fn(async () => ({ result })) };
  const apis: any[] = [[permissionApiRef, permissionApi]];
  if (isInstalled) {
    apis.push([mediaApiRef, {}]);
  }
  renderInTestApp(
    <TestApiProvider apis={apis as any}>
      {/* Permissions are cached, also between tests. */}
      <SWRConfig value={{ provider: () => new Map() }}>
        <Probe />
      </SWRConfig>
    </TestApiProvider>,
  );
  return permissionApi;
};

describe('useMediaImportDialog', () => {
  it('has a dialog for those who may import', async () => {
    render(AuthorizeResult.ALLOW);
    expect(await screen.findByText('can import')).toBeVisible();
  });

  it.each([
    ['the user may not import', AuthorizeResult.DENY, true],
    ['there is no media plugin', AuthorizeResult.ALLOW, false],
  ])('has none if %s', async (_, result, isInstalled) => {
    const { authorize } = render(result, isInstalled);
    expect(await screen.findByText('no import')).toBeVisible();
    await Promise.all(authorize.mock.results.map(({ value }) => value));
    expect(screen.queryByText('can import')).toBeNull();
  });
});
