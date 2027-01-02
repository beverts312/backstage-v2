# Runs without credentials: terraform test

mock_provider "aws" {
  mock_data "aws_iam_roles" {
    defaults = { arns = [] }
  }
}

variables {
  catalog_path     = "tests/fixtures/catalog"
  account          = "aws-shop"
  github_owner_ids = ["123456"]
}

run "manages_nothing_by_default" {
  command = plan

  assert {
    condition     = length(module.aws_iam_role) == 0
    error_message = "No identity should be managed until identity_files is set."
  }
}

run "resolves_references" {
  command = apply

  variables {
    identity_files = ["aws/shop/identity/orders-api.yaml", "aws/*/identity/*.yaml"]
  }

  assert {
    condition = output.identities == {
      "default/orders-api"    = "arn:aws:iam::111122223333:role/catalog/orders-api"
      "default/shop-deployer" = "arn:aws:iam::111122223333:role/catalog/shop-deployer"
    }
    error_message = "Each entity should be managed once, without the one to delete."
  }

  assert {
    condition = local.resources[local.refs["default/orders-api"]["shop-api-key"]] == {
      type       = "secret"
      account_id = "111122223333"
      arn        = "arn:aws:secretsmanager:us-west-2:111122223333:secret:shop/api-key-AbCdEf"
      encrypted  = false
      key_arn    = null
    }
    error_message = "A short reference should give the secret."
  }

  assert {
    condition = local.resources[local.refs["default/orders-api"]["resource:default/shop-orders"]] == {
      type       = "bucket"
      account_id = "111122223333"
      arn        = "arn:aws:s3:::example-shop-orders"
      encrypted  = true
      key_arn    = "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444"
    }
    error_message = "A full reference should give the bucket and its key."
  }
}

run "lets_trusted_identities_act_as_others" {
  command = plan

  variables {
    identity_files = ["aws/*/identity/*.yaml"]
  }

  assert {
    condition     = module.aws_iam_role["default/shop-deployer"].may_act_as == tolist(["arn:aws:iam::111122223333:role/catalog/orders-api"]) && length(module.aws_iam_role["default/orders-api"].may_act_as) == 0
    error_message = "The deployer should be able to act as the API, and not the other way round."
  }
}

run "accepts_roles_that_have_an_entity" {
  command = plan

  variables {
    identity_files = ["aws/*/identity/*.yaml"]
  }

  # old-worker still exists, and is to be deleted.
  override_data {
    target = data.aws_iam_roles.existing
    values = {
      arns = ["arn:aws:iam::111122223333:role/catalog/orders-api", "arn:aws:iam::111122223333:role/catalog/old-worker"]
    }
  }

  assert {
    condition     = !contains(keys(module.aws_iam_role), "default/old-worker")
    error_message = "An identity annotated with delete should be planned for deletion."
  }
}

run "refuses_to_delete_an_identity_whose_entity_is_gone" {
  command = plan

  variables {
    identity_files = ["aws/shop/identity/shop-deployer.yaml"]
  }

  override_data {
    target = data.aws_iam_roles.existing
    values = {
      arns = ["arn:aws:iam::111122223333:role/catalog/orders-api"]
    }
  }

  expect_failures = [data.aws_iam_roles.existing]
}

run "rejects_a_glob_without_files" {
  command = plan

  variables {
    identity_files = ["aws/shop/identity/typo-*.yaml"]
  }

  expect_failures = [var.identity_files]
}

run "rejects_an_account_that_is_not_found" {
  command = plan

  variables {
    account = "aws-typo"
  }

  expect_failures = [var.account]
}

# packages/backend/src/newIdentityTemplate.test.ts checks that the template writes these files.
run "accepts_what_the_new_identity_template_writes" {
  command = apply

  variables {
    catalog_path   = "tests/fixtures/new-identity"
    identity_files = ["aws/*/identity/*.yaml"]
  }

  assert {
    condition     = sort(keys(output.identities)) == tolist(["default/shop-example-all", "default/shop-example-few"])
    error_message = "Both files should give an identity."
  }
}
