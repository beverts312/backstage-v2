/*
 * Copyright 2020 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { test, expect } from '@playwright/test';

// Completing the Google OAuth flow needs real credentials, so this only
// checks that the Google sign-in page renders.
test('App should render the Google sign-in page', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByText('Sign in using Google')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
});

// Static files in public/, as pages of the app are behind sign-in
for (const { path, heading } of [
  { path: '/privacy', heading: 'Privacy Policy' },
  { path: '/terms', heading: 'Terms of Service' },
]) {
  test(`${path} should open from the sign-in page`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: heading }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: heading }),
    ).toBeVisible();
    await expect(page.getByText('Sign in using Google')).toBeHidden();
  });

  test(`${path} should be readable without signing in`, async ({ page }) => {
    await page.goto(path);

    await expect(
      page.getByRole('heading', { level: 1, name: heading }),
    ).toBeVisible();
  });
}
