# smart-home-backend-module-govee

Connects the lights of your Govee account to the [smart home plugin](../smart-home-backend/README.md),
to see and control them on its page, entity pages and floor plans, from templates and by AI agents.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-govee @beverts312/backstage-plugin-catalog-backend-module-govee
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-govee'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-govee'),
);
```

Then [connect your account](../govee-node/README.md#connecting-an-account). Without one, both modules do
nothing. Who may control the lights is up to the
[permissions](../smart-home-backend/README.md#permissions) for lights, as for those of other vendors.

## If something is wrong

| You see                       | Because                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| "Govee is not available"      | Govee can't be reached or refuses the key. The backend log says which                                         |
| "Govee had too many requests" | It takes no more for a while. The message says how long                                                       |
| a light is not there          | Govee's cloud can't control it, or it is a group. The backend log names lights it left out                    |
| an old state                  | A change made elsewhere can take a minute or more to show, as Govee doesn't tell about changes in its own app |

An open page asks the backend often, but [Govee only now and then](../govee-node/README.md#request-limits):
all pages share what is known.
