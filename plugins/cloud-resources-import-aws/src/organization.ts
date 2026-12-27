import {
  Account,
  DescribeOrganizationCommand,
  OrganizationalUnit,
  OrganizationsClient,
  paginateListAccountsForParent,
  paginateListOrganizationalUnitsForParent,
  paginateListRoots,
} from '@aws-sdk/client-organizations';
import { ClientConfig } from './session';
import { Found, all, ref } from './util';

/** The organization, its units and its accounts, all as `account`. */
export interface Organization {
  resources: Found[];
  /** The accounts that aren't suspended or closing. */
  accounts: { id: string; name: string }[];
}

const isActive = (account: Account) =>
  (account.State ?? account.Status) === 'ACTIVE';

/** Walks the organization. Undefined when the account isn't in one. */
export async function readOrganization(
  config: ClientConfig,
): Promise<Organization | undefined> {
  const client = new OrganizationsClient(config);
  let orgId: string;
  try {
    const { Organization: org } = await client.send(
      new DescribeOrganizationCommand({}),
    );
    orgId = org!.Id!;
  } catch (e) {
    if ((e as Error).name === 'AWSOrganizationsNotInUseException') {
      return undefined;
    }
    throw e;
  }

  const result: Organization = {
    // An organization has no name of its own.
    resources: [
      {
        type: 'account',
        externalId: orgId,
        name: 'organization',
        spec: { accountId: orgId },
      },
    ],
    accounts: [],
  };

  const walk = async (ParentId: string, parent: string): Promise<void> => {
    const accounts = await all(
      paginateListAccountsForParent({ client }, { ParentId }),
      page => page.Accounts,
    );
    for (const account of accounts.filter(isActive)) {
      const id = account.Id!;
      const name = account.Name ?? id;
      result.accounts.push({ id, name });
      result.resources.push({
        type: 'account',
        externalId: id,
        name,
        spec: { accountId: id },
        references: { parent: ref(parent)! },
      });
    }
    const units: OrganizationalUnit[] = await all(
      paginateListOrganizationalUnitsForParent({ client }, { ParentId }),
      page => page.OrganizationalUnits,
    );
    for (const unit of units) {
      result.resources.push({
        type: 'account',
        externalId: unit.Id!,
        name: unit.Name ?? unit.Id!,
        spec: { accountId: unit.Id! },
        references: { parent: ref(parent)! },
      });
      await walk(unit.Id!, unit.Id!);
    }
  };
  // The root stands for the organization, so it isn't a resource itself.
  for (const root of await all(
    paginateListRoots({ client }, {}),
    page => page.Roots,
  )) {
    await walk(root.Id!, orgId);
  }
  return result;
}
