# Runs without credentials: terraform test

mock_provider "aws" {}

variables {
  account_id        = "111122223333"
  entity_account_id = "111122223333"
  github_owner_ids  = ["123456"]
  excluded_buckets  = ["example-shop-state"]

  trusted_identities = {
    "resource:default/shop-deployer" = "arn:aws:iam::111122223333:role/catalog/shop-deployer"
    "other-deployer"                 = "arn:aws:iam::444455556666:role/catalog/deployer"
    "gone"                           = null
  }
  resources = {
    "resource:default/shop-assets" = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-shop-assets", encrypted = false, key_arn = null }
    "resource:default/shop-orders" = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-shop-orders", encrypted = true, key_arn = "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444" }
    "shop-api-key"                 = { type = "secret", account_id = "111122223333", arn = "arn:aws:secretsmanager:us-west-2:111122223333:secret:shop/api-key-AbCdEf", encrypted = false, key_arn = null }
    "encrypted-secret"             = { type = "secret", account_id = "111122223333", arn = "arn:aws:secretsmanager:us-west-2:111122223333:secret:shop/other-AbCdEf", encrypted = true, key_arn = "arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444" }
    "assets-again"                 = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-shop-assets", encrypted = false, key_arn = null }
    "state"                        = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-shop-state", encrypted = false, key_arn = null }
    "other-bucket"                 = { type = "bucket", account_id = "444455556666", arn = "arn:aws:s3:::example-other-files", encrypted = false, key_arn = null }
    "other-secret"                 = { type = "secret", account_id = "111122223333", arn = "arn:aws:secretsmanager:us-west-2:444455556666:secret:key-AbCdEf", encrypted = false, key_arn = null }
    "wildcard"                     = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::*", encrypted = false, key_arn = null }
    "lost-key"                     = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-lost-key", encrypted = true, key_arn = null }
    "other-key"                    = { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-other-key", encrypted = true, key_arn = "arn:aws:kms:us-west-2:444455556666:key/00000000-1111-2222-3333-444444444444" }
    "queue"                        = { type = "queue", account_id = "111122223333", arn = "arn:aws:sqs:us-west-2:111122223333:orders", encrypted = false, key_arn = null }
    "unnamed"                      = { type = "secret", account_id = "111122223333", arn = null, encrypted = false, key_arn = null }
    "gone"                         = null
  }
}

run "maps_every_field" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = yamldecode(file("tests/fixtures/catalog/aws/shop/identity/orders-api.yaml"))
  }

  assert {
    condition = (
      aws_iam_role.this.name == "orders-api" &&
      aws_iam_role.this.path == "/catalog/" &&
      aws_iam_role.this.description == "Runs the orders API." &&
      aws_iam_role.this.permissions_boundary == "arn:aws:iam::111122223333:policy/catalog-identity-boundary"
    )
    error_message = "The role doesn't match the entity."
  }

  # As JSON, as the statements have different types.
  assert {
    condition = jsonencode(jsondecode(aws_iam_role.this.assume_role_policy).Statement) == jsonencode([
      {
        Effect    = "Allow"
        Principal = { Federated = "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com" }
        Action    = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud"                 = "sts.amazonaws.com"
            "token.actions.githubusercontent.com:repository"          = "example/orders"
            "token.actions.githubusercontent.com:repository_owner_id" = ["123456"]
            "token.actions.githubusercontent.com:ref"                 = "refs/heads/release/1.x"
          }
          StringLike = {
            "token.actions.githubusercontent.com:sub" = ["repo:example/orders:*", "repo:example@123456/orders@*"]
          }
        }
      },
      {
        Effect    = "Allow"
        Principal = { Federated = "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com" }
        Action    = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud"                 = "sts.amazonaws.com"
            "token.actions.githubusercontent.com:repository"          = "example/tools"
            "token.actions.githubusercontent.com:repository_owner_id" = ["123456"]
          }
          StringLike = {
            "token.actions.githubusercontent.com:sub" = ["repo:example/tools:*", "repo:example@123456/tools@*"]
          }
        }
      },
      { Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" },
      {
        Effect    = "Allow"
        Principal = { Service = "ecs-tasks.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = { StringEquals = { "aws:SourceAccount" = "111122223333" } }
      },
      {
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::111122223333:root" }
        Action    = "sts:AssumeRole"
        Condition = { StringEquals = { "aws:PrincipalArn" = ["arn:aws:iam::111122223333:role/catalog/shop-deployer"] } }
      },
    ])
    error_message = "A branch should let in only that branch, anyBranch the whole repo, and an identity only that role."
  }

  assert {
    condition = jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement) == jsonencode([
      { Effect = "Allow", Action = output.actions.bucket.read, Resource = ["arn:aws:s3:::example-shop-assets", "arn:aws:s3:::example-shop-assets/*"] },
      { Effect = "Allow", Action = output.actions.bucket.write, Resource = ["arn:aws:s3:::example-shop-orders", "arn:aws:s3:::example-shop-orders/*"] },
      { Effect = "Allow", Action = output.actions.secret.read, Resource = ["arn:aws:secretsmanager:us-west-2:111122223333:secret:shop/api-key-AbCdEf"] },
      {
        Effect    = "Allow"
        Action    = ["kms:Decrypt", "kms:GenerateDataKey"]
        Resource  = ["arn:aws:kms:us-west-2:111122223333:key/00000000-1111-2222-3333-444444444444"]
        Condition = { StringEquals = { "kms:ViaService" = "s3.us-west-2.amazonaws.com" } }
      },
    ])
    error_message = "Each entry should give its level on that resource only, with the key of an encrypted one."
  }
}

# What each level means. A new action has to be added to the boundary too, which has to be
# updated in the account before AWS lets anyone use it.
run "grants_only_the_listed_actions" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  assert {
    condition = jsonencode(output.actions) == jsonencode({
      bucket = {
        read = ["s3:GetBucketLocation", "s3:GetObject", "s3:ListBucket"]
        write = [
          "s3:AbortMultipartUpload", "s3:DeleteObject", "s3:GetBucketLocation", "s3:GetObject", "s3:ListBucket",
          "s3:ListBucketMultipartUploads", "s3:ListMultipartUploadParts", "s3:PutObject",
        ]
        admin = [
          "s3:AbortMultipartUpload", "s3:DeleteObject", "s3:GetBucketCORS", "s3:GetBucketLocation", "s3:GetBucketVersioning",
          "s3:GetEncryptionConfiguration", "s3:GetLifecycleConfiguration", "s3:GetObject", "s3:ListBucket",
          "s3:ListBucketMultipartUploads", "s3:ListMultipartUploadParts", "s3:PutBucketCORS", "s3:PutBucketVersioning",
          "s3:PutEncryptionConfiguration", "s3:PutLifecycleConfiguration", "s3:PutObject",
        ]
      }
      secret = {
        read  = ["secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue"]
        write = ["secretsmanager:PutSecretValue"]
        admin = [
          "secretsmanager:DescribeSecret", "secretsmanager:GetSecretValue", "secretsmanager:ListSecretVersionIds",
          "secretsmanager:PutSecretValue", "secretsmanager:UpdateSecretVersionStage",
        ]
      }
    })
    error_message = "An action isn't on the list."
  }

  # Exactly: what is missing wouldn't work, and what is extra is more than any identity needs.
  assert {
    condition = (
      toset(jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement[0].Action) == toset(flatten(values(output.actions.bucket))) &&
      toset(jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement[1].Action) == toset(flatten(values(output.actions.secret))) &&
      toset(jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement[2].Action) == toset(flatten(values(output.key_actions))) &&
      jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement[3].Action == "sts:AssumeRole" &&
      length(jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement) == 4 &&
      alltrue([
        for statement in jsondecode(file("../modules/aws-iam-role/boundary.json")).Statement :
        statement.Resource != "*" && statement.Condition.StringEquals["aws:ResourceAccount"] == "$${aws:PrincipalAccount}"
      ])
    )
    error_message = "The boundary should allow what the levels do in the identity's own account, and nothing else."
  }

  assert {
    condition     = length(aws_iam_role_policy.access) == 0
    error_message = "An identity without access should get no policy."
  }
}

run "gives_read" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "resource:default/shop-orders", level = "read" }, { resource = "encrypted-secret", level = "read" }]
      }
    }
  }

  assert {
    condition     = jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[0].Action) == jsonencode(output.actions.bucket.read) && jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[1].Action) == jsonencode(output.actions.secret.read)
    error_message = "Both should get this level."
  }

  assert {
    condition     = alltrue([for index, service in ["s3", "secretsmanager"] : jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Action == ["kms:Decrypt"] && jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Condition.StringEquals["kms:ViaService"] == "${service}.us-west-2.amazonaws.com"])
    error_message = "The key should only be usable through each service."
  }

  assert {
    condition     = length(jsondecode(aws_iam_role_policy.access[0].policy).Statement) == 4 && !strcontains(aws_iam_role_policy.access[0].policy, "\"*\"") && !strcontains(aws_iam_role_policy.access[0].policy, ":*\"")
    error_message = "No policy may have * as its resource, or a whole service as its action."
  }
}

run "gives_write" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "resource:default/shop-orders", level = "write" }, { resource = "encrypted-secret", level = "write" }]
      }
    }
  }

  assert {
    condition     = jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[0].Action) == jsonencode(output.actions.bucket.write) && jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[1].Action) == jsonencode(output.actions.secret.write)
    error_message = "Both should get this level."
  }

  assert {
    condition     = alltrue([for index, service in ["s3", "secretsmanager"] : jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Action == ["kms:Decrypt", "kms:GenerateDataKey"] && jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Condition.StringEquals["kms:ViaService"] == "${service}.us-west-2.amazonaws.com"])
    error_message = "The key should only be usable through each service."
  }

  assert {
    condition     = length(jsondecode(aws_iam_role_policy.access[0].policy).Statement) == 4 && !strcontains(aws_iam_role_policy.access[0].policy, "\"*\"") && !strcontains(aws_iam_role_policy.access[0].policy, ":*\"")
    error_message = "No policy may have * as its resource, or a whole service as its action."
  }
}

run "gives_admin" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "resource:default/shop-orders", level = "admin" }, { resource = "encrypted-secret", level = "admin" }]
      }
    }
  }

  assert {
    condition     = jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[0].Action) == jsonencode(output.actions.bucket.admin) && jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement[1].Action) == jsonencode(output.actions.secret.admin)
    error_message = "Both should get this level."
  }

  assert {
    condition     = alltrue([for index, service in ["s3", "secretsmanager"] : jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Action == ["kms:Decrypt", "kms:GenerateDataKey"] && jsondecode(aws_iam_role_policy.access[0].policy).Statement[index + 2].Condition.StringEquals["kms:ViaService"] == "${service}.us-west-2.amazonaws.com"])
    error_message = "The key should only be usable through each service."
  }

  assert {
    condition     = length(jsondecode(aws_iam_role_policy.access[0].policy).Statement) == 4 && !strcontains(aws_iam_role_policy.access[0].policy, "\"*\"") && !strcontains(aws_iam_role_policy.access[0].policy, ":*\"")
    error_message = "No policy may have * as its resource, or a whole service as its action."
  }
}

run "limits_services_that_say_their_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [for name in ["ecs-tasks", "scheduler", "states"] : { service = "${name}.amazonaws.com" }]
      }
    }
  }

  assert {
    condition     = alltrue([for statement in jsondecode(aws_iam_role.this.assume_role_policy).Statement : statement.Condition.StringEquals["aws:SourceAccount"] == "111122223333"]) && length(jsondecode(aws_iam_role.this.assume_role_policy).Statement) == 3
    error_message = "These services should only act for our account."
  }
}

run "lets_it_act_as_others" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
    may_act_as = ["arn:aws:iam::111122223333:role/catalog/worker"]
  }

  assert {
    condition     = jsonencode(jsondecode(aws_iam_role_policy.access[0].policy).Statement) == jsonencode([{ Effect = "Allow", Action = ["sts:AssumeRole"], Resource = ["arn:aws:iam::111122223333:role/catalog/worker"] }])
    error_message = "It should be able to act as that role only."
  }
}

run "drops_what_iam_rejects_in_a_description" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api", description = "Orders - API,\n→ café" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  assert {
    condition     = aws_iam_role.this.description == "Orders - API, café"
    error_message = "Only Latin-1 should be left."
  }
}

run "rejects_another_type" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "bucket"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_vendor" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "google"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_role_outside_the_path" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_path_below_ours" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/team/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_name_that_is_too_long" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/${join("", [for i in range(65) : "a"])}"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_principal" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        principal  = "arn:aws:iam::111122223333:role/catalog/worker"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_another_principal_type" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type          = "identity"
        vendor        = "aws"
        externalId    = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy     = [{ service = "lambda.amazonaws.com" }]
        principalType = "service-account"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_identity_without_trust" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_empty_trust" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = []
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_unknown_key_in_trust" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "main", tag = "v1" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_two_kinds_of_trust" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "main", service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_service_that_is_not_allowed" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "ec2.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_repo_without_a_branch" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_branch_and_any_branch" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "main", anyBranch = true }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_any_branch_that_is_false" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", anyBranch = false }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_wildcard_in_a_branch" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "release/*" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_full_ref_as_branch" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "refs/heads/main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_wildcard_in_a_repo" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/*", branch = "main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_branch_for_a_service" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com", branch = "main" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_repo_without_owner_ids" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ github = "example/orders", branch = "main" }]
      }
    }
    github_owner_ids = []
  }

  expect_failures = [var.github_owner_ids]
}

run "rejects_an_owner_by_name" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
    github_owner_ids = ["example"]
  }

  expect_failures = [var.github_owner_ids]
}

run "rejects_an_identity_that_is_not_found" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ identity = "gone" }]
      }
    }
  }

  expect_failures = [var.trusted_identities]
}

run "rejects_an_identity_in_another_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ identity = "other-deployer" }]
      }
    }
  }

  expect_failures = [var.trusted_identities]
}

run "rejects_acting_as_a_role_outside_the_path" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
    may_act_as = ["arn:aws:iam::111122223333:role/admin"]
  }

  expect_failures = [var.may_act_as]
}

run "rejects_an_unknown_level" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "shop-api-key", level = "owner" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_access_without_a_level" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "shop-api-key" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_an_unknown_key_in_access" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "shop-api-key", level = "read", prefix = "a" }]
      }
    }
  }

  expect_failures = [var.entity]
}

run "rejects_a_resource_that_is_not_found" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "gone", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_type_without_levels" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "queue", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_bucket_in_another_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "other-bucket", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_secret_in_another_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "other-secret", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_bucket_with_a_wildcard" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "wildcard", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_resource_without_an_arn" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "unnamed", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_key_that_is_not_found" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "lost-key", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_key_in_another_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "other-key", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_an_excluded_bucket" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "state", level = "read" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_resource_listed_twice" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [{ resource = "resource:default/shop-assets", level = "read" }, { resource = "assets-again", level = "write" }]
      }
    }
  }

  expect_failures = [var.resources]
}

run "rejects_a_role_in_another_account" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::444455556666:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
  }

  expect_failures = [var.account_id]
}

run "rejects_an_account_in_another_place" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
    entity_account_id = "444455556666"
  }

  expect_failures = [var.entity_account_id]
}

run "rejects_an_account_that_is_not_found" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
      }
    }
    entity_account_id = null
  }

  expect_failures = [var.entity_account_id]
}

run "rejects_a_trust_policy_that_is_too_long" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [for i in range(5) : { github = "example/orders-${i}", branch = "main" }]
      }
    }
  }

  expect_failures = [aws_iam_role.this]
}

run "rejects_an_access_policy_that_is_too_long" {
  command = plan

  module {
    source = "../modules/aws-iam-role"
  }

  variables {
    entity = {
      kind     = "Resource"
      metadata = { name = "orders-api" }
      spec = {
        type       = "identity"
        vendor     = "aws"
        externalId = "arn:aws:iam::111122223333:role/catalog/orders-api"
        trustedBy  = [{ service = "lambda.amazonaws.com" }]
        access     = [for i in range(50) : { resource = "bucket-${i}", level = "read" }]
      }
    }
    resources = { for i in range(50) : "bucket-${i}" => { type = "bucket", account_id = "111122223333", arn = "arn:aws:s3:::example-a-rather-long-name-for-a-bucket-${i}", encrypted = false, key_arn = null } }
  }

  expect_failures = [aws_iam_role_policy.access]
}
