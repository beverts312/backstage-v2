import {
  CommonValidatorFunctions,
  DEFAULT_NAMESPACE,
} from '@backstage/catalog-model';
import { z } from 'zod';
import { MediaImportJobRequest } from './import';
import { createMediaAssetSchema } from './schemas';
import { MediaAccess, MediaAssetSpec } from './types';

/** What editors of an asset can change. @public */
export interface MediaAssetDetails {
  title?: string;
  description?: string;
  tags: string[];
  /** Entity ref, as `kind:namespace/name`. */
  system?: string;
}

/** What only its admins can change: who may do what with it. @public */
export interface MediaAssetSharing {
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  access?: MediaAccess;
}

/** A change to an asset. What is left out stays as it is. @public */
export interface MediaAssetChange {
  details?: MediaAssetDetails;
  /** Editors can change it. All that it is related to, as `kind:namespace/name`. */
  relatedTo?: string[];
  /** Editors can change it. `null` takes out what was set by hand. */
  location?: MediaAssetSpec['location'] | null;
  sharing?: MediaAssetSharing;
}

/** What a new asset gets when a file is imported. @public */
export interface MediaImportFields extends Omit<MediaAssetChange, 'location'> {
  /** A date, or a date and time with an offset. */
  capturedAt?: string;
}

/** An asset as its YAML has it, to change, and what the user may do. @public */
export type MediaAssetEditInfo =
  | {
      isEditable: true;
      /** Changes with what is here, and not with the files. */
      version: string;
      details: MediaAssetDetails;
      /** Entity refs, as `kind:namespace/name`. */
      relatedTo: string[];
      /** Only if it was set by hand, and not the one from the file. */
      location?: MediaAssetSpec['location'];
      sharing: MediaAssetSharing;
      /** Whether they may also change `sharing`. */
      canShare: boolean;
      /** Where it is written, for people. */
      source: string;
      /** The file on GitHub, if it is there. */
      url?: string;
    }
  | {
      /** Backstage can't write to where the YAML is. */
      isEditable: false;
      source: string;
      url?: string;
      /** What has to be put right there first. */
      problem?: string;
    };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform(value => value || undefined)
    .optional();

const createChangeSchema = (namespace: string) => {
  const { owner, system, relatedTo, location, access } =
    createMediaAssetSchema(namespace).shape;
  return z.strictObject({
    details: z
      .strictObject({
        title: optionalText(500),
        description: optionalText(20_000),
        tags: z
          .array(
            z
              .string()
              .trim()
              .refine(
                CommonValidatorFunctions.isValidTag,
                'Must have only a-z, 0-9, +, # and :, with single dashes between them, and at most 63 characters',
              ),
          )
          .transform(tags => [...new Set(tags)]),
        system,
      })
      .optional(),
    relatedTo,
    location: location.unwrap().nullable().optional(),
    sharing: z.strictObject({ owner, access }).optional(),
  });
};

/** One thing that is wrong, with the path of its field. @public */
export interface MediaAssetChangeProblem {
  path: string;
  message: string;
}

function toResult<T>(
  result: z.ZodSafeParseResult<T>,
):
  | { success: true; data: T }
  | { success: false; problems: MediaAssetChangeProblem[] } {
  return result.success
    ? { success: true, data: result.data }
    : {
        success: false,
        problems: result.error.issues.map(({ path, message }) => ({
          path: path.join('.'),
          message,
        })),
      };
}

/**
 * Validates a change. Entity refs become `kind:namespace/name` in lower case.
 *
 * @param namespace - The asset's own, for refs that have none.
 * @public
 */
export function parseMediaAssetChange(
  input: unknown,
  namespace: string = DEFAULT_NAMESPACE,
):
  | { success: true; data: MediaAssetChange }
  | { success: false; problems: MediaAssetChangeProblem[] } {
  return toResult(createChangeSchema(namespace).safeParse(input));
}

/**
 * Validates what a new asset gets when a file is imported, as {@link parseMediaAssetChange}
 * does for a change.
 *
 * @public
 */
export function parseMediaImportFields(
  input: unknown,
):
  | { success: true; data: MediaImportFields }
  | { success: false; problems: MediaAssetChangeProblem[] } {
  const { capturedAt } = createMediaAssetSchema(DEFAULT_NAMESPACE).shape;
  return toResult(
    createChangeSchema(DEFAULT_NAMESPACE)
      .omit({ location: true })
      .extend({ capturedAt })
      .safeParse(input),
  );
}

/** The most files that one import can have. */
const MAX_FILES = 5000;

/**
 * Validates an import of many files, as {@link parseMediaImportFields} does for one.
 *
 * @public
 */
export function parseMediaImportJob(
  input: unknown,
):
  | { success: true; data: MediaImportJobRequest }
  | { success: false; problems: MediaAssetChangeProblem[] } {
  const { capturedAt } = createMediaAssetSchema(DEFAULT_NAMESPACE).shape;
  const { details, relatedTo, sharing } =
    createChangeSchema(DEFAULT_NAMESPACE).shape;
  return toResult(
    z
      .strictObject({
        bucket: z.string(),
        files: z
          .array(
            z.strictObject({
              path: z.string(),
              title: optionalText(500),
              capturedAt,
              relatedTo,
            }),
          )
          .min(1, 'Must have at least one file')
          .max(MAX_FILES, `Must have at most ${MAX_FILES} files`),
        details: details.unwrap().omit({ title: true }),
        relatedTo,
        sharing: sharing.unwrap(),
        workflows: z.array(z.string()).optional(),
      })
      .safeParse(input),
  );
}

/** A collection to create. @public */
export interface MediaCollectionRequest {
  title: string;
  description?: string;
  sharing: MediaAssetSharing;
}

/** A new collection. @public */
export interface MediaCollectionResult {
  /** As `kind:namespace/name`. */
  entityRef: string;
  /** Where its YAML is, for people. */
  source: string;
}

/**
 * Validates a collection to create, as {@link parseMediaImportFields} does for an asset.
 *
 * @public
 */
export function parseMediaCollectionRequest(
  input: unknown,
):
  | { success: true; data: MediaCollectionRequest }
  | { success: false; problems: MediaAssetChangeProblem[] } {
  return toResult(
    z
      .strictObject({
        title: z
          .string({ error: 'Must have a title' })
          .trim()
          .min(1, 'Must have a title')
          .max(500, 'Must be at most 500 characters'),
        description: optionalText(20_000),
        sharing: createChangeSchema(DEFAULT_NAMESPACE).shape.sharing.unwrap(),
      })
      .safeParse(input),
  );
}

/**
 * Who can manage an asset or collection: its owner, and `access.admins`. Members of `media.admins` in
 * the app config can too.
 *
 * @public
 */
export function getMediaAssetAdmins(sharing: MediaAssetSharing): string[] {
  return [...new Set([sharing.owner, ...(sharing.access?.admins ?? [])])];
}
