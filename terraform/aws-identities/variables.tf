variable "catalog_path" {
  description = "Path to a checkout of the repo with the catalog entities."
  type        = string
}

variable "account" {
  description = "Entity of the AWS account to manage, as name or namespace/name. Its accountId is the only account that a run can touch."
  type        = string
  nullable    = false

  validation {
    # Not local.account, which depends on this variable.
    condition = can(regex("^[0-9]{12}$", local.account_ids[
      lower(length(regexall("/", var.account)) > 0 ? var.account : "default/${var.account}")
    ]))
    error_message = "${var.account} isn't an AWS account in reference_files with an accountId of 12 digits."
  }
}

variable "github_owner_ids" {
  description = "GitHub's IDs of the users and organizations whose repos can be trusted. https://api.github.com/users/<name> shows them as id."
  type        = list(string)
  default     = []
}

variable "excluded_buckets" {
  description = "Names of buckets that no identity may have access to, such as one with Terraform's state. Deny them in the boundary too."
  type        = list(string)
  default     = []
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
  default     = ["aws/*/account/*.yaml", "aws/*/bucket/*.yaml", "aws/*/identity/*.yaml", "aws/*/key/*.yaml", "aws/*/secret/*.yaml"]
}
