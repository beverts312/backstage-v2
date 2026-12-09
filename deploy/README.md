# Deploying on a free GCP e2-micro

This runs Backstage, Postgres and a Cloudflare Tunnel on one
[Always Free](https://cloud.google.com/free/docs/free-cloud-features#compute)
Compute Engine VM. It is slow, but it costs nothing.

- **Image:** `.github/workflows/image.yml` builds the backend image on every
  push to `main` and pushes it to `ghcr.io/beverts312/backstage-v2`. The VM is
  too small to build the app, so it only pulls the image.
- **HTTPS:** Cloudflare Tunnel connects outbound from the VM, so no firewall
  ports are opened.

## 1. One-time setup outside the VM

1. **Image:** push to `main` (or run the _Image_ workflow by hand). If the
   package is private, either make it public under the repo's Packages page, or
   run `docker login ghcr.io` on the VM with a token that has `read:packages`.
2. **Cloudflare Tunnel:** in Cloudflare Zero Trust, go to _Networks > Tunnels_
   and create a tunnel. Add a public hostname, e.g. `backstage.example.com`,
   with service `http://backstage:7007`. Copy the tunnel token.
3. **Google OAuth client:** add `https://backstage.example.com` as an
   authorized JavaScript origin and
   `https://backstage.example.com/api/auth/google/handler/frame` as an
   authorized redirect URI.

## 2. Create the VM

The free tier covers one e2-micro in `us-west1`, `us-central1` or `us-east1`,
with up to 30 GB of **standard** persistent disk.

```bash
gcloud compute instances create backstage \
  --machine-type=e2-micro \
  --zone=us-central1-a \
  --image-family=debian-12 --image-project=debian-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-standard
```

## 3. Prepare the VM

```bash
gcloud compute ssh backstage --zone=us-central1-a
```

On the VM:

```bash
# Docker with the compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER" && newgrp docker

# 2 GB swap: 1 GB RAM is not enough for Backstage and Postgres on its own
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

mkdir -p ~/backstage && cd ~/backstage
curl -fsSLO https://raw.githubusercontent.com/beverts312/backstage-v2/main/deploy/docker-compose.prod.yml
curl -fsSL -o .env https://raw.githubusercontent.com/beverts312/backstage-v2/main/deploy/.env.example
nano .env   # fill in every value
```

If the repo is private, copy the two files over with `gcloud compute scp`
instead of `curl`.

## 4. Run

```bash
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml logs -f backstage
```

The first start takes a few minutes while the database migrations run. Then
open `BACKSTAGE_BASE_URL`.

## Updating

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

## Troubleshooting

- **Out of memory or very slow:** check `docker stats` and `free -h`. Make
  sure swap is on. You can lower `--max-old-space-size` in
  `docker-compose.prod.yml`, or disable plugins you don't use.
- **Sign-in fails:** `BACKSTAGE_BASE_URL` must exactly match the tunnel
  hostname and the Google OAuth origin, with no trailing slash.
