output "email" {
  description = "The service account's email."
  value       = google_service_account.this.email
}

output "roles" {
  description = "Every role that the module can give an identity on a resource. %s is the resource's project."
  value       = local.roles
}
