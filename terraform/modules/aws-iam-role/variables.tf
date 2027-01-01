variable "entity" {
  description = "The decoded YAML of a catalog Resource of type identity."
  nullable    = false

  # Fields that aren't listed here are ignored.
  type = object({
    kind     = string
    metadata = object({ name = string, description = optional(string) })
    spec = object({
      type          = string
      vendor        = optional(string)
      externalId    = optional(string)
      principal     = optional(string)
      principalType = optional(string)
      # Any, so that unknown keys can be rejected below.
      trustedBy = optional(any, [])
      access    = optional(any, [])
    })
  })

  validation {
    condition     = lower(var.entity.kind) == "resource" && var.entity.spec.type == "identity" && var.entity.spec.vendor == "aws"
    error_message = "${var.entity.metadata.name} isn't a Resource with type identity and vendor aws."
  }

  # The applier may only make roles in this path.
  validation {
    condition     = can(regex("^arn:aws:iam::[0-9]{12}:role/catalog/[A-Za-z0-9_+=,.@-]{1,64}$", var.entity.spec.externalId))
    error_message = "${var.entity.metadata.name} needs an externalId like arn:aws:iam::123456789012:role/catalog/name. The path has to be /catalog/, and the name has up to 64 letters, digits and _+=,.@- characters."
  }

  validation {
    condition     = var.entity.spec.principal == null || var.entity.spec.principal == var.entity.spec.externalId
    error_message = "${var.entity.metadata.name} has a principal that isn't its externalId. Make them the same, or leave principal out."
  }

  validation {
    condition     = var.entity.spec.principalType == null || var.entity.spec.principalType == "role"
    error_message = "${var.entity.metadata.name} has a principalType other than role."
  }

  validation {
    condition     = try(length(var.entity.spec.trustedBy) > 0, false)
    error_message = "${var.entity.metadata.name} needs at least one entry in trustedBy, as AWS has no role that nobody can act as."
  }

  # The next ones match trustedBy and access in the catalog's schema, in
  # plugins/cloud-resources-common/src/schemas.ts.
  validation {
    condition = try(alltrue([
      for entry in var.entity.spec.trustedBy :
      length(setsubtract(keys(entry), ["github", "branch", "anyBranch", "identity", "service"])) == 0 &&
      length(setintersection(keys(entry), ["github", "identity", "service"])) == 1
    ]), false)
    error_message = "${var.entity.metadata.name} has an entry in trustedBy with an unknown key, or without exactly one of github, identity and service."
  }

  validation {
    condition = try(alltrue([
      for entry in var.entity.spec.trustedBy :
      contains(["ecs-tasks.amazonaws.com", "lambda.amazonaws.com", "scheduler.amazonaws.com", "states.amazonaws.com"], entry.service) if contains(keys(entry), "service")
    ]), false)
    error_message = "${var.entity.metadata.name} trusts a service that isn't allowed. Use ecs-tasks, lambda, scheduler or states, with .amazonaws.com."
  }

  validation {
    condition = try(alltrue([
      for entry in var.entity.spec.trustedBy : contains(keys(entry), "github")
      ? (
        can(regex("^[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$", entry.github)) &&
        (contains(keys(entry), "branch") != contains(keys(entry), "anyBranch")) &&
        (contains(keys(entry), "branch")
          ? can(regex("^[^\\s*?\\[\\\\~^:]+$", entry.branch)) && !startswith(entry.branch, "refs/")
        : try(entry.anyBranch == true, false))
      )
      : !contains(keys(entry), "branch") && !contains(keys(entry), "anyBranch")
    ]), false)
    error_message = "${var.entity.metadata.name} has a github entry in trustedBy that isn't a repo as owner/name with either the name of one branch, or anyBranch: true. Only github takes those two."
  }

  validation {
    condition = try(alltrue([
      for entry in var.entity.spec.access :
      toset(keys(entry)) == toset(["resource", "level"]) && contains(["read", "write", "admin"], entry.level)
    ]), false)
    error_message = "${var.entity.metadata.name} has an entry in access that isn't a resource with the level read, write or admin."
  }

}

variable "account_id" {
  description = "ID of the AWS account that this run manages."
  type        = string
  nullable    = false

  validation {
    condition     = try(split(":", var.entity.spec.externalId)[4] == var.account_id, false)
    error_message = "The externalId of ${var.entity.metadata.name} isn't in the account that this run manages, ${var.account_id}."
  }
}

variable "entity_account_id" {
  description = "The accountId of the entity's account, which must be the same."
  type        = string

  validation {
    condition     = var.entity_account_id == var.account_id
    error_message = "The account of ${var.entity.metadata.name} is missing, wasn't found, or isn't ${var.account_id}, the one that this run manages."
  }
}

variable "github_owner_ids" {
  description = "GitHub's IDs of the users and organizations whose repos can be trusted. Names can be taken over, IDs can't. Required when the entity trusts a repo."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for id in var.github_owner_ids : can(regex("^[0-9]+$", id))])
    error_message = "github_owner_ids takes numbers. https://api.github.com/users/<name> shows them as id."
  }

  validation {
    condition     = length(var.github_owner_ids) > 0 || length([for entry in try(var.entity.spec.trustedBy, []) : entry if can(entry.github)]) == 0
    error_message = "${var.entity.metadata.name} trusts a GitHub repo, which needs github_owner_ids."
  }
}

variable "trusted_identities" {
  description = "The ARN of each identity in trustedBy, by its reference as written. Null when it wasn't found."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.trustedBy, []) :
      can(regex("^arn:aws:iam::${var.account_id}:role/[A-Za-z0-9_+=,.@/-]+$", var.trusted_identities[entry.identity])) if can(entry.identity)
    ])
    error_message = "${var.entity.metadata.name} trusts identities that weren't found, are to be deleted, or aren't roles in ${var.account_id}: ${join(", ", [for entry in try(var.entity.spec.trustedBy, []) : entry.identity if can(entry.identity) && !can(regex("^arn:aws:iam::${var.account_id}:role/[A-Za-z0-9_+=,.@/-]+$", var.trusted_identities[entry.identity]))])}."
  }
}

variable "may_act_as" {
  description = "ARNs of the roles that have this identity in their trustedBy."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for arn in var.may_act_as : can(regex("^arn:aws:iam::${var.account_id}:role/catalog/[A-Za-z0-9_+=,.@-]+$", arn))])
    error_message = "may_act_as takes roles in ${var.account_id} with the path /catalog/."
  }
}

variable "resources" {
  description = "What each resource in access refers to, by its reference as written. Null when it wasn't found."
  type = map(object({
    type = string
    # The accountId of its account.
    account_id = string
    arn        = string
    # If it has an encryptionKey, and the ARN of that. Null when that wasn't found.
    encrypted = bool
    key_arn   = string
  }))
  default  = {}
  nullable = false

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) : try(var.resources[entry.resource].type != null, false)
    ])
    error_message = "${var.entity.metadata.name} has access to resources that weren't found, or aren't on AWS: ${join(", ", [for entry in try(var.entity.spec.access, []) : try(entry.resource, "?") if !try(var.resources[entry.resource].type != null, false)])}."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      contains(["bucket", "secret"], var.resources[entry.resource].type) if can(var.resources[entry.resource].type)
    ])
    error_message = "${var.entity.metadata.name} has access to a type of resource that has no levels. Only buckets and secrets have them."
  }

  # The ARN of a bucket doesn't have its account. So that one is only checked by the boundary.
  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      try(var.resources[entry.resource].account_id == var.account_id, false) &&
      can(regex(
        var.resources[entry.resource].type == "bucket"
        ? "^arn:aws:s3:::[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$"
        : "^arn:aws:secretsmanager:[a-z0-9-]+:${var.account_id}:secret:[A-Za-z0-9/_+=.@-]+$",
        var.resources[entry.resource].arn
      ))
      if contains(["bucket", "secret"], try(var.resources[entry.resource].type, ""))
    ])
    error_message = "${var.entity.metadata.name} has access to a resource in another account than ${var.account_id}, or without its full ARN as externalId. Access across accounts isn't supported."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      can(regex("^arn:aws:kms:[a-z0-9-]+:${var.account_id}:key/[a-z0-9-]+$", var.resources[entry.resource].key_arn))
      if try(var.resources[entry.resource].encrypted, false)
    ])
    error_message = "${var.entity.metadata.name} has access to a resource whose encryptionKey wasn't found, or isn't the ARN of a KMS key in ${var.account_id}."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      !contains([for name in var.excluded_buckets : "arn:aws:s3:::${name}"], var.resources[entry.resource].arn) if try(var.resources[entry.resource].arn != null, false)
    ])
    error_message = "${var.entity.metadata.name} has access to a bucket that no identity may have: ${join(", ", var.excluded_buckets)}."
  }

  validation {
    condition = length(distinct([
      for entry in try(var.entity.spec.access, []) : try(coalesce(var.resources[entry.resource].arn), entry.resource)
    ])) == length(try(var.entity.spec.access, []))
    error_message = "${var.entity.metadata.name} lists a resource in access more than once."
  }
}

variable "excluded_buckets" {
  description = "Names of buckets that no identity may have access to, such as one with Terraform's state. Deny them in the boundary too."
  type        = list(string)
  default     = []
  nullable    = false
}
