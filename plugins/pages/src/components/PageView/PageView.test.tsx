import { act, screen, waitFor, within } from '@testing-library/react';
import {
  doc,
  makePage,
  RICH_CONTENT as RICH,
  makePageWithContent,
  mockPagesApi,
  renderPages,
  responseError,
} from '../../__testUtils__';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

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

    // The content is rendered again, in a new element, once uploaded
    // images' URLs are known: wait for that, so that the checks below see
    // the final render.
    await waitFor(() =>
      expect(
        within(screen.getByTestId('page-content')).getByRole('img', {
          name: 'Upload',
        }),
      ).toHaveAttribute(
        'src',
        'http://localhost:7007/api/pages/assets/22222222-2222-4222-8222-222222222222',
      ),
    );
    const content = screen.getByTestId('page-content');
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
    // Read only: nothing in the content can be edited.
    expect(content.querySelector('[contenteditable="true"]')).toBeNull();
  });

  it.each([
    [
      'Draft',
      makePageWithContent(
        { status: 'draft', publishedRevisionId: null },
        undefined,
        true,
      ),
      true,
    ],
    ['Unpublished changes', makePageWithContent({}, undefined, true), true],
    ['Published', makePageWithContent(), false],
  ])(
    'shows the status %s, and a Publish button when there is something to publish',
    async (status, value, canPublish) => {
      const api = mockPagesApi();
      api.getPage.mockResolvedValue(value);
      renderPages(`/pages/${PAGE_ID}`, api);
      expect(await screen.findByText(status)).toBeVisible();
      expect(!!screen.queryByRole('button', { name: 'Publish' })).toBe(
        canPublish,
      );
    },
  );

  it('shows uploaded images once the backend has set the user cookie', async () => {
    const api = mockPagesApi();
    let issue: (value: { expiresAt: string }) => void = () => {};
    api.issueAssetCookie.mockReturnValue(
      new Promise(resolve => {
        issue = resolve;
      }),
    );
    // Saved by the editor with the image's URL, which needs the cookie.
    api.getPage.mockResolvedValue(
      makePageWithContent(
        {},
        {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Getting started' }],
            },
            {
              type: 'image',
              attrs: {
                assetId: '22222222-2222-4222-8222-222222222222',
                src: 'http://localhost:7007/api/pages/assets/22222222-2222-4222-8222-222222222222',
                alt: 'Upload',
              },
            },
          ],
        },
      ),
    );
    renderPages(`/pages/${PAGE_ID}`, api);

    const content = await screen.findByTestId('page-content');
    await waitFor(() => expect(api.issueAssetCookie).toHaveBeenCalled());
    // Not loaded yet: without the cookie the backend would refuse it.
    expect(
      within(content).getByRole('img', { name: 'Upload' }),
    ).not.toHaveAttribute('src');
    expect(within(content).getByText('Getting started')).toBeVisible();

    await act(async () => issue({ expiresAt: '2099-01-01T00:00:00.000Z' }));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('page-content')).getByRole('img', {
          name: 'Upload',
        }),
      ).toHaveAttribute(
        'src',
        'http://localhost:7007/api/pages/assets/22222222-2222-4222-8222-222222222222',
      ),
    );
  });

  it('shows uploaded images even if the cookie could not be set', async () => {
    const api = mockPagesApi();
    api.issueAssetCookie.mockRejectedValue(new Error('offline'));
    api.getPage.mockResolvedValue(makePageWithContent({}, RICH));
    renderPages(`/pages/${PAGE_ID}`, api);
    await waitFor(() =>
      expect(
        within(screen.getByTestId('page-content')).getByRole('img', {
          name: 'Upload',
        }),
      ).toHaveAttribute('src'),
    );
  });

  it('asks for no cookie when the page has no uploaded images', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(makePageWithContent({}, doc('Plain')));
    renderPages(`/pages/${PAGE_ID}`, api);
    expect(await screen.findByText('Plain')).toBeVisible();
    expect(api.issueAssetCookie).not.toHaveBeenCalled();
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
