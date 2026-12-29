variable "catalog_path" {
  description = "Path to a checkout of the repo with the catalog entities."
  type        = string
}

variable "bucket_files" {
  description = "Globs, relative to catalog_path, of the bucket entities to manage. Nothing is managed by default."
  type        = list(string)
  default     = []

  # Otherwise a typo, or the wrong catalog_path, would plan to destroy buckets.
  validation {
    condition     = alltrue([for glob in var.bucket_files : length(fileset(var.catalog_path, glob)) > 0])
    error_message = "These globs match no files in ${var.catalog_path}: ${join(", ", [for glob in var.bucket_files : glob if length(fileset(var.catalog_path, glob)) == 0])}."
  }
}

variable "reference_files" {
  description = "Globs, relative to catalog_path, of the account and key entities that managed entities refer to."
  type        = list(string)
  default     = ["google/*/account/*.yaml", "google/*/key/*.yaml"]
}
