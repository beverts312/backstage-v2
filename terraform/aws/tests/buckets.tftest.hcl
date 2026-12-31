# Runs without credentials: terraform test

mock_provider "aws" {}

variables {
  catalog_path = "tests/fixtures/catalog"
  account      = "aws-shop"
}

run "manages_nothing_by_default" {
  command = plan

  assert {
    condition     = length(module.s3_bucket) == 0
    error_message = "No bucket should be managed until bucket_files is set."
  }
}

run "resolves_references" {
  command = apply

  variables {
    account      = "default/aws-shop"
    bucket_files = ["aws/shop/bucket/shop-full.yaml", "aws/*/bucket/*.yaml"]
  }

  assert {
    condition = output.buckets == {
      "default/shop-full"    = "arn:aws:s3:::example-shop-full"
      "default/shop-minimal" = "arn:aws:s3:::example-shop-minimal"
    }
    error_message = "Each entity should be managed once, by namespace/name."
  }

  assert {
    condition     = local.account_ids[local.bucket_refs["default/shop-full"].account] == "111122223333" && local.account_ids[local.bucket_refs["default/shop-minimal"].account] == "111122223333"
    error_message = "Short and full references to the account should give its ID."
  }

  assert {
    condition     = local.kms_keys[local.bucket_refs["default/shop-full"].encryptionKey] == "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444"
    error_message = "The key should be its externalId."
  }
}

run "rejects_a_glob_without_files" {
  command = plan

  variables {
    bucket_files = ["aws/shop/bucket/typo-*.yaml"]
  }

  expect_failures = [var.bucket_files]
}

run "rejects_an_unknown_account" {
  command = plan

  variables {
    account = "aws-lost"
  }

  expect_failures = [var.account]
}

run "rejects_an_organizational_unit" {
  command = plan

  variables {
    account = "aws-shop-unit"
  }

  expect_failures = [var.account]
}

# packages/backend/src/newBucketTemplate.test.ts checks that the template writes these files.
run "accepts_what_the_new_bucket_template_writes" {
  command = apply

  variables {
    catalog_path = "tests/fixtures/new-bucket"
    bucket_files = ["aws/*/bucket/*.yaml"]
  }

  assert {
    condition     = sort(keys(output.buckets)) == tolist(["default/shop-example-all", "default/shop-example-few"])
    error_message = "Both files should give a bucket."
  }
}
