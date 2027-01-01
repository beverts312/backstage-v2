output "arn" {
  description = "The role's ARN."
  value       = var.entity.spec.externalId

  # Only known to be true once the role exists.
  depends_on = [aws_iam_role.this]
}

output "actions" {
  description = "Every action that the module can give an identity on a resource, by type and level."
  value       = local.actions
}

output "may_act_as" {
  description = "ARNs of the roles that this one may act as."
  value       = var.may_act_as
}

output "key_actions" {
  description = "Every action that the module can give an identity on the key of a resource, by level."
  value       = local.key_actions
}
