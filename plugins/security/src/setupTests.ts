import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// The first test of a file loads the whole catalog page, which can take more
// than the default of a second when many tests run at once.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);
