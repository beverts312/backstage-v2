locals {
  spec  = var.entity.spec
  email = local.spec.externalId
  # Known before the account exists, so that the plan says who gets what.
  member = "serviceAccount:${local.email}"
  name   = "projects/${var.project}/serviceAccounts/${local.email}"

  # The only roles that an identity can get on a resource. None may have a permission that
  # ends in setIamPolicy. The custom ones are made per project, with the permissions in
  # README.md, as Google's own administrator roles can change who has access.
  roles = {
    bucket = {
      read  = "roles/storage.objectViewer"
      write = "roles/storage.objectUser"
      admin = "projects/%s/roles/catalogIdentityBucketAdmin"
    }
    secret = {
      read  = "roles/secretmanager.secretAccessor"
      write = "roles/secretmanager.secretVersionAdder"
      admin = "projects/%s/roles/catalogIdentitySecretAdmin"
    }
  }

  access = [
    for entry in local.spec.access : merge(var.resources[entry.resource], {
      role = replace(local.roles[var.resources[entry.resource].type][entry.level], "%s", var.resources[entry.resource].project)
    })
  ]
  # By name and not by position, so that taking one out leaves the others alone.
  buckets = { for entry in local.access : entry.name => entry if entry.type == "bucket" }
  secrets = { for entry in local.access : "${entry.project}/${entry.name}" => entry if entry.type == "secret" }

  # Attributes of the pool, see README.md. A branch is matched with its full ref, which a
  # tag or a pull request doesn't have.
  github = {
    for entry in local.spec.trustedBy :
    "${entry.github}@${try(entry.branch, "*")}" => (
      can(entry.branch)
      ? "attribute.repository_ref/${entry.github}/refs/heads/${entry.branch}"
      : "attribute.repository/${entry.github}"
    )... if can(entry.github)
  }
}

resource "google_service_account" "this" {
  project    = var.project
  account_id = split("@", local.email)[0]
  # Google takes 100 and 256 characters.
  display_name = substr(var.entity.metadata.name, 0, 100)
  description  = try(substr(var.entity.metadata.description, 0, 256), null)
}

# One member at a time. The *_iam_binding and *_iam_policy resources would remove grants
# that were made elsewhere.
resource "google_service_account_iam_member" "github" {
  for_each = local.github

  service_account_id = local.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${var.workload_identity_pool}/${each.value[0]}"

  depends_on = [google_service_account.this]
}

resource "google_storage_bucket_iam_member" "access" {
  for_each = local.buckets

  bucket = each.value.name
  role   = each.value.role
  member = local.member

  depends_on = [google_service_account.this]
}

resource "google_secret_manager_secret_iam_member" "access" {
  for_each = local.secrets

  project   = each.value.project
  secret_id = each.value.name
  role      = each.value.role
  member    = local.member

  depends_on = [google_service_account.this]
}
