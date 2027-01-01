import {
  MediaAssetChange,
  MediaAssetChangeProblem,
  MediaAssetDetails,
  MediaAssetSharing,
  parseMediaAssetChange,
} from '@beverts312/backstage-plugin-media-common';

/** Who may do what, as it is in a form, before it is checked. */
export interface SharingValues {
  owner: string;
  /** Whether everyone who is signed in can view it. */
  isPublic: boolean;
  readers: string[];
  editors: string[];
  admins: string[];
}

/** What is in the form, before it is checked. */
export interface AssetFormValues extends SharingValues {
  title: string;
  description: string;
  /** With commas between them. */
  tags: string;
  /** Empty for none. */
  system: string;
  /** Entity refs. */
  relatedTo: string[];
}

export function toSharingValues({
  owner,
  access = {},
}: MediaAssetSharing): SharingValues {
  return {
    owner,
    isPublic: !access.readers,
    readers: access.readers ?? [],
    editors: access.editors ?? [],
    admins: access.admins ?? [],
  };
}

export function toValues(
  details: MediaAssetDetails,
  relatedTo: string[],
  sharing: MediaAssetSharing,
): AssetFormValues {
  return {
    title: details.title ?? '',
    description: details.description ?? '',
    tags: details.tags.join(', '),
    system: details.system ?? '',
    relatedTo,
    ...toSharingValues(sharing),
  };
}

/** Not checked yet. */
export function toSharing(values: SharingValues): object {
  const { owner, isPublic } = values;
  const access = {
    ...(!isPublic && { readers: values.readers }),
    ...(values.editors.length && { editors: values.editors }),
    ...(values.admins.length && { admins: values.admins }),
  };
  return { owner, ...(Object.keys(access).length && { access }) };
}

function toChange(values: AssetFormValues, canShare: boolean): object {
  const { title, description, system } = values;
  return {
    details: {
      title,
      description,
      tags: values.tags
        .split(',')
        .map(tag => tag.trim())
        .filter(Boolean),
      ...(system && { system }),
    },
    relatedTo: values.relatedTo,
    ...(canShare && { sharing: toSharing(values) }),
  };
}

/** The first thing that is wrong with each field. */
export function toErrors(
  problems: MediaAssetChangeProblem[],
  /** Undefined if who may do what isn't in the form. */
  sharing?: SharingValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (sharing && !sharing.isPublic && !sharing.readers.length) {
    errors.readers = 'Choose someone, or let everyone view it';
  }
  for (const { path, message } of problems) {
    const field = path
      .replace(/^details\.|^sharing\.(access\.)?/, '')
      .replace(/\..*/, '');
    errors[field] ??= message;
  }
  return errors;
}

/** What is wrong, by field, and the change if nothing is. */
export function check(
  values: AssetFormValues,
  canShare: boolean,
): { errors: Record<string, string>; change?: MediaAssetChange } {
  const result = parseMediaAssetChange(toChange(values, canShare));
  return {
    errors: toErrors(
      result.success ? [] : result.problems,
      canShare ? values : undefined,
    ),
    ...(result.success && { change: result.data }),
  };
}
