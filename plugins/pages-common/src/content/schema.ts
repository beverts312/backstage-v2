import { z } from 'zod';
import { MAX_CONTENT_DEPTH, MAX_CONTENT_NODES } from '../constants';
import { isSafeImageSrc, isSafeLinkHref } from './urls';

/**
 * A mark (inline formatting) on a text node in page content.
 *
 * @public
 */
export type PageContentMark = {
  type: string;
  attrs?: Record<string, unknown>;
};

/**
 * A node in a page's content document, in Tiptap/ProseMirror JSON form.
 *
 * @public
 */
export type PageContentNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PageContentNode[];
  marks?: PageContentMark[];
  text?: string;
};

/**
 * A page's content document: the root node of a Tiptap/ProseMirror JSON tree.
 *
 * @public
 */
export type PageContent = {
  type: 'doc';
  content?: PageContentNode[];
};

const optionalNullable = <T extends z.ZodType>(schema: T) =>
  schema.nullable().optional();

const textAlign = optionalNullable(
  z.enum(['left', 'center', 'right', 'justify']),
);

const markSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('bold') }),
  z.strictObject({ type: z.literal('italic') }),
  z.strictObject({ type: z.literal('strike') }),
  z.strictObject({ type: z.literal('underline') }),
  z.strictObject({ type: z.literal('code') }),
  z.strictObject({
    type: z.literal('link'),
    attrs: z.strictObject({
      href: z
        .string()
        .max(2048)
        .refine(isSafeLinkHref, { message: 'Unsafe or invalid link URL' }),
      target: optionalNullable(z.literal('_blank')),
      rel: optionalNullable(z.string().max(100)),
      class: optionalNullable(z.null()),
    }),
  }),
]);

const nodeSchema: z.ZodType<PageContentNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('text'),
      text: z.string().min(1),
      marks: z.array(markSchema).max(10).optional(),
    }),
    container('paragraph', z.strictObject({ textAlign })),
    container(
      'heading',
      z.strictObject({ level: z.number().int().min(1).max(6), textAlign }),
    ),
    container('bulletList'),
    container(
      'orderedList',
      z.strictObject({
        start: optionalNullable(z.number().int().min(0)),
        type: optionalNullable(z.enum(['1', 'a', 'A', 'i', 'I'])),
      }),
    ),
    container('listItem'),
    container('blockquote'),
    container(
      'codeBlock',
      z.strictObject({
        language: optionalNullable(z.string().regex(/^[a-zA-Z0-9+#-]{1,32}$/)),
      }),
    ),
    leaf('horizontalRule'),
    leaf('hardBreak'),
    container('table'),
    container('tableRow'),
    container('tableHeader', tableCellAttrs()),
    container('tableCell', tableCellAttrs()),
    container('taskList'),
    container('taskItem', z.strictObject({ checked: z.boolean().optional() })),
    z.strictObject({
      type: z.literal('image'),
      attrs: imageAttrs(),
    }),
  ]),
);

function container<T extends string>(
  type: T,
  attrs: z.ZodType<Record<string, unknown>> = z.strictObject({}),
) {
  return z.strictObject({
    type: z.literal(type),
    attrs: attrs.optional(),
    content: z.array(nodeSchema).optional(),
  });
}

function leaf<T extends string>(type: T) {
  return z.strictObject({
    type: z.literal(type),
    attrs: z.strictObject({}).optional(),
  });
}

function tableCellAttrs() {
  return z.strictObject({
    colspan: optionalNullable(z.number().int().min(1).max(100)),
    rowspan: optionalNullable(z.number().int().min(1).max(100)),
    colwidth: optionalNullable(
      z.array(z.number().int().min(0).max(10_000)).max(100),
    ),
  });
}

function imageAttrs() {
  const dimension = optionalNullable(
    z.union([
      z.number().positive().max(10_000),
      z.string().regex(/^\d{1,5}(px|%)?$/),
    ]),
  );
  return z
    .strictObject({
      src: optionalNullable(z.string().max(2048)),
      assetId: optionalNullable(z.uuid()),
      alt: optionalNullable(z.string().max(1000)),
      title: optionalNullable(z.string().max(1000)),
      width: dimension,
      height: dimension,
    })
    .superRefine((attrs, ctx) => {
      if (attrs.assetId) {
        return;
      }
      if (!attrs.src || !isSafeImageSrc(attrs.src)) {
        ctx.addIssue({
          code: 'custom',
          path: ['src'],
          message: 'Image must have an assetId or an http(s) src',
        });
      }
    });
}

const docSchema = z.strictObject({
  type: z.literal('doc'),
  content: z.array(nodeSchema).optional(),
});

/**
 * Checks the shape of the tree before the full schema runs, so that very deep
 * or very large inputs are rejected without deep recursion.
 */
function checkTreeBounds(value: unknown, ctx: z.RefinementCtx) {
  const stack: Array<{ node: unknown; depth: number }> = [
    { node: value, depth: 1 },
  ];
  let count = 0;
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    count += 1;
    if (count > MAX_CONTENT_NODES) {
      ctx.addIssue({
        code: 'custom',
        message: `Content must not have more than ${MAX_CONTENT_NODES} nodes`,
      });
      return;
    }
    if (depth > MAX_CONTENT_DEPTH) {
      ctx.addIssue({
        code: 'custom',
        message: `Content must not be nested more than ${MAX_CONTENT_DEPTH} levels deep`,
      });
      return;
    }
    const children =
      node && typeof node === 'object'
        ? (node as { content?: unknown }).content
        : undefined;
    if (Array.isArray(children)) {
      for (const child of children) {
        stack.push({ node: child, depth: depth + 1 });
      }
    }
  }
}

/**
 * Validates a page content document against the allowlist of node types,
 * mark types and attributes, and rejects unsafe URLs.
 *
 * @remarks
 *
 * This schema is about safety, not editor structure: it does not check which
 * nodes may contain which (the editor's own schema does that).
 *
 * @public
 */
export const pageContentSchema: z.ZodType<PageContent> = z
  .unknown()
  .superRefine(checkTreeBounds)
  .pipe(docSchema);
