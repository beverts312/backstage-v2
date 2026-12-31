output "name" {
  description = "The bucket's name."
  value       = aws_s3_bucket.this.bucket
}

output "arn" {
  description = "The bucket's ARN."
  value       = var.entity.spec.externalId

  # Only known to be true once the bucket exists.
  depends_on = [aws_s3_bucket.this]
}
