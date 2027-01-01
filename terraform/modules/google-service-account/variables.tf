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
    condition     = lower(var.entity.kind) == "resource" && var.entity.spec.type == "identity" && var.entity.spec.vendor == "google"
    error_message = "${var.entity.metadata.name} isn't a Resource with type identity and vendor google."
  }

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]@[a-z][a-z0-9-]{4,28}[a-z0-9]\\.iam\\.gserviceaccount\\.com$", var.entity.spec.externalId))
    error_message = "${var.entity.metadata.name} needs an externalId like name@project.iam.gserviceaccount.com. The name has 6 to 30 lower-case letters, digits and dashes, starts with a letter, and doesn't end with a dash."
  }

  validation {
    condition     = var.entity.spec.principal == null || var.entity.spec.principal == var.entity.spec.externalId
    error_message = "${var.entity.metadata.name} has a principal that isn't its externalId. Make them the same, or leave principal out."
  }

  validation {
    condition     = var.entity.spec.principalType == null || var.entity.spec.principalType == "service-account"
    error_message = "${var.entity.metadata.name} has a principalType other than service-account."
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
    condition     = try(alltrue([for entry in var.entity.spec.trustedBy : !contains(keys(entry), "service")]), false)
    error_message = "${var.entity.metadata.name} has a service in trustedBy. That is only for AWS: on Google Cloud, a workload is given its service account when it is deployed."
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

variable "project" {
  description = "ID of the Google project that holds the identities, and nothing else."
  type        = string
  nullable    = false

  validation {
    condition     = try(split("@", var.entity.spec.externalId)[1] == "${var.project}.iam.gserviceaccount.com", false)
    error_message = "The externalId of ${var.entity.metadata.name} isn't in ${var.project}, the project for identities."
  }
}

variable "entity_project" {
  description = "ID of the project of the entity's account, which must be the same."
  type        = string

  validation {
    condition     = var.entity_project == var.project
    error_message = "The account of ${var.entity.metadata.name} is missing, wasn't found, or isn't ${var.project}, the project for identities."
  }
}

variable "workload_identity_pool" {
  description = "projects/<number>/locations/global/workloadIdentityPools/<pool>, with which GitHub Actions sign in. Required when the entity trusts a repo."
  type        = string
  default     = null

  validation {
    condition     = var.workload_identity_pool == null || can(regex("^projects/[0-9]+/locations/global/workloadIdentityPools/[a-z0-9-]+$", var.workload_identity_pool))
    error_message = "workload_identity_pool must look like projects/123456789012/locations/global/workloadIdentityPools/github, with the project's number."
  }

  validation {
    condition     = var.workload_identity_pool != null || length([for entry in try(var.entity.spec.trustedBy, []) : entry if can(entry.github)]) == 0
    error_message = "${var.entity.metadata.name} trusts a GitHub repo, which needs a workload_identity_pool."
  }
}

variable "trusted_identities" {
  description = "The email of each identity in trustedBy, by its reference as written. Null when it wasn't found. They are only checked here: see the README."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.trustedBy, []) :
      can(regex("^[^@\\s]+@[^@\\s]+\\.gserviceaccount\\.com$", var.trusted_identities[entry.identity])) if can(entry.identity)
    ])
    error_message = "${var.entity.metadata.name} trusts identities that weren't found, are to be deleted, or aren't Google service accounts: ${join(", ", [for entry in try(var.entity.spec.trustedBy, []) : entry.identity if can(entry.identity) && !can(regex("@", var.trusted_identities[entry.identity]))])}."
  }
}

variable "resources" {
  description = "What each resource in access refers to, by its reference as written. Null when it wasn't found."
  type = map(object({
    type = string
    # ID of its project, and the name of the bucket or secret there.
    project = string
    name    = string
  }))
  default  = {}
  nullable = false

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) : try(var.resources[entry.resource].type != null, false)
    ])
    error_message = "${var.entity.metadata.name} has access to resources that weren't found, or aren't on Google Cloud: ${join(", ", [for entry in try(var.entity.spec.access, []) : try(entry.resource, "?") if !try(var.resources[entry.resource].type != null, false)])}."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      contains(["bucket", "secret"], var.resources[entry.resource].type) if can(var.resources[entry.resource].type)
    ])
    error_message = "${var.entity.metadata.name} has access to a type of resource that has no levels. Only buckets and secrets have them."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      try(contains(var.resource_projects, var.resources[entry.resource].project) && length(var.resources[entry.resource].name) > 0, false)
      if can(var.resources[entry.resource].type)
    ])
    error_message = "${var.entity.metadata.name} has access to a resource without an externalId, or in a project that isn't set up: ${join(", ", [for entry in try(var.entity.spec.access, []) : entry.resource if can(var.resources[entry.resource].type) && !try(contains(var.resource_projects, var.resources[entry.resource].project) && length(var.resources[entry.resource].name) > 0, false)])}."
  }

  validation {
    condition = alltrue([
      for entry in try(var.entity.spec.access, []) :
      !contains(var.excluded_buckets, var.resources[entry.resource].name) if try(var.resources[entry.resource].type == "bucket" && var.resources[entry.resource].name != null, false)
    ])
    error_message = "${var.entity.metadata.name} has access to a bucket that no identity may have: ${join(", ", var.excluded_buckets)}."
  }

  validation {
    condition = length(distinct([
      for entry in try(var.entity.spec.access, []) : try(jsonencode(var.resources[entry.resource]), entry.resource)
    ])) == length(try(var.entity.spec.access, []))
    error_message = "${var.entity.metadata.name} lists a resource in access more than once."
  }
}

variable "resource_projects" {
  description = "IDs of the projects that are set up, so that identities can get access to what is in them."
  type        = list(string)
  default     = []
  nullable    = false
}

variable "excluded_buckets" {
  description = "Names of buckets that no identity may have access to, such as the one with Terraform's state."
  type        = list(string)
  default     = []
  nullable    = false
}
