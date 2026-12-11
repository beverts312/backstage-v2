import { useApi } from '@backstage/frontend-plugin-api';
import {
  INLINE_ASSET_MIME_TYPES,
  PageAsset,
} from '@beverts312/backstage-plugin-pages-common';
import { Editor } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pagesApiRef } from '../api';
import { errorMessage } from '../components/PageActions/errorMessage';

/** An upload in progress, or one that failed and can be retried. */
export interface AssetUpload {
  id: string;
  filename: string;
  /** Fraction sent, 0 to 1. */
  progress: number;
  status: 'uploading' | 'failed';
  error?: string;
}

interface Tracked extends AssetUpload {
  file: File;
  /** Where to insert the asset; kept up to date as the document changes. */
  pos: number;
  controller: AbortController;
}

let nextId = 0;

/** The node to insert for an uploaded asset: an image, or a download link. */
export function assetContent(asset: PageAsset, url: string) {
  if (INLINE_ASSET_MIME_TYPES.includes(asset.mimeType)) {
    return {
      type: 'image',
      attrs: { assetId: asset.id, src: url, alt: asset.filename },
    };
  }
  return {
    type: 'text',
    text: asset.filename,
    marks: [{ type: 'link', attrs: { href: url } }],
  };
}

/**
 * Uploads files to a page from the editor and inserts each one where it was
 * dropped or pasted once it is stored.
 */
export function useAssetUploads(editor: Editor, pageId: string) {
  const pagesApi = useApi(pagesApiRef);
  const tracked = useRef(new Map<string, Tracked>());
  const [uploads, setUploads] = useState<AssetUpload[]>([]);

  const publish = useCallback(() => {
    setUploads(
      [...tracked.current.values()].map(
        ({ id, filename, progress, status, error }) => ({
          id,
          filename,
          progress,
          status,
          ...(error ? { error } : {}),
        }),
      ),
    );
  }, []);

  // Keep each pending insert position pointing at the same place.
  useEffect(() => {
    const onTransaction = ({ transaction }: { transaction: any }) => {
      if (!transaction.docChanged) {
        return;
      }
      for (const upload of tracked.current.values()) {
        upload.pos = transaction.mapping.map(upload.pos);
      }
    };
    editor.on('transaction', onTransaction);
    return () => {
      editor.off('transaction', onTransaction);
    };
  }, [editor]);

  // Cancel uploads that are still running when the editor goes away.
  useEffect(() => {
    const current = tracked.current;
    return () => {
      for (const upload of current.values()) {
        upload.controller.abort();
      }
    };
  }, []);

  const run = useCallback(
    async (upload: Tracked) => {
      try {
        const asset = await pagesApi.uploadAsset(pageId, upload.file, {
          signal: upload.controller.signal,
          onProgress: progress => {
            upload.progress = progress;
            publish();
          },
        });
        const url = await pagesApi.getAssetUrl(asset.id);
        if (upload.controller.signal.aborted) {
          // Cancelled after the backend had stored it: leave it out.
          return;
        }
        tracked.current.delete(upload.id);
        publish();
        if (!editor.isDestroyed) {
          const pos = Math.min(upload.pos, editor.state.doc.content.size);
          editor.chain().insertContentAt(pos, assetContent(asset, url)).run();
        }
      } catch (error) {
        if (upload.controller.signal.aborted) {
          return;
        }
        upload.status = 'failed';
        upload.error = errorMessage(error as Error);
        publish();
      }
    },
    [editor, pagesApi, pageId, publish],
  );

  /** Uploads files, inserting them at `pos`, or at the cursor. */
  const upload = useCallback(
    (files: Iterable<File>, pos?: number) => {
      for (const file of files) {
        const item: Tracked = {
          id: String(nextId++),
          filename: file.name,
          progress: 0,
          status: 'uploading',
          file,
          pos: pos ?? editor.state.selection.from,
          controller: new AbortController(),
        };
        tracked.current.set(item.id, item);
        run(item);
      }
      publish();
    },
    [editor, publish, run],
  );

  const retry = useCallback(
    (id: string) => {
      const item = tracked.current.get(id);
      if (item?.status !== 'failed') {
        return;
      }
      item.status = 'uploading';
      item.progress = 0;
      delete item.error;
      item.controller = new AbortController();
      publish();
      run(item);
    },
    [publish, run],
  );

  /** Cancels an upload, or forgets a failed one. */
  const dismiss = useCallback(
    (id: string) => {
      const item = tracked.current.get(id);
      if (item) {
        item.controller.abort();
        tracked.current.delete(id);
        publish();
      }
    },
    [publish],
  );

  return {
    uploads,
    uploading: uploads.some(u => u.status === 'uploading'),
    upload,
    retry,
    dismiss,
  };
}
