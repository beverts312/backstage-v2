import {
  MediaAssetChange,
  MediaAssetDetails,
  MediaAssetSharing,
  parseMediaAssetChange,
} from '@beverts312/backstage-plugin-media-common';

/** What is in the form, before it is checked. */
export interface AssetFormValues {
  title: string;
  description: string;
  /** With commas between them. */
  tags: string;
  /** Empty for none. */
  system: string;
  /** Entity refs. */
  relatedTo: string[];
  owner: string;
  /** Whether everyone who is signed in can view it. */
  isPublic: boolean;
  readers: string[];
  editors: string[];
  admins: string[];
}

export function toValues(
  details: MediaAssetDetails,
  relatedTo: string[],
  { owner, access = {} }: MediaAssetSharing,
): AssetFormValues {
  return {
    title: details.title ?? '',
    description: details.description ?? '',
    tags: details.tags.join(', '),
    system: details.system ?? '',
    relatedTo,
    owner,
    isPublic: !access.readers,
    readers: access.readers ?? [],
    editors: access.editors ?? [],
    admins: access.admins ?? [],
  };
}

function toChange(values: AssetFormValues, canShare: boolean): object {
  const { title, description, system, owner, isPublic } = values;
  const access = {
    ...(!isPublic && { readers: values.readers }),
    ...(values.editors.length && { editors: values.editors }),
    ...(values.admins.length && { admins: values.admins }),
  };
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
    ...(canShare && {
      sharing: { owner, ...(Object.keys(access).length && { access }) },
    }),
  };
}

/** What is wrong, by field, and the change if nothing is. */
export function check(
  values: AssetFormValues,
  canShare: boolean,
): { errors: Record<string, string>; change?: MediaAssetChange } {
  const errors: Record<string, string> = {};
  if (canShare && !values.isPublic && !values.readers.length) {
    errors.readers = 'Choose someone, or let everyone view it';
  }
  const result = parseMediaAssetChange(toChange(values, canShare));
  if (!result.success) {
    for (const { path, message } of result.problems) {
      const field = path
        .replace(/^details\.|^sharing\.(access\.)?/, '')
        .replace(/\..*/, '');
      errors[field] ??= message;
    }
  }
  return {
    errors,
    ...(result.success && { change: result.data }),
  };
}
