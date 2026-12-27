import logo from './logo.png';

// Decorative: the link around the logo carries the accessible name
export const LogoIcon = () => (
  <img src={logo} alt="" width={28} height={28} style={{ flex: 'none' }} />
);
