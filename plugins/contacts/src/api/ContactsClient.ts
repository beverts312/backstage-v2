import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  ContactInput,
  DefaultApiClient,
} from '@beverts312/backstage-plugin-contacts-common';
import { ContactsApi } from './ContactsApi';

/** What a response has, or its error. */
async function bodyOf<T>(response: {
  ok: boolean;
  json: () => Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link ContactsApi}, using the client generated from the contacts
 * backend's OpenAPI spec.
 *
 * @public
 */
export class ContactsClient implements ContactsApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getContact(name: string) {
    return bodyOf(await this.client.getContact({ path: { name } }));
  }

  async createContact(name: string, fields: ContactInput) {
    return bodyOf(await this.client.createContact({ body: { name, fields } }));
  }

  async updateContact(name: string, version: string, fields: ContactInput) {
    return bodyOf(
      await this.client.updateContact({
        path: { name },
        body: { version, fields },
      }),
    );
  }

  async deleteContact(name: string, version: string) {
    return bodyOf(
      await this.client.deleteContact({ path: { name }, query: { version } }),
    );
  }

  async getProfileSearchStatus() {
    return bodyOf(await this.client.getProfileSearchStatus({}));
  }

  async startProfileSearch(name: string, usernames: string[]) {
    return bodyOf(
      await this.client.startProfileSearch({
        path: { name },
        body: { usernames },
      }),
    );
  }

  async getLatestProfileSearch(name: string) {
    const { search } = await bodyOf(
      await this.client.getLatestProfileSearch({ path: { name } }),
    );
    return search;
  }

  async getProfileSearch(name: string, id: string) {
    return bodyOf(await this.client.getProfileSearch({ path: { name, id } }));
  }

  async cancelProfileSearch(name: string, id: string) {
    const response = await this.client.cancelProfileSearch({
      path: { name, id },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as unknown as Response);
    }
  }

  async addFoundProfiles(name: string, id: string, urls: string[]) {
    return bodyOf(
      await this.client.addFoundProfiles({
        path: { name, id },
        body: { urls },
      }),
    );
  }
}
