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
    condition     = lower(var.entity.kind) == "resource" && var.entity.spec.type == "bucket" && var.entity.spec.vendor == "google"
    error_message = "${var.entity.metadata.name} isn't a Resource with type bucket and vendor google."
  }

  validation {
    condition     = try(length(var.entity.spec.externalId) > 0 && length(var.entity.spec.region) > 0, false)
    error_message = "${var.entity.metadata.name} needs an externalId (the bucket's name) and a region."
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
}

variable "project" {
  description = "ID of the Google project of the bucket: the accountId of the entity's account."
  type        = string

  validation {
    condition     = var.project != null
    error_message = "No project for ${var.entity.metadata.name}: its account is missing, wasn't found, or has no accountId."
  }
}

variable "kms_key_name" {
  description = "projects/.../cryptoKeys/... of the entity's encryptionKey, if it has one."
  type        = string
  default     = null

  validation {
    condition     = (var.entity.spec.encryptionKey == null) == (var.kms_key_name == null)
    error_message = "kms_key_name must be set exactly when ${var.entity.metadata.name} has an encryptionKey. If it has one, the key wasn't found or has no externalId."
  }
}
