output "identities" {
  description = "The ARNs of the managed roles, by entity (namespace/name)."
  value       = { for name, identity in module.aws_iam_role : name => identity.arn }
}
