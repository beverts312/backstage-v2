import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';

/** An RSS 2.0 feed of release notes. */
export const RELEASES_FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Example releases</title>
    <link>https://example.test/releases</link>
    <description>Release notes for the example product</description>
    <item>
      <title>Release 2.1.0</title>
      <link>https://example.test/releases/2.1.0</link>
      <pubDate>Tue, 08 Dec 2026 15:00:00 GMT</pubDate>
      <dc:creator>Ada Admin</dc:creator>
      <description>&lt;p&gt;Adds &lt;strong&gt;feed caching&lt;/strong&gt; and fixes two bugs.&lt;/p&gt;&lt;script&gt;alert('xss')&lt;/script&gt;</description>
    </item>
    <item>
      <title>Release 2.0.0</title>
      <link>https://example.test/releases/2.0.0</link>
      <pubDate>Mon, 30 Nov 2026 15:00:00 GMT</pubDate>
      <dc:creator>Alice Owner</dc:creator>
      <description>&lt;p&gt;The new &lt;a href="https://example.test/docs"&gt;documentation&lt;/a&gt; is live.&lt;/p&gt;</description>
    </item>
    <item>
      <title>Release 1.9.3</title>
      <link>https://example.test/releases/1.9.3</link>
      <pubDate>Fri, 20 Nov 2026 15:00:00 GMT</pubDate>
      <description>Security fixes.</description>
    </item>
  </channel>
</rss>
`;

/** An Atom feed of status updates. */
export const STATUS_FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Example status</title>
  <id>https://example.test/status</id>
  <updated>2026-12-07T09:30:00Z</updated>
  <entry>
    <title>Incident resolved: slow builds</title>
    <id>https://example.test/status/2</id>
    <link rel="alternate" href="https://example.test/status/2"/>
    <updated>2026-12-07T09:30:00Z</updated>
    <author><name>Bob Reader</name></author>
    <summary type="html">&lt;p&gt;Builds are back to normal speed.&lt;/p&gt;</summary>
  </entry>
  <entry>
    <title>Investigating slow builds</title>
    <id>https://example.test/status/1</id>
    <link rel="alternate" href="https://example.test/status/1"/>
    <updated>2026-12-07T08:00:00Z</updated>
    <summary>We are looking into slow builds.</summary>
  </entry>
</feed>
`;

/**
 * Serves example feeds from the backend itself, at `/fixtures/rss/releases.xml`
 * and `/fixtures/rss/status.atom`, so the dev feeds need no internet. The rss
 * plugin only reaches them because the dev app config sets
 * `rss.allowPrivateNetworks`.
 */
export const rssFixturesPlugin = createBackendPlugin({
  pluginId: 'rss-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        const feeds: Record<string, { type: string; body: string }> = {
          '/releases.xml': { type: 'application/rss+xml', body: RELEASES_FEED },
          '/status.atom': { type: 'application/atom+xml', body: STATUS_FEED },
        };
        rootHttpRouter.use('/fixtures/rss', (req, res, next) => {
          const feed = feeds[req.path];
          if (!feed) {
            next();
            return;
          }
          res.type(feed.type).send(feed.body);
        });
      },
    });
  },
});
