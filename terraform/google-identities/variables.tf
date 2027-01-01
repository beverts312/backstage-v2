variable "catalog_path" {
  description = "Path to a checkout of the repo with the catalog entities."
  type        = string
}

variable "account" {
  description = "Entity of the Google project that holds the identities, as name or namespace/name. Nothing else may be in that project."
  type        = string

  validation {
    condition     = try(length(local.projects[lower(length(regexall("/", var.account)) > 0 ? var.account : "default/${var.account}")]) > 0, false)
    error_message = "${var.account} isn't an account in reference_files with an accountId."
  }
}

variable "resource_accounts" {
  description = "Entities of the projects that are set up, as name or namespace/name. Identities can only get access to what is in these."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for account in var.resource_accounts : try(length(local.projects[lower(length(regexall("/", account)) > 0 ? account : "default/${account}")]) > 0, false)])
    error_message = "These aren't accounts in reference_files with an accountId: ${join(", ", [for account in var.resource_accounts : account if !try(length(local.projects[lower(length(regexall("/", account)) > 0 ? account : "default/${account}")]) > 0, false)])}."
  }
}

variable "excluded_buckets" {
  description = "Names of buckets that no identity may have access to, such as the one with Terraform's state."
  type        = list(string)
  default     = []
}

variable "workload_identity_pool" {
  description = "projects/<number>/locations/global/workloadIdentityPools/<pool>, with which GitHub Actions sign in. See modules/google-service-account/README.md for what it needs."
  type        = string
  default     = null
}

variable "identity_files" {
  description = "Globs, relative to catalog_path, of the identity entities to manage. Nothing is managed by default."
  type        = list(string)
  default     = []

  # A typo, or the wrong catalog_path.
  validation {
    condition     = alltrue([for glob in var.identity_files : length(fileset(var.catalog_path, glob)) > 0])
    error_message = "These globs match no files in ${var.catalog_path}: ${join(", ", [for glob in var.identity_files : glob if length(fileset(var.catalog_path, glob)) == 0])}."
  }
}

variable "reference_files" {
  description = "Globs, relative to catalog_path, of the entities that identities refer to."
  type        = list(string)
  default     = ["google/*/account/*.yaml", "google/*/bucket/*.yaml", "google/*/identity/*.yaml", "google/*/secret/*.yaml"]
}
