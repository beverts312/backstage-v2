import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  PersonInput,
  DefaultApiClient,
  Relationship,
} from '@beverts312/backstage-plugin-contacts-common';
import { PeopleApi } from './PeopleApi';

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
 * The default {@link PeopleApi}, using the client generated from the people
 * backend's OpenAPI spec.
 *
 * @public
 */
export class PeopleClient implements PeopleApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getPerson(name: string) {
    return bodyOf(await this.client.getPerson({ path: { name } }));
  }

  async createPerson(name: string, fields: PersonInput) {
    return bodyOf(await this.client.createPerson({ body: { name, fields } }));
  }

  async updatePerson(name: string, version: string, fields: PersonInput) {
    return bodyOf(
      await this.client.updatePerson({
        path: { name },
        body: { version, fields },
      }),
    );
  }

  async deletePerson(name: string, version: string) {
    return bodyOf(
      await this.client.deletePerson({ path: { name }, query: { version } }),
    );
  }

  async mergePeople(
    name: string,
    version: string,
    other: { name: string; version: string },
    fields: PersonInput,
  ) {
    return bodyOf(
      await this.client.mergePeople({
        path: { name },
        body: {
          version,
          other: other.name,
          otherVersion: other.version,
          fields,
        },
      }),
    );
  }

  async addRelationships(
    names: string[],
    {
      type,
      target,
      service,
    }: Pick<Relationship, 'type' | 'target' | 'service'>,
  ) {
    if (type === 'other') {
      throw new Error('Relationships of the type other need a label each');
    }
    return bodyOf(
      await this.client.addRelationships({
        body: { people: names, type, target, service },
      }),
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
