import { renderInTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { GlossaryPage } from './GlossaryPage';

describe('GlossaryPage', () => {
  it('renders the empty state', async () => {
    await renderInTestApp(<GlossaryPage />);
    expect(screen.getByText('No terms yet')).toBeInTheDocument();
  });
});
