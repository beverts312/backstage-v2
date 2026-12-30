import { access } from 'fs/promises';
import { tmpdir } from 'os';
import { MountedFolder } from './MountedFolder';

jest.mock('fs/promises', () => ({
  ...jest.requireActual('fs/promises'),
  access: jest.fn(),
}));

it.each([
  ['EROFS', 'InputError', 'Store nas is read-only'],
  ['EACCES', 'InputError', 'Store nas is read-only'],
  ['ENOENT', 'ServiceUnavailableError', 'Store nas is not available'],
])('says that it cannot be written: %s', async (code, name, message) => {
  jest
    .mocked(access)
    .mockRejectedValueOnce(Object.assign(new Error(), { code }));
  await expect(
    new MountedFolder('nas', tmpdir()).checkWritable(),
  ).rejects.toMatchObject({ name, message: expect.stringContaining(message) });
});
