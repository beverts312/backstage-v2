import {
  MediaAssetChange,
  MediaAssetChangeProblem,
  MediaAssetDetails,
  MediaAssetSharing,
  MediaAssetSpec,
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
  /** As coordinates, and empty for none. Without it, the form has no field for it. */
  location?: string;
}

type Coordinates = NonNullable<MediaAssetSpec['location']>;

const NUMBER = String.raw`([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)`;
const COORDINATES = new RegExp(`^${NUMBER}(?:\\s*,\\s*|\\s+)${NUMBER}$`, 'i');
const LOCATION_ERROR =
  'Must be a latitude from -90 to 90 and a longitude from -180 to 180, such as 39.7392, -104.9903';

/** Such as `39.7392, -104.9903`, which is also how Google Maps copies them. */
export const toCoordinatesText = ({ latitude, longitude }: Coordinates) =>
  `${latitude}, ${longitude}`;

/** Undefined if the text isn't two numbers. */
function parseCoordinates(text: string): Coordinates | undefined {
  const [, latitude, longitude] = COORDINATES.exec(text.trim()) ?? [];
  return latitude && longitude
    ? { latitude: Number(latitude), longitude: Number(longitude) }
    : undefined;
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
  location?: string,
): AssetFormValues {
  return {
    title: details.title ?? '',
    description: details.description ?? '',
    tags: details.tags.join(', '),
    system: details.system ?? '',
    relatedTo,
    location,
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
  const { title, description, system, location } = values;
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
    ...(location !== undefined && {
      // What can't be read is no location, which the check refuses.
      location: location.trim() ? parseCoordinates(location) ?? {} : null,
    }),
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
    errors[field] ??= field === 'location' ? LOCATION_ERROR : message;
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
