import type { GcsBucket } from '@beverts312/backstage-plugin-gcs-node';
import type { S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import { randomUUID } from 'crypto';
import express from 'express';
import Router from 'express-promise-router';
import { pipeline } from 'stream/promises';

type Bucket = S3Bucket | GcsBucket;

/**
 * Makes the signed URLs of in-memory buckets work. By themselves they lead nowhere.
 * As with real ones, anyone who has a URL can use it until it expires, and only for
 * one file.
 */
export function withSignedUrls<B extends Bucket>(
  getBucket: (name: string) => B,
  /** Where the router is served. */
  baseUrl: string,
): { bucket: (name: string) => B; router: express.Router } {
  const signed = new Map<
    string,
    {
      bucket: Bucket;
      key: string;
      expiresAt: number;
      contentType?: string;
      download?: string;
    }
  >();

  const bucket = (name: string): B => {
    const original = getBucket(name);
    const signedReadUrl: Bucket['signedReadUrl'] = async (key, options) => {
      // For its checks.
      await original.signedReadUrl(key, options);
      const { expiresIn, ...rest } = options;
      const id = randomUUID();
      const expiresAt = Date.now() + expiresIn * 1000;
      signed.set(id, { bucket: original, key, expiresAt, ...rest });
      return `${baseUrl}/${id}`;
    };
    return Object.assign(Object.create(original), { signedReadUrl });
  };

  const router = Router();
  router.get('/:id', async (req, res) => {
    const file = signed.get(req.params.id);
    if (!file || file.expiresAt <= Date.now()) {
      signed.delete(req.params.id);
      res.status(403).type('text/plain').send('Request has expired');
      return;
    }
    const info = await file.bucket.head(file.key);
    if (!info) {
      res.status(404).type('text/plain').send('No such object');
      return;
    }
    if (file.download !== undefined) {
      res.attachment(file.download);
    }
    res.set({
      'Accept-Ranges': 'bytes',
      'Content-Type': file.contentType ?? info.contentType,
      ETag: `"${info.etag}"`,
    });
    const ranges = req.range(info.size);
    if (ranges === -1) {
      res.status(416).set('Content-Range', `bytes */${info.size}`).end();
      return;
    }
    let range: { start: number; end: number } | undefined;
    if (Array.isArray(ranges) && ranges.length === 1) {
      range = { start: ranges[0].start, end: ranges[0].end };
      res
        .status(206)
        .set('Content-Range', `bytes ${range.start}-${range.end}/${info.size}`);
    }
    res.set(
      'Content-Length',
      String(range ? range.end - range.start + 1 : info.size),
    );
    const body = await file.bucket.read(file.key, range && { range });
    // Browsers often stop halfway, to ask for another part.
    await pipeline(body, res).catch(() => {});
  });
  return { bucket, router };
}
