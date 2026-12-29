locals {
  spec = var.entity.spec

  lifecycle_actions = {
    delete                 = "Delete"
    set-storage-class      = "SetStorageClass"
    abort-multipart-upload = "AbortIncompleteMultipartUpload"
  }
}

resource "google_storage_bucket" "this" {
  project       = var.project
  name          = local.spec.externalId
  location      = upper(local.spec.region)
  storage_class = local.spec.storageClass
  labels        = local.spec.labels

  uniform_bucket_level_access = true
  # Only false says that public access is blocked. True doesn't make anything
  # public: that takes an IAM binding.
  public_access_prevention = local.spec.publicAccess == false ? "enforced" : "inherited"

  # Google refuses to delete a bucket that has objects in it.
  force_destroy = false

  dynamic "versioning" {
    for_each = local.spec.versioning == null ? [] : [local.spec.versioning]
    content {
      enabled = versioning.value
    }
  }

  dynamic "encryption" {
    for_each = var.kms_key_name == null ? [] : [var.kms_key_name]
    content {
      default_kms_key_name = encryption.value
    }
  }

  dynamic "lifecycle_rule" {
    for_each = local.spec.lifecycleRules
    content {
      action {
        type          = local.lifecycle_actions[lifecycle_rule.value.action]
        storage_class = try(lifecycle_rule.value.storageClass, null)
      }
      condition {
        age                        = try(lifecycle_rule.value.ageDays, null)
        days_since_noncurrent_time = try(lifecycle_rule.value.noncurrentDays, null)
        num_newer_versions         = try(lifecycle_rule.value.newerVersions, null)
        matches_prefix             = try(lifecycle_rule.value.prefixes, null)
      }
    }
  }

  dynamic "cors" {
    for_each = local.spec.cors
    content {
      origin          = cors.value.origins
      method          = cors.value.methods
      response_header = cors.value.responseHeaders
      max_age_seconds = cors.value.maxAgeSeconds
    }
  }
}
