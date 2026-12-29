# Aliases for running the production stack on this machine. Works in zsh and
# bash, from any directory. Load it in a shell, or from ~/.zshrc, with:
#
#   source <path to this repo>/deploy/.profile

_bs_deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
_bs_compose="docker compose -f '$_bs_deploy_dir/docker-compose.prod.yml' --env-file '$_bs_deploy_dir/.env'"

# Build this checkout and deploy it.
alias bs-deploy="'$_bs_deploy_dir/deploy-local.sh'"
# Recreate the container without a build, e.g. after changing .env or local/.
alias bs-recreate="'$_bs_deploy_dir/deploy-local.sh' --recreate"
# Open a shell in the Backstage container.
alias bs-exec="$_bs_compose exec backstage bash"
# Follow the Backstage logs.
alias bs-logs="$_bs_compose logs -f --tail 100 backstage"

unset _bs_deploy_dir _bs_compose
