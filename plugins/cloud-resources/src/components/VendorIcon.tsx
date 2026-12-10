import {
  RiAmazonLine,
  RiCloudLine,
  RiCloudyLine,
  RiGithubLine,
  RiGoogleLine,
  RiMicrosoftLine,
  RemixiconComponentType,
} from '@remixicon/react';

const ICONS: Record<string, RemixiconComponentType> = {
  aws: RiAmazonLine,
  google: RiGoogleLine,
  azure: RiMicrosoftLine,
  cloudflare: RiCloudyLine,
  github: RiGithubLine,
};

/**
 * The icon for a vendor's `icon` id, with a generic cloud for unknown ones.
 *
 * @public
 */
export function VendorIcon(props: { icon: string; size?: number }) {
  const Icon = ICONS[props.icon] ?? RiCloudLine;
  return <Icon size={props.size ?? 18} />;
}
