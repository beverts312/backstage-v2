# cloud-resources-import-cli

Runs the [cloud resources importer](../cloud-resources-import/README.md) from a
terminal or from CI. It finds the resources in your cloud accounts, and puts
them in a catalog repo as entity YAML, by pull request or in a local checkout.

## Install

Install the CLI and the provider of each vendor you import:

```sh
npm install --save-dev \
  @beverts312/backstage-plugin-cloud-resources-import-cli \
  @beverts312/backstage-plugin-cloud-resources-import-aws \
  @beverts312/backstage-plugin-cloud-resources-import-google \
  @beverts312/backstage-plugin-cloud-resources-import-cloudflare
```

Keep them on the same version, as they are released together. If a provider is
missing, the CLI says which package to install.

## Use

Write a `cloud-import.yaml`. See
[the config](../cloud-resources-import/README.md#config) for every option.

```sh
npx cloud-resources-import plan           # compare with the repo on GitHub
npx cloud-resources-import plan --dir .   # compare with a local checkout
npx cloud-resources-import sync           # open or update the pull request
npx cloud-resources-import sync --write   # change the files in this checkout
```

| Option                | For    | Meaning                                                                 |
| --------------------- | ------ | ----------------------------------------------------------------------- |
| `--config <file>`     | both   | The import config. Default: `cloud-import.yaml`                         |
| `--dir <folder>`      | both   | The root of a local checkout. With `sync`, it needs `--write`           |
| `--allow-mass-delete` | both   | Allow more deletions than `deletion.maxDeletePercent`, for this run     |
| `--json`              | `plan` | Print the plan as JSON. Messages go to stderr                           |
| `--pr`                | `sync` | Open or update the config's pull request on GitHub. This is the default |
| `--write`             | `sync` | Write to a local checkout. Default folder: the current one              |

| Exit code | Meaning                                     |
| --------- | ------------------------------------------- |
| 0         | No changes                                  |
| 2         | There are changes, and `sync` has made them |
| 1         | An error                                    |

- If some accounts or regions can't be scanned, the run goes on and the plan
  lists them. That isn't an error, and nothing of their vendor is deleted.
- If nothing at all is found, that is an error, as it is most likely a problem
  with the credentials.

## Credentials

| For        | From                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------- |
| AWS        | The AWS SDK's default chain, such as `AWS_PROFILE`                                                 |
| Google     | Application Default Credentials                                                                    |
| Cloudflare | `CLOUDFLARE_API_TOKEN`                                                                             |
| GitHub     | `GITHUB_TOKEN`, with `contents: write` and `pull-requests: write`. Not needed for a local checkout |

[Discovery and credentials](../cloud-resources-import/docs/discovery-and-credentials.md)
has the smallest roles that work.

## GitHub Actions

[examples/cloud-import.yml](examples/cloud-import.yml) runs an import every
night, and when you start it by hand. To use it:

1. Copy it to `.github/workflows/` in the entity repo, with `cloud-import.yaml`
   at the root. Its `GITHUB_TOKEN` only works for the repo it runs in, so the
   config's `repo` has to be the same one.
2. Remove the steps, packages and variables of vendors you don't import.
3. Under Settings → Actions → General, turn on "Allow GitHub Actions to create
   and approve pull requests".
4. Set the variables `AWS_IMPORT_ROLE`, `GOOGLE_WORKLOAD_IDENTITY_PROVIDER` and
   `GOOGLE_IMPORT_SERVICE_ACCOUNT`, and the secret `CLOUDFLARE_API_TOKEN`. AWS
   and Google sign in with OIDC, so they need no keys.

GitHub doesn't run other workflows on pull requests opened with that token. If
yours need checks, use the token of a GitHub App instead.
