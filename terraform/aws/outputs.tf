output "buckets" {
  description = "The managed buckets, by entity (namespace/name)."
  value       = { for name, bucket in module.s3_bucket : name => bucket.arn }
}
