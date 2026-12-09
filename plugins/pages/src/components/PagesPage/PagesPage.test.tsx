import { renderInTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { PagesPage } from './PagesPage';

describe('PagesPage', () => {
  it('renders the empty state', async () => {
    await renderInTestApp(<PagesPage />);
    expect(screen.getByText('No pages yet')).toBeInTheDocument();
  });
});
