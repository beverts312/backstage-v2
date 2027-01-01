# Runs without credentials: terraform test

mock_provider "google" {
  mock_data "google_service_accounts" {
    defaults = { accounts = [] }
  }
}

variables {
  catalog_path           = "tests/fixtures/catalog"
  account                = "google-identities"
  resource_accounts      = ["google-shop"]
  workload_identity_pool = "projects/123456789012/locations/global/workloadIdentityPools/github"
}

run "manages_nothing_by_default" {
  command = plan

  assert {
    condition     = length(module.google_service_account) == 0 && length(google_service_account_iam_member.identity) == 0
    error_message = "No identity should be managed until identity_files is set."
  }
}

run "resolves_references" {
  command = plan

  variables {
    identity_files = ["google/identities/identity/orders-api.yaml", "google/*/identity/*.yaml"]
  }

  assert {
    condition     = sort(keys(module.google_service_account)) == tolist(["default/orders-api", "default/shop-deployer"])
    error_message = "Each entity should be managed once, without the one to delete."
  }

  assert {
    condition = (
      local.resources[local.refs["default/orders-api"]["shop-api-key"]] == { type = "secret", project = "example-shop", name = "API_KEY" } &&
      local.resources[local.refs["default/orders-api"]["resource:default/shop-assets"]] == { type = "bucket", project = "example-shop", name = "example-shop-assets" }
    )
    error_message = "Short and full references should give the resource and its project."
  }

  assert {
    condition = (
      keys(google_service_account_iam_member.identity) == ["default/orders-api trusts default/shop-deployer"] &&
      alltrue([for grant in google_service_account_iam_member.identity :
        grant.service_account_id == "projects/example-identities/serviceAccounts/orders-api@example-identities.iam.gserviceaccount.com" &&
        grant.role == "roles/iam.serviceAccountTokenCreator" &&
        grant.member == "serviceAccount:shop-deployer@example-identities.iam.gserviceaccount.com"
      ])
    )
    error_message = "The deployer should be able to act as the API."
  }
}

run "accepts_accounts_that_have_an_entity" {
  command = plan

  variables {
    identity_files = ["google/*/identity/*.yaml"]
  }

  # old-worker still exists, and is to be deleted.
  override_data {
    target = data.google_service_accounts.existing
    values = {
      accounts = [for name in ["orders-api", "old-worker"] : {
        account_id   = name
        disabled     = false
        display_name = name
        email        = "${name}@example-identities.iam.gserviceaccount.com"
        member       = "serviceAccount:${name}@example-identities.iam.gserviceaccount.com"
        name         = name
        unique_id    = name
      }]
    }
  }

  assert {
    condition     = !contains(keys(module.google_service_account), "default/old-worker")
    error_message = "An identity annotated with delete should be planned for deletion."
  }
}

run "refuses_to_delete_an_identity_whose_entity_is_gone" {
  command = plan

  variables {
    identity_files = ["google/identities/identity/shop-deployer.yaml"]
  }

  override_data {
    target = data.google_service_accounts.existing
    values = {
      accounts = [{
        account_id   = "orders-api"
        disabled     = false
        display_name = "orders-api"
        email        = "orders-api@example-identities.iam.gserviceaccount.com"
        member       = "serviceAccount:orders-api@example-identities.iam.gserviceaccount.com"
        name         = "orders-api"
        unique_id    = "1"
      }]
    }
  }

  expect_failures = [data.google_service_accounts.existing]
}

run "rejects_a_glob_without_files" {
  command = plan

  variables {
    identity_files = ["google/identities/identity/typo-*.yaml"]
  }

  expect_failures = [var.identity_files]
}

run "rejects_an_account_that_is_not_found" {
  command = plan

  variables {
    account = "google-typo"
  }

  expect_failures = [var.account]
}

run "rejects_a_resource_account_that_is_not_found" {
  command = plan

  variables {
    resource_accounts = ["google-shop", "google-typo"]
  }

  expect_failures = [var.resource_accounts]
}

# packages/backend/src/newIdentityTemplate.test.ts checks that the template writes these files.
run "accepts_what_the_new_identity_template_writes" {
  command = apply

  variables {
    catalog_path   = "tests/fixtures/new-identity"
    identity_files = ["google/*/identity/*.yaml"]
  }

  assert {
    condition     = sort(keys(output.identities)) == tolist(["default/example-identities-example-all", "default/example-identities-example-few"])
    error_message = "Both files should give an identity."
  }
}
