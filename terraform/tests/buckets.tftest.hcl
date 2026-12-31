# Runs without credentials: terraform test

mock_provider "google" {}

variables {
  catalog_path = "tests/fixtures/catalog"
}

run "manages_nothing_by_default" {
  command = plan

  assert {
    condition     = length(module.gcs_bucket) == 0
    error_message = "No bucket should be managed until bucket_files is set."
  }
}

run "resolves_references" {
  command = apply

  variables {
    bucket_files = ["google/shop/bucket/shop-full.yaml", "google/*/bucket/*.yaml"]
  }

  assert {
    condition     = sort(keys(output.buckets)) == tolist(["default/shop-full", "default/shop-minimal"])
    error_message = "Each entity should be managed once, by namespace/name."
  }

  assert {
    condition     = local.projects[local.bucket_refs["default/shop-full"].account] == "example-shop" && local.projects[local.bucket_refs["default/shop-minimal"].account] == "example-shop"
    error_message = "Short and full references to the account should give its project."
  }

  assert {
    condition     = local.kms_keys[local.bucket_refs["default/shop-full"].encryptionKey] == "projects/example-shop/locations/us-central1/keyRings/main/cryptoKeys/data"
    error_message = "The key should be its externalId without the service."
  }
}

run "rejects_a_glob_without_files" {
  command = plan

  variables {
    bucket_files = ["google/shop/bucket/typo-*.yaml"]
  }

  expect_failures = [var.bucket_files]
}

# packages/backend/src/newBucketTemplate.test.ts checks that the template writes these files.
run "accepts_what_the_new_bucket_template_writes" {
  command = apply

  variables {
    catalog_path = "tests/fixtures/new-bucket"
    bucket_files = ["google/*/bucket/*.yaml"]
  }

  assert {
    condition     = sort(keys(output.buckets)) == tolist(["default/example-shop-example-all", "default/example-shop-example-few"])
    error_message = "Both files should give a bucket."
  }
}
