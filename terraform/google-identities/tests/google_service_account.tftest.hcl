# Runs without credentials: terraform test

mock_provider "google" {}

variables {
  project                = "example-identities"
  entity_project         = "example-identities"
  resource_projects      = ["example-shop"]
  excluded_buckets       = ["example-shop-state"]
  workload_identity_pool = "projects/123456789012/locations/global/workloadIdentityPools/github"

  trusted_identities = {
    "resource:default/shop-deployer" = "shop-deployer@example-identities.iam.gserviceaccount.com"
    "gone"                           = null
  }
  resources = {
    "resource:default/shop-assets" = { type = "bucket", project = "example-shop", name = "example-shop-assets" }
    "shop-api-key"                 = { type = "secret", project = "example-shop", name = "API_KEY" }
    "assets-again"                 = { type = "bucket", project = "example-shop", name = "example-shop-assets" }
    "state"                        = { type = "bucket", project = "example-shop", name = "example-shop-state" }
    "other"                        = { type = "bucket", project = "example-other", name = "example-other-files" }
    "queue"                        = { type = "queue", project = "example-shop", name = "orders" }
    "unnamed"                      = { type = "secret", project = "example-shop", name = null }
    "gone"                         = null
  }
}

run "maps_every_field" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = yamldecode(file("tests/fixtures/catalog/google/identities/identity/orders-api.yaml"))
  }

  assert {
    condition = (
      google_service_account.this.project == "example-identities" &&
      google_service_account.this.account_id == "orders-api" &&
      google_service_account.this.display_name == "orders-api" &&
      google_service_account.this.description == "Runs the orders API."
    )
    error_message = "The account doesn't match the entity."
  }

  assert {
    condition = { for key, grant in google_service_account_iam_member.github : key => grant.member } == {
      "example/orders@release/1.x" = "principalSet://iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/github/attribute.repository_ref/example/orders/refs/heads/release/1.x"
      "example/tools@*"            = "principalSet://iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/github/attribute.repository/example/tools"
    }
    error_message = "A branch should let in only that branch, and anyBranch the whole repo."
  }

  assert {
    condition = alltrue([for grant in google_service_account_iam_member.github :
      grant.role == "roles/iam.workloadIdentityUser" &&
      grant.service_account_id == "projects/example-identities/serviceAccounts/orders-api@example-identities.iam.gserviceaccount.com"
    ])
    error_message = "GitHub should be trusted by this account, and no other."
  }

  assert {
    condition = (
      keys(google_storage_bucket_iam_member.access) == ["example-shop-assets"] &&
      google_storage_bucket_iam_member.access["example-shop-assets"].bucket == "example-shop-assets" &&
      google_storage_bucket_iam_member.access["example-shop-assets"].role == "roles/storage.objectViewer" &&
      google_storage_bucket_iam_member.access["example-shop-assets"].member == "serviceAccount:orders-api@example-identities.iam.gserviceaccount.com"
    )
    error_message = "The access to the bucket doesn't match the entity."
  }

  assert {
    condition = (
      keys(google_secret_manager_secret_iam_member.access) == ["example-shop/API_KEY"] &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].project == "example-shop" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].secret_id == "API_KEY" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].role == "roles/secretmanager.secretVersionAdder" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].member == "serviceAccount:orders-api@example-identities.iam.gserviceaccount.com"
    )
    error_message = "The access to the secret doesn't match the entity."
  }
}

# The list that the applier is limited to, from #529. Changing it here isn't enough: the
# cloud refuses any other role until the applier's condition has it too.
run "grants_only_the_listed_roles" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = yamldecode(file("tests/fixtures/catalog/google/identities/identity/shop-deployer.yaml"))
  }

  assert {
    condition = output.roles == {
      bucket = {
        read  = "roles/storage.objectViewer"
        write = "roles/storage.objectUser"
        admin = "projects/%s/roles/catalogIdentityBucketAdmin"
      }
      secret = {
        read  = "roles/secretmanager.secretAccessor"
        write = "roles/secretmanager.secretVersionAdder"
        admin = "projects/%s/roles/catalogIdentitySecretAdmin"
      }
    }
    error_message = "A role isn't on the list."
  }

  assert {
    condition     = length(google_service_account_iam_member.github) + length(google_storage_bucket_iam_member.access) + length(google_secret_manager_secret_iam_member.access) == 0
    error_message = "An identity without trust and access should get no grants."
  }
}

run "gives_read" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "resource:default/shop-assets", level = "read" }, { resource = "shop-api-key", level = "read" }]
      }
    }
  }

  assert {
    condition = (
      google_storage_bucket_iam_member.access["example-shop-assets"].role == "roles/storage.objectViewer" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].role == "roles/secretmanager.secretAccessor"
    )
    error_message = "The roles for read are wrong."
  }
}

run "gives_write" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "resource:default/shop-assets", level = "write" }, { resource = "shop-api-key", level = "write" }]
      }
    }
  }

  assert {
    condition = (
      google_storage_bucket_iam_member.access["example-shop-assets"].role == "roles/storage.objectUser" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].role == "roles/secretmanager.secretVersionAdder"
    )
    error_message = "The roles for write are wrong."
  }
}

run "gives_admin" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "resource:default/shop-assets", level = "admin" }, { resource = "shop-api-key", level = "admin" }]
      }
    }
  }

  assert {
    condition = (
      google_storage_bucket_iam_member.access["example-shop-assets"].role == "projects/example-shop/roles/catalogIdentityBucketAdmin" &&
      google_secret_manager_secret_iam_member.access["example-shop/API_KEY"].role == "projects/example-shop/roles/catalogIdentitySecretAdmin"
    )
    error_message = "The roles for admin are wrong."
  }
}

run "rejects_another_type" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "bucket"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_vendor" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_name_that_is_too_short" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "api@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_name_that_is_too_long" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "abbbbbbbbbbbbbbbbbbbbbbbbbbbbbb@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_principal" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        principal  = "someone@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_principal_type" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type          = "identity"
        vendor        = "google"
        externalId    = "orders-api@example-identities.iam.gserviceaccount.com"
        principalType = "role"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_identity_in_another_project" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-shop.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.project]
}

run "rejects_an_unknown_key_in_trust" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "main", brnach = "x" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_two_kinds_of_trust" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "main", identity = "resource:default/shop-deployer" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_trust_in_nothing" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{}]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_service" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_repo_without_a_branch" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_branch_and_any_branch" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "main", anyBranch = true }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_any_branch_that_is_false" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", anyBranch = false }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_wildcard_in_a_branch" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "*" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_full_ref_as_branch" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "refs/heads/main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_wildcard_in_a_repo" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/*", branch = "main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_branch_for_an_identity" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ identity = "resource:default/shop-deployer", branch = "main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_identity_that_is_not_found" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ identity = "gone" }]
      }
    }
  }

  expect_failures = [var.trusted_identities]
}

run "rejects_an_unknown_level" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "shop-api-key", level = "owner" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_access_without_a_level" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "shop-api-key" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_unknown_key_in_access" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "shop-api-key", level = "read", role = "roles/owner" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_resource_that_is_not_found" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "gone", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_type_without_levels" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "queue", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_resource_in_a_project_that_is_not_set_up" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "other", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_resource_without_a_name" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "unnamed", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_an_excluded_bucket" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "state", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_resource_listed_twice" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        access     = [{ resource = "resource:default/shop-assets", level = "read" }, { resource = "assets-again", level = "admin" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_an_account_in_another_project" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity_project = "example-shop"
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity_project]
}

run "rejects_an_account_that_is_not_found" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    entity_project = null
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
      }
    }
  }

  expect_failures = [var.entity_project]
}

run "rejects_a_repo_without_a_pool" {
  command = plan

  module {
    source = "../modules/google-service-account"
  }

  variables {
    workload_identity_pool = null
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "orders-api@example-identities.iam.gserviceaccount.com"
        trustedBy  = [{ github = "example/orders", branch = "main" }]
      }
    }
  }

  expect_failures = [var.workload_identity_pool]
}
