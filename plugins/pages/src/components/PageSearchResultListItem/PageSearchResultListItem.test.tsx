import { renderInTestApp } from '@backstage/frontend-test-utils';
import { SearchDocument } from '@backstage/plugin-search-common';
import { screen } from '@testing-library/react';
import { PageSearchResultListItem } from './PageSearchResultListItem';

const result = {
  title: 'Onboarding',
  text: 'Welcome aboard.\nRead the handbook.',
  location: '/pages/0b1c2d3e',
};

describe('PageSearchResultListItem', () => {
  it('shows the title as a link, and the start of the text', async () => {
    await renderInTestApp(<PageSearchResultListItem result={result} />);

    expect(screen.getByRole('link', { name: 'Onboarding' })).toHaveAttribute(
      'href',
      '/pages/0b1c2d3e',
    );
    expect(screen.getByText(/Welcome aboard\./)).toBeInTheDocument();
    expect(screen.getByText('Page')).toBeInTheDocument();
  });

  it('names the entity the page belongs to', async () => {
    await renderInTestApp(
      <PageSearchResultListItem
        result={
          { ...result, entityRef: 'component:default/api' } as SearchDocument
        }
      />,
    );

    expect(
      screen.getByText('Page · component:default/api'),
    ).toBeInTheDocument();
  });

  it('highlights the matched words', async () => {
    await renderInTestApp(
      <PageSearchResultListItem
        result={result}
        highlight={{
          preTag: '<em>',
          postTag: '</em>',
          fields: {
            title: '<em>Onboarding</em>',
            text: 'Read the <em>handbook</em>.',
          },
        }}
      />,
    );

    const marks = document.querySelectorAll('mark');
    expect([...marks].map(mark => mark.textContent)).toEqual([
      'Onboarding',
      'handbook',
    ]);
  });

  it('renders nothing without a result', async () => {
    await renderInTestApp(<PageSearchResultListItem />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
