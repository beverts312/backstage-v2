import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// Views wait for the page, the permission policy, the catalog and Tiptap in
// turn, which can take longer than the default second when tests run in
// parallel with the rest of the repo.
configure({ asyncUtilTimeout: 5000 });
// A test may wait for several of those, so give it more than one wait's time.
jest.setTimeout(15000);
