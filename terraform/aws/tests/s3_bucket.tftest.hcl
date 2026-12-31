# Runs without credentials: terraform test

mock_provider "aws" {}

variables {
  # For the root, which these runs don't use.
  catalog_path = "tests/fixtures/catalog"
  account      = "aws-shop"

  account_id        = "111122223333"
  entity_account_id = "111122223333"
}

run "maps_every_field" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity      = yamldecode(file("tests/fixtures/catalog/aws/shop/bucket/shop-full.yaml"))
    kms_key_arn = "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444"
  }

  assert {
    condition = (
      aws_s3_bucket.this.bucket == "example-shop-full" &&
      aws_s3_bucket.this.tags == tomap({ team = "orders" }) &&
      !aws_s3_bucket.this.force_destroy &&
      aws_s3_bucket_versioning.this[0].versioning_configuration[0].status == "Enabled" &&
      aws_s3_bucket_public_access_block.this[0].block_public_acls &&
      aws_s3_bucket_public_access_block.this[0].block_public_policy &&
      aws_s3_bucket_public_access_block.this[0].ignore_public_acls &&
      aws_s3_bucket_public_access_block.this[0].restrict_public_buckets
    )
    error_message = "A setting doesn't match the entity."
  }

  assert {
    condition = alltrue([
      for region in [
        aws_s3_bucket.this.region,
        aws_s3_bucket_versioning.this[0].region,
        aws_s3_bucket_public_access_block.this[0].region,
        aws_s3_bucket_server_side_encryption_configuration.this[0].region,
        aws_s3_bucket_lifecycle_configuration.this[0].region,
        aws_s3_bucket_cors_configuration.this[0].region,
      ] : region == "us-west-2"
    ])
    error_message = "Every resource should be in the bucket's region."
  }

  assert {
    condition = (
      one(one(aws_s3_bucket_server_side_encryption_configuration.this[0].rule).apply_server_side_encryption_by_default).sse_algorithm == "aws:kms" &&
      one(one(aws_s3_bucket_server_side_encryption_configuration.this[0].rule).apply_server_side_encryption_by_default).kms_master_key_id == var.kms_key_arn
    )
    error_message = "The bucket should be encrypted with the entity's key."
  }

  assert {
    condition = [
      for rule in aws_s3_bucket_lifecycle_configuration.this[0].rule : join(" ", concat(
        [rule.id, rule.status],
        [for e in rule.expiration : "expire ${e.days}"],
        [for e in rule.noncurrent_version_expiration : "expire-old ${e.noncurrent_days} ${e.newer_noncurrent_versions}"],
        [for t in rule.transition : "move ${t.days} ${t.storage_class}"],
        [for t in rule.noncurrent_version_transition : "move-old ${t.noncurrent_days} ${t.newer_noncurrent_versions} ${t.storage_class}"],
        [for a in rule.abort_incomplete_multipart_upload : "abort ${a.days_after_initiation}"],
      ))
      ] == [
      "rule-1-1 Enabled expire 30",
      "rule-1-2 Enabled expire 30",
      "rule-2-1 Enabled expire-old 90 3",
      "rule-3-1 Enabled move 60 STANDARD_IA",
      "rule-4-1 Enabled move-old 7 2 GLACIER_IR",
      "rule-5-1 Enabled abort 1",
    ]
    error_message = "The lifecycle rules don't match the entity."
  }

  # The provider only knows an empty filter's prefix after an apply.
  assert {
    condition = (
      [for rule in slice(aws_s3_bucket_lifecycle_configuration.this[0].rule, 0, 2) : rule.filter[0].prefix] == ["tmp/", "cache/"] &&
      alltrue([for rule in slice(local.lifecycle_rules, 2, 6) : rule.prefix == null])
    )
    error_message = "A rule should have the entity's prefix, and no other rule should have one."
  }

  assert {
    condition = (
      one(aws_s3_bucket_cors_configuration.this[0].cors_rule).allowed_origins == toset(["https://example.com"]) &&
      one(aws_s3_bucket_cors_configuration.this[0].cors_rule).allowed_methods == toset(["GET", "PUT"]) &&
      one(aws_s3_bucket_cors_configuration.this[0].cors_rule).allowed_headers == toset(["Content-Type"]) &&
      one(aws_s3_bucket_cors_configuration.this[0].cors_rule).expose_headers == toset(["Content-Type"]) &&
      one(aws_s3_bucket_cors_configuration.this[0].cors_rule).max_age_seconds == 3600
    )
    error_message = "The CORS rule doesn't match the entity."
  }
}

run "accepts_a_minimal_bucket" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = yamldecode(file("tests/fixtures/catalog/aws/shop/bucket/shop-minimal.yaml"))
  }

  assert {
    condition = (
      aws_s3_bucket.this.bucket == "example-shop-minimal" &&
      length(aws_s3_bucket_versioning.this) == 0 &&
      length(aws_s3_bucket_public_access_block.this) == 0 &&
      length(aws_s3_bucket_server_side_encryption_configuration.this) == 0 &&
      length(aws_s3_bucket_lifecycle_configuration.this) == 0 &&
      length(aws_s3_bucket_cors_configuration.this) == 0
    )
    error_message = "Fields that aren't set shouldn't be managed."
  }
}

run "suspends_versioning_and_allows_public_access" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "open" }
      spec = {
        type         = "bucket"
        vendor       = "aws"
        externalId   = "arn:aws:s3:::example-open"
        region       = "us-east-1"
        versioning   = false
        publicAccess = true
      }
    }
  }

  assert {
    condition     = aws_s3_bucket_versioning.this[0].versioning_configuration[0].status == "Suspended"
    error_message = "versioning: false should suspend versioning."
  }

  assert {
    condition = !anytrue([
      aws_s3_bucket_public_access_block.this[0].block_public_acls,
      aws_s3_bucket_public_access_block.this[0].block_public_policy,
      aws_s3_bucket_public_access_block.this[0].ignore_public_acls,
      aws_s3_bucket_public_access_block.this[0].restrict_public_buckets,
    ])
    error_message = "publicAccess: true should turn off all four blocks."
  }
}

run "rejects_another_type" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "database"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_vendor" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "google"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_name_instead_of_an_arn" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_missing_region" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_multi_region" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_default_storage_class" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type         = "bucket"
        vendor       = "aws"
        externalId   = "arn:aws:s3:::example-bad"
        region       = "us-east-1"
        storageClass = "STANDARD_IA"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_delete_without_a_condition" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_delete_with_only_prefixes" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", prefixes = ["tmp/"] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_misspelt_condition" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", ageDays = 30, prefix = "tmp/" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_null_condition" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", ageDays = null }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_empty_prefixes" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", ageDays = 30, prefixes = [] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_storage_class_rule_without_a_class" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "set-storage-class", ageDays = 30 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_abort_with_versions" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "abort-multipart-upload", ageDays = 1, newerVersions = 1 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_age_with_noncurrent_days" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", ageDays = 30, noncurrentDays = 7 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_age_with_newer_versions" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", ageDays = 30, newerVersions = 2 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_newer_versions_alone" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", newerVersions = 2 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_too_many_newer_versions" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "delete", noncurrentDays = 7, newerVersions = 101 }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_storage_class_of_google" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type           = "bucket"
        vendor         = "aws"
        externalId     = "arn:aws:s3:::example-bad"
        region         = "us-east-1"
        lifecycleRules = [{ action = "set-storage-class", ageDays = 30, storageClass = "NEARLINE" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_unknown_cors_method" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
        cors       = [{ origins = ["*"], methods = ["OPTIONS"] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_wildcard_response_header" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
        cors       = [{ origins = ["*"], methods = ["GET"], responseHeaders = ["*"] }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_missing_account" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity_account_id = null
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity_account_id]
}

run "rejects_an_organizational_unit_as_account" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity_account_id = "ou-abcd-11112222"
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity_account_id]
}

run "rejects_another_account" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity_account_id = "444455556666"
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:s3:::example-bad"
        region     = "us-east-1"
      }
    }
  }

  expect_failures = [var.entity_account_id]
}

run "rejects_a_missing_key" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type          = "bucket"
        vendor        = "aws"
        externalId    = "arn:aws:s3:::example-bad"
        region        = "us-east-1"
        encryptionKey = "lost"
      }
    }
  }

  expect_failures = [var.kms_key_arn]
}

run "rejects_a_key_in_another_region" {
  command = plan

  module {
    source = "../modules/s3-bucket"
  }

  variables {
    kms_key_arn = "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444"
    entity = {
      kind     = "Resource"
      metadata = { name = "bad" }
      spec = {
        type          = "bucket"
        vendor        = "aws"
        externalId    = "arn:aws:s3:::example-bad"
        region        = "us-east-1"
        encryptionKey = "far"
      }
    }
  }

  expect_failures = [var.kms_key_arn]
}
