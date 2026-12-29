import { access } from 'fs/promises';
import { tmpdir } from 'os';
import { FileMediaStore } from './FileMediaStore';

jest.mock('fs/promises', () => ({
  ...jest.requireActual('fs/promises'),
  access: jest.fn(),
}));

it.each([
  ['EROFS', 'InputError', 'Media store nas is read-only'],
  ['EACCES', 'InputError', 'Media store nas is read-only'],
  ['ENOENT', 'ServiceUnavailableError', 'Media store nas is not available'],
])('says that it cannot be written: %s', async (code, name, message) => {
  jest
    .mocked(access)
    .mockRejectedValueOnce(Object.assign(new Error(), { code }));
  await expect(
    new FileMediaStore('nas', tmpdir()).checkWritable(),
  ).rejects.toMatchObject({ name, message: expect.stringContaining(message) });
});
