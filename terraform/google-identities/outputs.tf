output "identities" {
  description = "The emails of the managed service accounts, by entity (namespace/name)."
  value       = { for name, identity in module.google_service_account : name => identity.email }
}
