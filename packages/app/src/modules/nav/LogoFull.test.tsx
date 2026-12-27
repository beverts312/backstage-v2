import { screen } from '@testing-library/react';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import { LogoFull } from './LogoFull';

describe('LogoFull', () => {
  it('shows the app title', async () => {
    await renderInTestApp(<LogoFull />, {
      config: { app: { title: 'Command Center' } },
    });

    expect(await screen.findByText('Command Center')).toBeInTheDocument();
  });
});
