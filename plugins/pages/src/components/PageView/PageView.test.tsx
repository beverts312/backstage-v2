import { PageContent } from '@beverts312/backstage-plugin-pages-common';
import { screen, waitFor, within } from '@testing-library/react';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  renderPages,
  responseError,
} from '../../__testUtils__';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

/** A document using every kind of node and mark the content schema allows. */
const RICH: PageContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Getting started' }],
    },
    {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' and ' },
        { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
        { type: 'text', text: ' with ' },
        { type: 'text', text: 'code', marks: [{ type: 'code' }] },
        { type: 'text', text: ' and a ' },
        {
          type: 'text',
          text: 'link',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'One' }] },
          ],
        },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 3 },
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Three' }] },
          ],
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Done' }] },
          ],
        },
      ],
    },
    {
      type: 'blockquote',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Quoted' }] },
      ],
    },
    {
      type: 'codeBlock',
      attrs: { language: 'typescript' },
      content: [{ type: 'text', text: 'const answer = 42;' }],
    },
    { type: 'horizontalRule' },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Name' }],
                },
              ],
            },
          ],
        },
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'API' }] },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'image',
      attrs: { src: 'https://example.com/diagram.png', alt: 'Diagram' },
    },
    {
      type: 'image',
      attrs: { assetId: '22222222-2222-4222-8222-222222222222', alt: 'Upload' },
    },
  ],
};

describe('PageView', () => {
  it('shows the page with its content rendered by Tiptap', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(
      makePageWithContent(
        { entityRef: 'component:default/payments', title: 'Runbook' },
        RICH,
      ),
    );
    renderPages(`/pages/${PAGE_ID}`, api);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Runbook' }),
    ).toBeVisible();
    expect(api.getPage).toHaveBeenCalledWith(PAGE_ID);
    expect(screen.getByText('sre')).toBeInTheDocument();
    expect(screen.getByText('payments')).toBeInTheDocument();

    const content = await screen.findByTestId('page-content');
    const view = within(content);
    expect(
      view.getByRole('heading', { level: 2, name: 'Getting started' }),
    ).toBeVisible();
    expect(view.getByText('Bold').tagName).toBe('STRONG');
    expect(view.getByText('italic').tagName).toBe('EM');
    expect(view.getByText('code').tagName).toBe('CODE');
    expect(view.getByRole('link', { name: 'link' })).toHaveAttribute(
      'href',
      'https://example.com',
    );
    expect(view.getByText('Bold').closest('p')).toHaveStyle({
      textAlign: 'center',
    });
    expect(view.getByText('One').closest('ul')).toBeInTheDocument();
    expect(view.getByText('Three').closest('ol')).toHaveAttribute('start', '3');
    expect(view.getByRole('checkbox')).toBeChecked();
    expect(view.getByText('Quoted').closest('blockquote')).toBeInTheDocument();
    const code = content.querySelector('pre code')!;
    expect(code).toHaveTextContent('const answer = 42;');
    expect(code).toHaveClass('language-typescript');
    expect(code.querySelector('.hljs-keyword')).toHaveTextContent('const');
    expect(view.getByRole('columnheader', { name: 'Name' })).toBeVisible();
    expect(view.getByRole('cell', { name: 'API' })).toBeVisible();
    expect(view.getByRole('img', { name: 'Diagram' })).toHaveAttribute(
      'src',
      'https://example.com/diagram.png',
    );
    await waitFor(() =>
      expect(view.getByRole('img', { name: 'Upload' })).toHaveAttribute(
        'src',
        'http://localhost:7007/api/pages/assets/22222222-2222-4222-8222-222222222222',
      ),
    );
    // Read only: nothing in the content can be edited.
    expect(content.querySelector('[contenteditable="true"]')).toBeNull();
  });

  it('labels drafts', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValueOnce(
      makePageWithContent(
        { status: 'draft', publishedRevisionId: null },
        undefined,
        true,
      ),
    );
    const { unmount } = renderPages(`/pages/${PAGE_ID}`, api);
    expect(await screen.findByText('Draft: not published')).toBeVisible();
    unmount();

    api.getPage.mockResolvedValueOnce(makePageWithContent({}, undefined, true));
    renderPages(`/pages/${PAGE_ID}`, api);
    expect(await screen.findByText('Draft: unpublished changes')).toBeVisible();
  });

  it('marks the page in the tree beside it', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(makePageWithContent());
    api.listPages.mockResolvedValue({
      items: [
        makePage({ id: PAGE_ID, title: 'Runbook' }),
        makePage({ id: 'other', title: 'Other' }),
      ],
    });
    renderPages(`/pages/${PAGE_ID}`, api);

    const tree = await screen.findByRole('navigation', { name: 'Pages' });
    expect(
      await within(tree).findByRole('link', { name: 'Runbook' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      within(tree).getByRole('link', { name: 'Other' }),
    ).not.toHaveAttribute('aria-current');
  });

  it('shows not found for a missing or hidden page', async () => {
    const api = mockPagesApi();
    api.getPage.mockRejectedValue(
      await responseError(404, 'NotFoundError', 'Page not found'),
    );
    renderPages(`/pages/${PAGE_ID}`, api);
    expect(await screen.findByText('Page not found')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Back to all pages' }),
    ).toHaveAttribute('href', '/pages');
  });

  it('shows other errors', async () => {
    const api = mockPagesApi();
    api.getPage.mockRejectedValue(
      await responseError(500, 'Error', 'Database is down'),
    );
    renderPages(`/pages/${PAGE_ID}`, api);
    expect(
      await screen.findByText(/Database is down/, { exact: false }),
    ).toBeInTheDocument();
  });
});
