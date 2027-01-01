import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { escape } from 'lodash';
import express from 'express';

export interface FrameOptions {
  /** For the Maps JavaScript API. */
  apiKey: string;
  mapId: string;
  /** Of the app, which is the only one that may have the frame. */
  appOrigin: string;
}

const STYLES = `
html, body, #map { height: 100%; margin: 0; }
.area {
  box-sizing: border-box; min-width: 32px; height: 32px; padding: 0 6px;
  border: 3px dashed #174ea6; border-radius: 16px; background: #d2e3fcd9; color: #174ea6;
  font: bold 14px/26px sans-serif; text-align: center; transform: translateY(50%);
}
/* Filled and without a dashed line, as these are exact. */
.media {
  box-sizing: border-box; min-width: 24px; height: 24px; padding: 0 6px;
  border: 2px solid #fff; border-radius: 12px; background: #b3261e; color: #fff;
  box-shadow: 0 1px 3px #0006;
  font: bold 13px/20px sans-serif; text-align: center; transform: translateY(50%);
}
/* Under what is more exact, and large enough to still be seen there. */
.region { min-width: 44px; height: 44px; border-radius: 22px; line-height: 38px; }
.country { min-width: 56px; height: 56px; border-radius: 28px; line-height: 50px; }
.selected { filter: drop-shadow(0 0 4px #e8710a) drop-shadow(0 0 4px #e8710a); }
`;

/**
 * The page with Google's map, which the app has in a frame. Google's script runs here instead of
 * in the app, where it could do everything that the user can.
 */
export async function createFrameRouter(
  options: FrameOptions,
): Promise<express.Router> {
  const { apiKey, appOrigin, mapId } = options;
  const script = await readFile(
    resolvePackagePath(
      '@beverts312/backstage-plugin-maps-backend',
      'assets/frame.js',
    ),
    'utf8',
  );
  const router = express.Router();
  router.get('/frame', (_req, res) => {
    const nonce = randomBytes(16).toString('base64');
    // Instead of those of the app, which this is stricter than.
    res.removeHeader('X-Frame-Options');
    res.set({
      'Content-Security-Policy': [
        "default-src 'none'",
        // Also if someone opens it outside of the frame, as it has the origin of the app.
        'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
        `frame-ancestors ${appOrigin}`,
        "base-uri 'none'",
        `script-src 'nonce-${nonce}' 'strict-dynamic'`,
        // Google's script adds styles without a nonce.
        "style-src 'unsafe-inline' https://fonts.googleapis.com",
        'font-src https://fonts.gstatic.com',
        'img-src https://maps.googleapis.com https://maps.gstatic.com data:',
        'connect-src https://maps.googleapis.com https://maps.gstatic.com',
      ].join(';'),
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-store',
    });
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Map</title><style>${STYLES}</style></head>
<body><div id="map"></div>
<script nonce="${nonce}" data-key="${escape(apiKey)}" data-map-id="${escape(
      mapId,
    )}">${script}</script>
</body></html>`);
  });
  return router;
}
