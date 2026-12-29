locals {
  buckets = {
    for entity in [
      for file in distinct(flatten([for glob in var.bucket_files : tolist(fileset(var.catalog_path, glob))])) :
      yamldecode(file("${var.catalog_path}/${file}"))
    ] : lower("${try(entity.metadata.namespace, "default")}/${entity.metadata.name}") => entity
  }

  references = {
    for entity in [
      for file in distinct(flatten([for glob in var.reference_files : tolist(fileset(var.catalog_path, glob))])) :
      yamldecode(file("${var.catalog_path}/${file}"))
    ] : lower("${try(entity.metadata.namespace, "default")}/${entity.metadata.name}") => entity.spec
  }

  projects = { for name, spec in local.references : name => try(spec.accountId, null) if spec.type == "account" }

  # The importer writes the full resource name; the Google provider wants it
  # without the service.
  kms_keys = {
    for name, spec in local.references :
    name => try(trimprefix(trimprefix(spec.externalId, "//"), "cloudkms.googleapis.com/"), null)
    if spec.type == "key"
  }

  # The entities' references as namespace/name. Like in the catalog, the kind
  # defaults to resource and the namespace to the entity's own.
  bucket_refs = {
    for name, entity in local.buckets : name => {
      for field in ["account", "encryptionKey"] : field => try(
        length(regexall("/", entity.spec[field])) > 0
        ? trimprefix(lower(entity.spec[field]), "resource:")
        : "${split("/", name)[0]}/${trimprefix(lower(entity.spec[field]), "resource:")}",
        "",
      )
    }
  }
}

module "gcs_bucket" {
  source   = "./modules/gcs-bucket"
  for_each = local.buckets

  entity = each.value
  # The module rejects a reference that wasn't found.
  project      = lookup(local.projects, local.bucket_refs[each.key].account, null)
  kms_key_name = lookup(local.kms_keys, local.bucket_refs[each.key].encryptionKey, null)
}
