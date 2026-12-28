#!/usr/bin/env bash
# Sets up Google Cloud for TechDocs: a private bucket, an account that GitHub
# Actions publishes with, and an account that Backstage reads with. Safe to run
# again: it only creates what is missing. See docs/techdocs.md.
#
#   ./scripts/setup-techdocs-gcp.sh [--add-repo owner/name]...
#
# --add-repo lets the main branch of a GitHub repo publish docs. Needs gcloud,
# signed in as someone who may administer the project, and gh.
set -euo pipefail

project=ee-main-f6604
bucket=ee-main-f6604-techdocs
location=us-central1
pool=github
provider=github
# The numeric ID of the GitHub user beverts312. Names can be taken over, IDs can't.
github_owner_id=10980330

publisher="techdocs-publisher@$project.iam.gserviceaccount.com"
reader="techdocs-reader@$project.iam.gserviceaccount.com"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

repos=()
while (($#)); do
  case "$1" in
    --add-repo)
      [[ ${2:-} == */* ]] || die "--add-repo needs owner/name"
      repos+=("$2")
      shift 2
      ;;
    *) die "unknown argument: $1 (usage: setup-techdocs-gcp.sh [--add-repo owner/name]...)" ;;
  esac
done

command -v gcloud >/dev/null || die "gcloud isn't installed"

# Look the repos up first, so that a typo changes nothing.
repo_ids=()
for repo in ${repos[@]+"${repos[@]}"}; do
  ids="$(gh api "repos/$repo" --jq '"\(.id) \(.owner.id)"')" ||
    die "can't look up $repo with gh"
  [[ ${ids#* } == "$github_owner_id" ]] ||
    die "$repo doesn't belong to the GitHub user that may publish"
  repo_ids+=("${ids% *}")
done

# Whether a resource exists. Any failure other than "not found" stops the script.
exists() {
  local output
  if output="$("$@" --project="$project" --format='value(name)' 2>&1)"; then
    return 0
  fi
  grep -qiE 'not.?found|404' <<<"$output" || die "$output"
  return 1
}

log "Enabling APIs in $project"
gcloud services enable --project="$project" \
  storage.googleapis.com iam.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com

log "Bucket gs://$bucket"
if ! exists gcloud storage buckets describe "gs://$bucket"; then
  gcloud storage buckets create "gs://$bucket" --project="$project" \
    --location="$location" --uniform-bucket-level-access \
    --public-access-prevention
fi

create_account() {
  local email="$1" name="$2"
  log "Service account $email"
  exists gcloud iam service-accounts describe "$email" && return
  gcloud iam service-accounts create "${email%@*}" --project="$project" \
    --display-name="$name"
}
create_account "$publisher" "TechDocs publisher (GitHub Actions)"
create_account "$reader" "TechDocs reader (Backstage)"

# Runs a command that uses a new account, which can take a minute to be known
# everywhere. Any other failure stops the script.
with_new_account() {
  local output
  for _ in {1..12}; do
    if output="$("$@" 2>&1)"; then
      return 0
    fi
    grep -qiE 'does not exist|not.?found' <<<"$output" || break
    sleep 5
  done
  die "$output"
}

grant() {
  with_new_account gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
    --project="$project" --member="serviceAccount:$1" --role="$2"
}
log "Access to the bucket"
grant "$publisher" roles/storage.objectAdmin
grant "$reader" roles/storage.objectViewer
# TechDocs reads the bucket's metadata to check its connection.
grant "$publisher" roles/storage.legacyBucketReader
grant "$reader" roles/storage.legacyBucketReader

log "Sign-in from GitHub Actions"
if ! exists gcloud iam workload-identity-pools describe "$pool" --location=global; then
  gcloud iam workload-identity-pools create "$pool" --project="$project" \
    --location=global --display-name="GitHub Actions"
fi
if ! exists gcloud iam workload-identity-pools providers describe "$provider" \
  --workload-identity-pool="$pool" --location=global; then
  gcloud iam workload-identity-pools providers create-oidc "$provider" \
    --project="$project" --location=global --workload-identity-pool="$pool" \
    --display-name="GitHub Actions" \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
    --attribute-condition="assertion.repository_owner_id == '$github_owner_id' && assertion.ref == 'refs/heads/main'"
fi

pool_name="$(gcloud iam workload-identity-pools describe "$pool" \
  --project="$project" --location=global --format='value(name)')"

for i in ${repos[@]+"${!repos[@]}"}; do
  log "Letting ${repos[$i]} publish"
  with_new_account gcloud iam service-accounts add-iam-policy-binding "$publisher" \
    --project="$project" --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/$pool_name/attribute.repository_id/${repo_ids[$i]}"
done

cat <<END

Done. .github/workflows/techdocs-publish.yml needs these values:

  workload_identity_provider: $pool_name/providers/$provider
  service_account: $publisher
  bucket: $bucket

If Backstage has no key for the bucket yet, create one in the folder that the
production stack runs from. It is a secret: don't commit or share it.

  gcloud iam service-accounts keys create deploy/local/techdocs-reader.json \\
    --project=$project --iam-account=$reader
END
