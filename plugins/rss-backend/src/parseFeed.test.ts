import { parseFeed } from './parseFeed';

const rss = (items: string) => `<?xml version="1.0"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel><title>T</title>${items}</channel>
</rss>`;

describe('parseFeed', () => {
  it('parses RSS 2.0 items, newest first', () => {
    const items = parseFeed(
      rss(`
        <item><title>Old</title><link>https://a.test/old</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item>
        <item><title>New</title><link>https://a.test/new</link><pubDate>Tue, 02 Jan 2024 00:00:00 GMT</pubDate>
          <dc:creator>Ada</dc:creator><description>&lt;p&gt;Hello&lt;/p&gt;</description></item>`),
    );
    expect(items.map(i => i.title)).toEqual(['New', 'Old']);
    expect(items[0]).toEqual({
      title: 'New',
      link: 'https://a.test/new',
      publishedAt: '2024-01-02T00:00:00.000Z',
      author: 'Ada',
      summary: '<p>Hello</p>',
    });
  });

  it('parses a feed with a single item', () => {
    const items = parseFeed(
      rss('<item><title>One</title><link>https://a.test/1</link></item>'),
    );
    expect(items).toHaveLength(1);
    expect(items[0].publishedAt).toBeNull();
  });

  it('prefers content:encoded over description', () => {
    const [item] = parseFeed(
      rss(`<item><title>x</title><link>https://a.test/1</link>
        <description>short</description>
        <content:encoded><![CDATA[<p>long</p>]]></content:encoded></item>`),
    );
    expect(item.summary).toBe('<p>long</p>');
  });

  it('parses Atom entries and picks the alternate link', () => {
    const items = parseFeed(`<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title type="html">Release &lt;b&gt;1.0&lt;/b&gt;</title>
          <link rel="self" href="https://a.test/self"/>
          <link rel="alternate" href="https://a.test/r1"/>
          <updated>2024-03-01T10:00:00Z</updated>
          <author><name>Bob</name></author>
          <content type="html">&lt;p&gt;Notes&lt;/p&gt;</content>
        </entry>
      </feed>`);
    expect(items).toEqual([
      {
        title: 'Release 1.0',
        link: 'https://a.test/r1',
        publishedAt: '2024-03-01T10:00:00.000Z',
        author: 'Bob',
        summary: '<p>Notes</p>',
      },
    ]);
  });

  it('drops items without an http(s) link and uses the link as a missing title', () => {
    const items = parseFeed(
      rss(`
        <item><title>No link</title></item>
        <item><title>Bad</title><link>javascript:alert(1)</link></item>
        <item><link>https://a.test/untitled</link></item>`),
    );
    expect(items).toEqual([
      expect.objectContaining({
        title: 'https://a.test/untitled',
        link: 'https://a.test/untitled',
      }),
    ]);
  });

  it('ignores unparseable dates', () => {
    const [item] = parseFeed(
      rss(
        '<item><title>x</title><link>https://a.test/1</link><pubDate>soon</pubDate></item>',
      ),
    );
    expect(item.publishedAt).toBeNull();
  });

  it('rejects documents that are not feeds', () => {
    expect(() => parseFeed('<html><body/></html>')).toThrow(/not an RSS/);
    expect(() => parseFeed('')).toThrow();
  });
});
