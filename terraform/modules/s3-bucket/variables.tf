variable "entity" {
  description = "The decoded YAML of a catalog Resource of type bucket."
  nullable    = false

  # Fields that aren't listed here are ignored.
  type = object({
    kind     = string
    metadata = object({ name = string })
    spec = object({
      type          = string
      vendor        = optional(string)
      externalId    = optional(string)
      region        = optional(string)
      versioning    = optional(bool)
      publicAccess  = optional(bool)
      encryptionKey = optional(string)
      storageClass  = optional(string)
      labels        = optional(map(string))
      # Any, so that unknown keys can be rejected below.
      lifecycleRules = optional(any, [])
      cors = optional(list(object({
        origins         = list(string)
        methods         = list(string)
        responseHeaders = optional(list(string))
        maxAgeSeconds   = optional(number)
      })), [])
    })
  })

  validation {
    condition     = lower(var.entity.kind) == "resource" && var.entity.spec.type == "bucket" && var.entity.spec.vendor == "aws"
    error_message = "${var.entity.metadata.name} isn't a Resource with type bucket and vendor aws."
  }

  validation {
    condition     = can(regex("^arn:aws:s3:::[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", var.entity.spec.externalId))
    error_message = "${var.entity.metadata.name} needs an externalId of arn:aws:s3:::<name>, with a name that S3 allows."
  }

  validation {
    condition     = can(regex("^[a-z]{2}(-[a-z]+)+-[0-9]+$", var.entity.spec.region))
    error_message = "${var.entity.metadata.name} needs a single region, such as us-east-1. S3 has no multi-regions, such as us or eu."
  }

  validation {
    condition     = var.entity.spec.storageClass == null
    error_message = "${var.entity.metadata.name} has a storageClass, but S3 buckets have no default class. Use a lifecycle rule with set-storage-class."
  }

  # The next ones match the lifecycle rules of the catalog's schema, in
  # plugins/cloud-resources-common/src/schemas.ts.
  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules : length(setsubtract(keys(rule), [
        "action", "storageClass", "ageDays", "noncurrentDays", "newerVersions", "prefixes",
      ])) == 0 && contains(["delete", "set-storage-class", "abort-multipart-upload"], rule.action)
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule with an unknown key or action."
  }

  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules : (
        rule.action == "abort-multipart-upload"
        ? can(rule.ageDays) && !can(rule.noncurrentDays) && !can(rule.newerVersions)
        : can(rule.ageDays) || can(rule.noncurrentDays) || can(rule.newerVersions)
      )
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule without ageDays, noncurrentDays or newerVersions. abort-multipart-upload takes only ageDays."
  }

  validation {
    condition = try(alltrue(flatten([
      for rule in var.entity.spec.lifecycleRules : [
        for key in ["ageDays", "noncurrentDays", "newerVersions"] :
        try(rule[key] >= 1 && floor(rule[key]) == rule[key], false) if contains(keys(rule), key)
      ]
    ])), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule whose ageDays, noncurrentDays or newerVersions isn't a whole number above 0."
  }

  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules :
      !contains(keys(rule), "prefixes") || try(length(rule.prefixes) > 0 && alltrue([for prefix in rule.prefixes : length(prefix) > 0]), false)
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule with empty prefixes."
  }

  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules :
      (rule.action == "set-storage-class") == try(length(rule.storageClass) > 0, false)
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule that sets no storageClass for set-storage-class, or sets one for another action."
  }

  # The rest is what the schema allows, but S3 can't do.
  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules :
      !can(rule.ageDays) || (!can(rule.noncurrentDays) && !can(rule.newerVersions))
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule with ageDays together with noncurrentDays or newerVersions. S3 can't require both: ageDays is for current versions, the others are for old ones."
  }

  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules :
      !can(rule.newerVersions) || (can(rule.noncurrentDays) && try(rule.newerVersions <= 100, false))
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule with newerVersions that S3 can't apply: it needs noncurrentDays too, and can be 100 at most."
  }

  validation {
    condition = try(alltrue([
      for rule in var.entity.spec.lifecycleRules :
      rule.action != "set-storage-class" || contains([
        "STANDARD_IA", "ONEZONE_IA", "INTELLIGENT_TIERING", "GLACIER_IR", "GLACIER", "DEEP_ARCHIVE",
      ], rule.storageClass)
    ]), false)
    error_message = "${var.entity.metadata.name} has a lifecycle rule with a storageClass that S3 can't move objects to. Use STANDARD_IA, ONEZONE_IA, INTELLIGENT_TIERING, GLACIER_IR, GLACIER or DEEP_ARCHIVE."
  }

  validation {
    condition = alltrue(flatten([
      for rule in var.entity.spec.cors : [
        for method in rule.methods : contains(["GET", "HEAD", "PUT", "POST", "DELETE"], method)
      ]
    ]))
    error_message = "${var.entity.metadata.name} has a CORS rule with a method that S3 doesn't take. Use GET, HEAD, PUT, POST or DELETE."
  }

  validation {
    condition = alltrue(flatten([
      for rule in var.entity.spec.cors : [
        for header in coalesce(rule.responseHeaders, []) : !strcontains(header, "*")
      ]
    ]))
    error_message = "${var.entity.metadata.name} has a CORS rule with * in responseHeaders. S3 needs the name of every header that a page may read."
  }
}

variable "account_id" {
  description = "ID of the AWS account that this run manages."
  type        = string
  nullable    = false
}

variable "entity_account_id" {
  description = "The accountId of the entity's account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.entity_account_id))
    error_message = "No AWS account for ${var.entity.metadata.name}: its account is missing, wasn't found, or has no accountId of 12 digits. Organizations and organizational units can't have buckets."
  }

  validation {
    condition     = var.entity_account_id == null || var.entity_account_id == var.account_id
    error_message = "${var.entity.metadata.name} is in another account than the one that this run manages, ${var.account_id}."
  }
}

variable "kms_key_arn" {
  description = "ARN of the entity's encryptionKey, if it has one."
  type        = string
  default     = null

  validation {
    condition     = (var.entity.spec.encryptionKey == null) == (var.kms_key_arn == null)
    error_message = "kms_key_arn must be set exactly when ${var.entity.metadata.name} has an encryptionKey. If it has one, the key wasn't found or has no externalId."
  }

  validation {
    condition     = var.kms_key_arn == null || can(regex("^arn:aws:kms:${var.entity.spec.region}:[0-9]{12}:key/", var.kms_key_arn))
    error_message = "The encryptionKey of ${var.entity.metadata.name} must have the ARN of a KMS key in the bucket's region as its externalId."
  }
}
