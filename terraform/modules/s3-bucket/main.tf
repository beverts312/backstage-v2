locals {
  spec = var.entity.spec

  # An S3 rule takes one prefix, so a rule with several becomes several.
  lifecycle_rules = flatten([
    for index, rule in local.spec.lifecycleRules : [
      for prefix_index, prefix in try(rule.prefixes, [null]) : {
        id              = "rule-${index + 1}-${prefix_index + 1}"
        action          = rule.action
        prefix          = prefix
        storage_class   = try(rule.storageClass, null)
        age_days        = try(rule.ageDays, null)
        noncurrent_days = try(rule.noncurrentDays, null)
        newer_versions  = try(rule.newerVersions, null)
      }
    ]
  ])
}

resource "aws_s3_bucket" "this" {
  region = local.spec.region
  bucket = trimprefix(local.spec.externalId, "arn:aws:s3:::")
  tags   = local.spec.labels

  # S3 refuses to delete a bucket that has objects in it.
  force_destroy = false
}

resource "aws_s3_bucket_versioning" "this" {
  count = local.spec.versioning == null ? 0 : 1

  region = local.spec.region
  bucket = aws_s3_bucket.this.bucket

  versioning_configuration {
    # S3 can't go back to Disabled.
    status = local.spec.versioning ? "Enabled" : "Suspended"
  }
}

# True doesn't make anything public: that takes a bucket policy.
resource "aws_s3_bucket_public_access_block" "this" {
  count = local.spec.publicAccess == null ? 0 : 1

  region = local.spec.region
  bucket = aws_s3_bucket.this.bucket

  block_public_acls       = !local.spec.publicAccess
  block_public_policy     = !local.spec.publicAccess
  ignore_public_acls      = !local.spec.publicAccess
  restrict_public_buckets = !local.spec.publicAccess
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  count = local.spec.encryptionKey == null ? 0 : 1

  region = local.spec.region
  bucket = aws_s3_bucket.this.bucket

  rule {
    # Fewer requests to KMS, which cost money.
    bucket_key_enabled = true

    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = var.kms_key_arn
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "this" {
  count = length(local.lifecycle_rules) == 0 ? 0 : 1

  region = local.spec.region
  bucket = aws_s3_bucket.this.bucket

  dynamic "rule" {
    for_each = local.lifecycle_rules
    content {
      id     = rule.value.id
      status = "Enabled"

      # Empty when there is no prefix, which is every object.
      filter {
        prefix = rule.value.prefix
      }

      dynamic "expiration" {
        for_each = rule.value.action == "delete" && rule.value.age_days != null ? [1] : []
        content {
          days = rule.value.age_days
        }
      }

      dynamic "noncurrent_version_expiration" {
        for_each = rule.value.action == "delete" && rule.value.noncurrent_days != null ? [1] : []
        content {
          noncurrent_days           = rule.value.noncurrent_days
          newer_noncurrent_versions = rule.value.newer_versions
        }
      }

      dynamic "transition" {
        for_each = rule.value.action == "set-storage-class" && rule.value.age_days != null ? [1] : []
        content {
          days          = rule.value.age_days
          storage_class = rule.value.storage_class
        }
      }

      dynamic "noncurrent_version_transition" {
        for_each = rule.value.action == "set-storage-class" && rule.value.noncurrent_days != null ? [1] : []
        content {
          noncurrent_days           = rule.value.noncurrent_days
          newer_noncurrent_versions = rule.value.newer_versions
          storage_class             = rule.value.storage_class
        }
      }

      dynamic "abort_incomplete_multipart_upload" {
        for_each = rule.value.action == "abort-multipart-upload" ? [1] : []
        content {
          days_after_initiation = rule.value.age_days
        }
      }
    }
  }

  # Rules on old versions need versioning to be set first.
  depends_on = [aws_s3_bucket_versioning.this]
}

resource "aws_s3_bucket_cors_configuration" "this" {
  count = length(local.spec.cors) == 0 ? 0 : 1

  region = local.spec.region
  bucket = aws_s3_bucket.this.bucket

  dynamic "cors_rule" {
    for_each = local.spec.cors
    content {
      allowed_origins = cors_rule.value.origins
      allowed_methods = cors_rule.value.methods
      # The headers that a page may send, and those that it may read. The entity
      # has one list for both, as Google does.
      allowed_headers = cors_rule.value.responseHeaders
      expose_headers  = cors_rule.value.responseHeaders
      max_age_seconds = cors_rule.value.maxAgeSeconds
    }
  }
}
