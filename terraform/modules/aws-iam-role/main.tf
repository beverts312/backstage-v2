locals {
  spec = var.entity.spec
  name = split("/", local.spec.externalId)[2]

  # The only actions that an identity can get on a resource. None may change who has access.
  # They have to be in boundary.json too, or AWS refuses them.
  actions = {
    bucket = { for level, actions in local.bucket_actions : level => sort(actions) }
    secret = { for level, actions in local.secret_actions : level => sort(actions) }
  }
  bucket_read  = ["s3:GetBucketLocation", "s3:GetObject", "s3:ListBucket"]
  bucket_write = concat(local.bucket_read, ["s3:AbortMultipartUpload", "s3:DeleteObject", "s3:ListBucketMultipartUploads", "s3:ListMultipartUploadParts", "s3:PutObject"])
  bucket_actions = {
    read  = local.bucket_read
    write = local.bucket_write
    admin = concat(local.bucket_write, [
      "s3:GetBucketCORS", "s3:GetBucketVersioning", "s3:GetEncryptionConfiguration", "s3:GetLifecycleConfiguration",
      "s3:PutBucketCORS", "s3:PutBucketVersioning", "s3:PutEncryptionConfiguration", "s3:PutLifecycleConfiguration",
    ])
  }
  secret_read  = ["secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue"]
  secret_write = ["secretsmanager:PutSecretValue"]
  secret_actions = {
    read  = local.secret_read
    write = local.secret_write
    admin = concat(local.secret_read, local.secret_write, ["secretsmanager:ListSecretVersionIds", "secretsmanager:UpdateSecretVersionStage"])
  }
  # On the key of an encrypted bucket or secret. Writing needs to decrypt too: S3 for uploads in
  # parts, and Secrets Manager to compare a value with the one it has.
  key_actions = {
    read  = ["kms:Decrypt"]
    write = ["kms:Decrypt", "kms:GenerateDataKey"]
    admin = ["kms:Decrypt", "kms:GenerateDataKey"]
  }
  key_services = { bucket = "s3", secret = "secretsmanager" }

  access = [for entry in local.spec.access : merge(var.resources[entry.resource], { level = entry.level })]
  access_statements = concat(
    [
      for entry in local.access : {
        Effect   = "Allow"
        Action   = local.actions[entry.type][entry.level]
        Resource = entry.type == "bucket" ? [entry.arn, "${entry.arn}/*"] : [entry.arn]
      }
    ],
    # Only through the service, so that the key opens nothing else.
    distinct([
      for entry in local.access : {
        Effect   = "Allow"
        Action   = local.key_actions[entry.level]
        Resource = [entry.key_arn]
        Condition = {
          StringEquals = { "kms:ViaService" = "${local.key_services[entry.type]}.${split(":", entry.key_arn)[3]}.amazonaws.com" }
        }
      } if entry.encrypted
    ]),
    # The other half of trust between identities, see below.
    length(var.may_act_as) == 0 ? [] : [{
      Effect   = "Allow"
      Action   = ["sts:AssumeRole"]
      Resource = sort(var.may_act_as)
    }],
  )
  # Statements differ in what they have, so this is a string and not a list.
  access_policy = jsonencode({ Version = "2012-10-17", Statement = local.access_statements })

  # Those that can say for which account they act, and those that can't.
  services = {
    "ecs-tasks.amazonaws.com" = true
    "lambda.amazonaws.com"    = false
    "scheduler.amazonaws.com" = true
    "states.amazonaws.com"    = true
  }

  github = "token.actions.githubusercontent.com"
  trust_policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      [
        for entry in local.spec.trustedBy : {
          Effect    = "Allow"
          Principal = { Federated = "arn:aws:iam::${var.account_id}:oidc-provider/${local.github}" }
          Action    = "sts:AssumeRoleWithWebIdentity"
          Condition = {
            StringEquals = merge(
              {
                "${local.github}:aud"                 = "sts.amazonaws.com"
                "${local.github}:repository"          = entry.github
                "${local.github}:repository_owner_id" = sort(var.github_owner_ids)
              },
              can(entry.branch) ? { "${local.github}:ref" = "refs/heads/${entry.branch}" } : {},
            )
            # AWS refuses a role for GitHub without a condition on sub. The ones above are the
            # limit, as sub has two formats: repos made since July 2026 have IDs in it. AWS also
            # refuses a wildcard with little in front of it, so the owner's ID is written out.
            StringLike = {
              "${local.github}:sub" = concat(
                ["repo:${entry.github}:*"],
                [for id in sort(var.github_owner_ids) : "repo:${replace(entry.github, "/", "@${id}/")}@*"],
              )
            }
          }
        } if can(entry.github)
      ],
      [
        for entry in local.spec.trustedBy : merge(
          {
            Effect    = "Allow"
            Principal = { Service = entry.service }
            Action    = "sts:AssumeRole"
          },
          local.services[entry.service] ? { Condition = { StringEquals = { "aws:SourceAccount" = var.account_id } } } : {},
        ) if can(entry.service)
      ],
      # Not with the role itself as the principal: AWS refuses one that doesn't exist yet, so
      # the order of creation would matter. With the account, the trusted role also needs a
      # policy that lets it, which is what may_act_as is for.
      length([for entry in local.spec.trustedBy : entry if can(entry.identity)]) == 0 ? [] : [{
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::${var.account_id}:root" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = {
            "aws:PrincipalArn" = sort(distinct([for entry in local.spec.trustedBy : var.trusted_identities[entry.identity] if can(entry.identity)]))
          }
        }
      }],
    )
  })
}

resource "aws_iam_role" "this" {
  name = local.name
  path = "/catalog/"
  # IAM takes 1000 characters of Latin-1.
  description = try(substr(replace(var.entity.metadata.description, "/(\\s*[^\\x{20}-\\x{7E}\\x{A1}-\\x{FF}])+\\s*/", " "), 0, 1000), null)

  assume_role_policy   = local.trust_policy
  permissions_boundary = "arn:aws:iam::${var.account_id}:policy/catalog-identity-boundary"

  lifecycle {
    precondition {
      condition     = length(local.trust_policy) <= 2048
      error_message = "The trustedBy of ${var.entity.metadata.name} gives a trust policy of ${length(local.trust_policy)} characters, and AWS allows 2048. Split the identity, or trust fewer."
    }
  }
}

# Policies that were added elsewhere are left alone. The boundary limits those too.
resource "aws_iam_role_policy" "access" {
  count = length(local.spec.access) + length(var.may_act_as) > 0 ? 1 : 0

  name   = "catalog-access"
  role   = aws_iam_role.this.name
  policy = local.access_policy

  lifecycle {
    precondition {
      condition     = length(local.access_policy) <= 10240
      error_message = "The access of ${var.entity.metadata.name} gives a policy of ${length(local.access_policy)} characters, and AWS allows 10240. Split the identity, or give it access to fewer resources."
    }
  }
}
