locals {
  annotation = "cloud-resources.beverts312.io/terraform"

  account           = lower(length(regexall("/", var.account)) > 0 ? var.account : "default/${var.account}")
  resource_accounts = [for account in var.resource_accounts : lower(length(regexall("/", account)) > 0 ? account : "default/${account}")]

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
  projects = { for name, entity in local.references : name => try(entity.spec.accountId, null) if entity.spec.type == "account" }

  # The entities' references as they are written, and as namespace/name. Like in the
  # catalog, the kind defaults to resource and the namespace to the entity's own.
  trusted  = { for name, entity in local.identities : name => try(distinct([for entry in entity.spec.trustedBy : entry.identity if can(entry.identity)]), []) }
  accessed = { for name, entity in local.identities : name => try(distinct([for entry in entity.spec.access : entry.resource if can(entry.resource)]), []) }
  refs = {
    for name, entity in merge(local.references, local.identities) : name => {
      for ref in distinct(concat(try([tostring(entity.spec.account)], []), lookup(local.trusted, name, []), lookup(local.accessed, name, []))) :
      ref => length(regexall("/", ref)) > 0 ? trimprefix(lower(ref), "resource:") : "${split("/", name)[0]}/${trimprefix(lower(ref), "resource:")}"
    }
  }
  # The project of each entity, from its account.
  entity_projects = { for name, entity in merge(local.references, local.identities) : name => try(local.projects[local.refs[name][entity.spec.account]], null) }

  emails = {
    for name, entity in merge(local.references, local.identities) : name => try(entity.spec.externalId, null)
    if entity.spec.type == "identity" && try(entity.spec.vendor, "") == "google" && try(entity.metadata.annotations[local.annotation], "") != "delete"
  }

  resources = {
    for name, entity in local.references : name => {
      type    = entity.spec.type
      project = local.entity_projects[name]
      # The importer writes the full name of a secret, such as
      # secretmanager.googleapis.com/projects/my-project/secrets/my-secret. Null, which the
      # module rejects, when that is another project than the account's.
      name = entity.spec.type != "secret" ? try(entity.spec.externalId, null) : try(
        regex("projects/${local.entity_projects[name]}/secrets/([^/]+)$", entity.spec.externalId)[0], null
      )
    } if try(entity.spec.vendor, "") == "google"
  }

  identity_trust = merge([
    for name, entity in local.identities : {
      for trusted in distinct([for ref in local.trusted[name] : local.refs[name][ref]]) :
      "${name} trusts ${trusted}" => {
        email  = try(entity.spec.externalId, "")
        member = "serviceAccount:${try(local.emails[trusted], "")}"
      }
    }
  ]...)
}

# Nothing in the cloud stops the deletion of an identity that is in use. So an account whose
# entity is gone, or isn't annotated any more, fails the plan.
data "google_service_accounts" "existing" {
  project = local.projects[local.account]

  lifecycle {
    precondition {
      condition     = length(distinct([for entity in local.files : try(entity.spec.externalId, "")])) == length(local.files)
      error_message = "Several entities have the same externalId."
    }

    postcondition {
      condition     = length(setsubtract(self.accounts[*].email, [for entity in local.files : try(entity.spec.externalId, "")])) == 0
      error_message = "These service accounts have no entity in identity_files: ${join(", ", setsubtract(self.accounts[*].email, [for entity in local.files : try(entity.spec.externalId, "")]))}. To delete one, first set ${local.annotation} to delete in its entity, and apply that."
    }
  }
}

module "google_service_account" {
  source   = "../modules/google-service-account"
  for_each = local.identities

  entity  = each.value
  project = local.projects[local.account]
  # The module rejects a reference that wasn't found.
  entity_project         = local.entity_projects[each.key]
  workload_identity_pool = var.workload_identity_pool
  trusted_identities     = { for ref in local.trusted[each.key] : ref => lookup(local.emails, local.refs[each.key][ref], null) }
  resources              = { for ref in local.accessed[each.key] : ref => lookup(local.resources, local.refs[each.key][ref], null) }
  resource_projects      = [for account in local.resource_accounts : local.projects[account]]
  excluded_buckets       = var.excluded_buckets
}

# Here and not in the module, as both accounts have to exist first, and one instance of a
# module can't wait for another.
resource "google_service_account_iam_member" "identity" {
  for_each = local.identity_trust

  service_account_id = "projects/${local.projects[local.account]}/serviceAccounts/${each.value.email}"
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = each.value.member

  depends_on = [module.google_service_account]
}
