import { renderInTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { GlossarySearchResultListItem } from './GlossarySearchResultListItem';

const result = {
  title: 'Service Level Objective (SLO)',
  text: 'Reliability target\nA target value for a service level indicator.',
  location: '/glossary/service-level-objective',
  acronyms: ['SLO'],
  synonyms: ['Reliability target'],
  summary: 'A target value for a service level indicator.',
};

describe('GlossarySearchResultListItem', () => {
  it('shows the name with acronyms, the summary and other names', async () => {
    await renderInTestApp(<GlossarySearchResultListItem result={result} />);

    expect(
      screen.getByRole('link', { name: 'Service Level Objective (SLO)' }),
    ).toHaveAttribute('href', '/glossary/service-level-objective');
    expect(
      screen.getByText('A target value for a service level indicator.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Glossary term · Also called Reliability target'),
    ).toBeInTheDocument();
  });

  it('highlights the matched words', async () => {
    await renderInTestApp(
      <GlossarySearchResultListItem
        result={result}
        highlight={{
          preTag: '<em>',
          postTag: '</em>',
          fields: {
            title: '<em>Service</em> Level Objective (SLO)',
            text: 'A target value for a <em>service</em> level indicator.',
          },
        }}
      />,
    );

    const marks = document.querySelectorAll('mark');
    expect([...marks].map(mark => mark.textContent)).toEqual([
      'Service',
      'service',
    ]);
    expect(screen.getByRole('link')).toHaveTextContent(
      'Service Level Objective (SLO)',
    );
  });

  it('falls back to the text for documents without a summary', async () => {
    await renderInTestApp(
      <GlossarySearchResultListItem
        result={{
          title: 'Toil',
          text: 'Manual work.',
          location: '/glossary/toil',
        }}
      />,
    );

    expect(screen.getByText('Manual work.')).toBeInTheDocument();
    expect(screen.getByText('Glossary term')).toBeInTheDocument();
  });
});
