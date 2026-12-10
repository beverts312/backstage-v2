import { render } from '@testing-library/react';
import { VendorIcon } from './VendorIcon';

describe('VendorIcon', () => {
  it.each(['aws', 'google', 'azure', 'cloudflare', 'github', 'cloud'])(
    'renders an icon for %s',
    icon => {
      const { container } = render(<VendorIcon icon={icon} />);
      expect(container.querySelector('svg')).toBeInTheDocument();
    },
  );

  it('falls back to a generic icon for unknown vendors', () => {
    const { container } = render(<VendorIcon icon="hetzner" size={24} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '24');
  });
});
