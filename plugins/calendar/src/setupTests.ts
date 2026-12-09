import '@testing-library/jest-dom';
import { Settings } from 'luxon';

// Dates on screen follow the viewer's zone; tests view from Denver.
Settings.defaultZone = 'America/Denver';
Settings.defaultLocale = 'en-US';
