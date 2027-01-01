import {
  DEFAULT_NAMESPACE,
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { z } from 'zod';
import {
  MEDIA_ASSET_TYPES,
  MEDIA_FILE_ROLES,
  MEDIA_HDR_FORMATS,
  MEDIA_ORIENTATIONS,
} from './constants';

const text = z.string().trim().min(1);
const pixels = z.number().int().positive();

/** In degrees. */
const coordinatesSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const refSchema = (options: {
  defaultKind?: string;
  defaultNamespace: string;
  kinds?: string[];
}) =>
  z.string().transform((value, ctx) => {
    const { kinds, ...defaults } = options;
    try {
      const ref = parseEntityRef(value, defaults);
      // Parsing takes `user:a/b/c`, which no entity can have.
      if (
        !KubernetesValidatorFunctions.isValidObjectName(ref.name) ||
        !KubernetesValidatorFunctions.isValidNamespace(
          ref.namespace.toLowerCase(),
        )
      ) {
        throw new TypeError(`${value} has an invalid name or namespace`);
      }
      if (!kinds || kinds.includes(ref.kind.toLowerCase())) {
        return stringifyEntityRef(ref);
      }
      ctx.addIssue({
        code: 'custom',
        message: `Must be a ${kinds.join(' or ')}: ${value}`,
      });
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: `Invalid entity reference: ${(error as Error).message}`,
      });
    }
    return z.NEVER;
  });

const storeNameSchema = z
  .string()
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    'Must be the name of a store, with only a-z, 0-9 and -, or the entity ref of a bucket, such as resource:default/raw-footage',
  );
const bucketRefSchema = refSchema({
  defaultNamespace: DEFAULT_NAMESPACE,
  kinds: ['resource'],
});
// A name can't have a colon, so there is no doubt which one it is.
const storeSchema = z.string().transform((value, ctx) => {
  const result = (
    value.includes(':') ? bucketRefSchema : storeNameSchema
  ).safeParse(value);
  if (result.success) {
    return result.data;
  }
  for (const { message } of result.error.issues) {
    ctx.addIssue({ code: 'custom', message });
  }
  return z.NEVER;
});

// The same rules as for keys in s3-node and gcs-node.
const pathSchema = z
  .string()
  .refine(
    path => path.split('/').every(part => !['', '.', '..'].includes(part)),
    "Must be a path in the store, with no empty, '.' or '..' part",
  )
  .refine(
    // eslint-disable-next-line no-control-regex
    path => !/[\u0000-\u001f\u007f\\]/.test(path),
    'Must not have a control character or backslash',
  );

const mimeTypeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/,
    'Must be a MIME type without parameters, such as video/mp4',
  );

const dateSchema = z
  .string()
  .refine(
    value =>
      z.iso.date().safeParse(value).success ||
      z.iso.datetime({ offset: true }).safeParse(value).success,
    "Must be a date such as '2026-07-04', or a date and time with an offset such as '2026-07-04T06:12:00Z'",
  );

const fileSchema = z
  .strictObject({
    role: z.enum(MEDIA_FILE_ROLES),
    label: text.optional(),
    store: storeSchema,
    path: pathSchema,
    mimeType: mimeTypeSchema,
    size: z.number().int().nonnegative().optional(),
    width: pixels.optional(),
    height: pixels.optional(),
    codec: text.optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/, 'Must be 64 digits of 0-9 and a-f')
      .optional(),
  })
  .superRefine(({ role, label, mimeType }, ctx) => {
    if (role === 'other' && label === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['label'],
        message: 'Required for a file with the role other',
      });
    }
    if (role === 'thumbnail' && !mimeType.startsWith('image/')) {
      ctx.addIssue({
        code: 'custom',
        path: ['mimeType'],
        message: 'Must be an image for a thumbnail',
      });
    }
  });

/** An object that has at least one of its fields. All of them have to be optional. */
const someOf = <T extends z.ZodRawShape>(shape: T) =>
  z
    .strictObject(shape)
    .refine(
      value => Object.values(value).some(field => field !== undefined),
      'Must not be empty. Leave it out if it is not needed',
    );

const positive = z.number().positive();
const count = z.number().int().positive();

const metadataSchema = someOf({
  camera: text.optional(),
  lens: text.optional(),
  frameRate: z.number().positive().optional(),
  bitrate: z.number().int().positive().optional(),
  audioCodec: text.optional(),
  audioChannels: z.number().int().positive().optional(),
  sampleRate: z.number().int().positive().optional(),
  orientation: z.enum(MEDIA_ORIENTATIONS).optional(),
  resolution: text.optional(),
  location: coordinatesSchema
    .extend({ altitude: z.number().optional() })
    .optional(),
  timecode: text.optional(),
  exposure: someOf({
    shutterSpeed: positive.optional(),
    aperture: positive.optional(),
    iso: positive.optional(),
    focalLength: positive.optional(),
    focalLength35mm: positive.optional(),
    flash: z.boolean().optional(),
  }).optional(),
  color: someOf({
    profile: text.optional(),
    pixelFormat: text.optional(),
    bitDepth: count.optional(),
    space: text.optional(),
    hdr: z.enum(MEDIA_HDR_FORMATS).optional(),
  }).optional(),
  tags: someOf({
    title: text.optional(),
    artist: text.optional(),
    album: text.optional(),
    track: count.optional(),
    genre: text.optional(),
    year: count.optional(),
  }).optional(),
  credits: someOf({
    creator: text.optional(),
    copyright: text.optional(),
    description: text.optional(),
    keywords: z.array(text).min(1).optional(),
    software: text.optional(),
  }).optional(),
});

/** Who an asset or collection belongs to, and who may do what with it. */
function createSharingShape(namespace: string) {
  // No default kind: `jane` could be a user or a group, and a wrong guess
  // would silently shut someone out.
  const accessListSchema = z
    .array(
      refSchema({ defaultNamespace: namespace, kinds: ['user', 'group'] }),
      { error: 'Must be a list of users and groups' },
    )
    .min(1, 'Must not be empty. Leave it out if it is not needed');

  return {
    owner: refSchema({ defaultKind: 'group', defaultNamespace: namespace }),
    access: z
      .strictObject({
        readers: accessListSchema.optional(),
        editors: accessListSchema.optional(),
        admins: accessListSchema.optional(),
      })
      .refine(
        access => Object.values(access).some(Boolean),
        'Must have readers, editors or admins. Leave it out if it is not needed',
      )
      .optional(),
  };
}

/**
 * The schema of a `MediaCollection`'s spec. It is strict, as for assets.
 *
 * @param namespace - The entity's own, for refs that don't have one.
 */
export const createMediaCollectionSchema = (namespace: string) =>
  z.strictObject(createSharingShape(namespace));

/**
 * The schema of a `MediaAsset`'s spec. It is strict, so a misspelled field is
 * an error rather than ignored. That matters most for `access`.
 *
 * @param namespace - The entity's own, for refs that don't have one.
 */
export function createMediaAssetSchema(namespace: string) {
  const { owner, access } = createSharingShape(namespace);
  return z.strictObject({
    type: z.enum(MEDIA_ASSET_TYPES),
    owner,
    system: refSchema({
      defaultKind: 'system',
      defaultNamespace: namespace,
      kinds: ['system'],
    }).optional(),
    // No default kind, as it can be anything.
    relatedTo: z
      .array(refSchema({ defaultNamespace: namespace }), {
        error: 'Must be a list of entities',
      })
      .optional(),
    capturedAt: dateSchema.optional(),
    // Not in `metadata`, as the workflow that writes that replaces all of it.
    location: coordinatesSchema.optional(),
    duration: z.number().positive().optional(),
    files: z
      .array(fileSchema)
      .min(1, 'Must have at least one file')
      .superRefine((files, ctx) => {
        const ids = files.map(({ store, path }) => `${store}:${path}`);
        ids.forEach((id, i) => {
          if (ids.indexOf(id) !== i) {
            ctx.addIssue({
              code: 'custom',
              path: [i, 'path'],
              message: `Duplicate: ${files[i].path}`,
            });
          }
        });
      }),
    metadata: metadataSchema.optional(),
    access,
  });
}
