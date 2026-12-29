output "buckets" {
  description = "The managed buckets, by entity (namespace/name)."
  value       = { for name, bucket in module.gcs_bucket : name => bucket.url }
}
