locals {
  account = lower(length(regexall("/", var.account)) > 0 ? var.account : "default/${var.account}")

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

  account_ids = { for name, spec in local.references : name => try(spec.accountId, null) if spec.type == "account" }
  kms_keys    = { for name, spec in local.references : name => try(spec.externalId, null) if spec.type == "key" }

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

module "s3_bucket" {
  source   = "../modules/s3-bucket"
  for_each = local.buckets

  entity     = each.value
  account_id = local.account_ids[local.account]
  # The module rejects a reference that wasn't found.
  entity_account_id = lookup(local.account_ids, local.bucket_refs[each.key].account, null)
  kms_key_arn       = lookup(local.kms_keys, local.bucket_refs[each.key].encryptionKey, null)
}
