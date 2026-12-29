# Runs without credentials: terraform test

mock_provider "google" {}

variables {
  project = "example-shop"
}

run "maps_every_field" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity       = yamldecode(file("tests/fixtures/catalog/google/shop/bucket/shop-full.yaml"))
    kms_key_name = "projects/example-shop/locations/us-central1/keyRings/main/cryptoKeys/data"
  }

  assert {
    condition = (
      google_storage_bucket.this.project == "example-shop" &&
      google_storage_bucket.this.name == "example-shop-full" &&
      google_storage_bucket.this.location == "US-CENTRAL1" &&
      google_storage_bucket.this.storage_class == "NEARLINE" &&
      google_storage_bucket.this.labels["team"] == "orders" &&
      google_storage_bucket.this.public_access_prevention == "enforced" &&
      google_storage_bucket.this.uniform_bucket_level_access &&
      !google_storage_bucket.this.force_destroy &&
      google_storage_bucket.this.versioning[0].enabled &&
      google_storage_bucket.this.encryption[0].default_kms_key_name == var.kms_key_name
    )
    error_message = "A setting doesn't match the entity."
  }

  assert {
    condition = toset([
      for rule in google_storage_bucket.this.lifecycle_rule :
      join(" ", [
        one(rule.action).type,
        coalesce(one(rule.action).storage_class, "-"),
        coalesce(one(rule.condition).age, 0),
        coalesce(one(rule.condition).days_since_noncurrent_time, 0),
        coalesce(one(rule.condition).num_newer_versions, 0),
        join(",", coalesce(one(rule.condition).matches_prefix, [])),
      ])
      ]) == toset([
      "Delete - 30 0 0 tmp/",
      "SetStorageClass COLDLINE 0 7 2 ",
      "AbortIncompleteMultipartUpload - 1 0 0 ",
    ])
    error_message = "The lifecycle rules don't match the entity."
  }

  assert {
    condition = (
      google_storage_bucket.this.cors[0].origin == tolist(["https://example.com"]) &&
      google_storage_bucket.this.cors[0].method == tolist(["GET"]) &&
      google_storage_bucket.this.cors[0].response_header == tolist(["Content-Type"]) &&
      google_storage_bucket.this.cors[0].max_age_seconds == 3600
    )
    error_message = "The CORS rule doesn't match the entity."
  }
}

run "accepts_a_minimal_bucket" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = yamldecode(file("tests/fixtures/catalog/google/shop/bucket/shop-minimal.yaml"))
  }

  assert {
    condition = (
      google_storage_bucket.this.location == "US" &&
      google_storage_bucket.this.public_access_prevention == "inherited" &&
      length(google_storage_bucket.this.lifecycle_rule) == 0 &&
      length(google_storage_bucket.this.cors) == 0
    )
    error_message = "Fields that aren't set should be left to their defaults."
  }
}

run "rejects_another_type" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "database"
        vendor     = "google"
        externalId = "example-bad"
        region     = "us"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_delete_without_a_condition" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "delete" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_delete_with_only_prefixes" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "delete", prefixes = ["tmp/"] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_misspelt_condition" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "delete", ageDays = 30, prefix = "tmp/" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_null_condition" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "delete", ageDays = null }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_empty_prefixes" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "delete", ageDays = 30, prefixes = [] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_storage_class_rule_without_a_class" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "set-storage-class", ageDays = 30 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_abort_with_versions" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "google"
        externalId     = "example-bad"
        region         = "us"
        lifecycleRules = [{ action = "abort-multipart-upload", ageDays = 1, newerVersions = 1 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_missing_project" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    project = null
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "google"
        externalId = "example-bad"
        region     = "us"
      }
    }
  }

  expect_failures = [var.project]
}

run "rejects_a_missing_key" {
  command = plan

  module {
    source = "./modules/gcs-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type          = "bucket"
        vendor        = "google"
        externalId    = "example-bad"
        region        = "us"
        encryptionKey = "lost"
      }
    }
  }

  expect_failures = [var.kms_key_name]
}
