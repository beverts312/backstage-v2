locals {
  annotation = "cloud-resources.beverts312.io/terraform"

  account = lower(length(regexall("/", var.account)) > 0 ? var.account : "default/${var.account}")

  files = {
    for entity in [
      for file in distinct(flatten([for glob in var.identity_files : tolist(fileset(var.catalog_path, glob))])) :
      yamldecode(file("${var.catalog_path}/${file}"))
    ] : lower("${try(entity.metadata.namespace, "default")}/${entity.metadata.name}") => entity
  }
  # An identity is deleted in two steps: first its annotation says so, then its file goes.
  identities = { for name, entity in local.files : name => entity if try(entity.metadata.annotations[local.annotation], "") != "delete" }

  references = {
    for entity in [
      for file in distinct(flatten([for glob in var.reference_files : tolist(fileset(var.catalog_path, glob))])) :
      yamldecode(file("${var.catalog_path}/${file}"))
    ] : lower("${try(entity.metadata.namespace, "default")}/${entity.metadata.name}") => entity
  }
  entities    = merge(local.references, local.identities)
  account_ids = { for name, entity in local.references : name => try(entity.spec.accountId, null) if entity.spec.type == "account" }

  # The entities' references as they are written, and as namespace/name. Like in the
  # catalog, the kind defaults to resource and the namespace to the entity's own.
  trusted  = { for name, entity in local.identities : name => try(distinct([for entry in entity.spec.trustedBy : entry.identity if can(entry.identity)]), []) }
  accessed = { for name, entity in local.identities : name => try(distinct([for entry in entity.spec.access : entry.resource if can(entry.resource)]), []) }
  refs = {
    for name, entity in local.entities : name => {
      for ref in distinct(concat(
        try([tostring(entity.spec.account)], []),
        try([tostring(entity.spec.encryptionKey)], []),
        lookup(local.trusted, name, []),
        lookup(local.accessed, name, []),
      )) :
      ref => length(regexall("/", ref)) > 0 ? trimprefix(lower(ref), "resource:") : "${split("/", name)[0]}/${trimprefix(lower(ref), "resource:")}"
    }
  }
  # The AWS account of each entity, from its account.
  entity_accounts = { for name, entity in local.entities : name => try(local.account_ids[local.refs[name][entity.spec.account]], null) }

  roles = {
    for name, entity in local.entities : name => try(entity.spec.externalId, null)
    if entity.spec.type == "identity" && try(entity.spec.vendor, "") == "aws" && try(entity.metadata.annotations[local.annotation], "") != "delete"
  }
  kms_keys = { for name, entity in local.references : name => try(entity.spec.externalId, null) if entity.spec.type == "key" }

  resources = {
    for name, entity in local.references : name => {
      type       = entity.spec.type
      account_id = local.entity_accounts[name]
      arn        = try(entity.spec.externalId, null)
      encrypted  = try(entity.spec.encryptionKey, null) != null
      key_arn    = try(local.kms_keys[local.refs[name][entity.spec.encryptionKey]], null)
    } if try(entity.spec.vendor, "") == "aws"
  }
}

# Nothing in the cloud stops the deletion of an identity that is in use. So a role whose entity
# is gone, or isn't annotated any more, fails the plan.
data "aws_iam_roles" "existing" {
  path_prefix = "/catalog/"

  lifecycle {
    # IAM ignores case in the names of roles.
    precondition {
      condition     = length(distinct([for entity in local.files : lower(try(entity.spec.externalId, ""))])) == length(local.files)
      error_message = "Several entities have the same externalId."
    }

    postcondition {
      condition     = length(setsubtract(self.arns, [for entity in local.files : try(entity.spec.externalId, "")])) == 0
      error_message = "These roles have no entity in identity_files: ${join(", ", setsubtract(self.arns, [for entity in local.files : try(entity.spec.externalId, "")]))}. To delete one, first set ${local.annotation} to delete in its entity, and apply that."
    }
  }
}

module "aws_iam_role" {
  source   = "../modules/aws-iam-role"
  for_each = local.identities

  entity     = each.value
  account_id = local.account_ids[local.account]
  # The module rejects a reference that wasn't found.
  entity_account_id  = local.entity_accounts[each.key]
  github_owner_ids   = var.github_owner_ids
  trusted_identities = { for ref in local.trusted[each.key] : ref => lookup(local.roles, local.refs[each.key][ref], null) }
  may_act_as = [
    for name, entity in local.identities : entity.spec.externalId
    if contains([for ref in local.trusted[name] : local.refs[name][ref]], each.key)
  ]
  resources        = { for ref in local.accessed[each.key] : ref => lookup(local.resources, local.refs[each.key][ref], null) }
  excluded_buckets = var.excluded_buckets
}
