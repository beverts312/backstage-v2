terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  # The provider needs a region, but every resource sets its own.
  region = "us-east-1"

  # Credentials for another account are refused.
  allowed_account_ids = [local.account_ids[local.account]]
}
