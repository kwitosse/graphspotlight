# Private VPS preview

The preview builds the current `main` from GraphSpotlight. The site contains browsable
source and raw documentation. HTTPS Basic Auth applies to the entire virtual host.

## Deploy manually

Use the operator machine with authenticated `gh`, Node.js 22.13+, and the pnpm version
in `package.json`. Supply the assigned HTTPS preview origin and the pinned SSH alias from
the operator's private configuration. Replace the example values below in your shell.
Run the commands from a trusted `main` checkout and pick the full SHA you intend to deploy.

```sh
export GRAPHSPOTLIGHT_PREVIEW_ORIGIN='https://preview.example.invalid'
export GRAPHSPOTLIGHT_PREVIEW_SSH_HOST='preview-ssh-alias'
bash deploy/private-preview/run.sh check
bash deploy/private-preview/run.sh deploy <full-main-sha>
```

The helper checks that the HTTPS gate responds with `401`, clones into a private temporary
directory, checks the pinned commit, installs frozen dependencies, and runs `pnpm site:build`
and `pnpm site:check`. It rechecks remote `main` and the gate before sending the archive.
The receiver verifies SHA-256 and the revision, enforces 200 MiB unpacked and 10,000
archive entries, then atomically replaces the active release pointer.

Afterward, open the preview in a browser and enter the private preview credentials.
Confirm the landing graph, docs, gallery, raw React guide and `/revision.txt`.
Use the private preview credentials issued to the operator.

## VPS files and rollback

- The preview-only service account owns `/srv/graphspotlight-preview`. Its active pointer
  is `current`. The account has a `nologin` shell.
- `/etc/docker/containers/graphspotlight-preview` holds the Compose and nginx configs,
  a root-managed `.env` with the local image ID and preview UID/GID, and the bcrypt or
  SHA-512-crypt password hash file. The hash file is owned by root and readable by the
  preview group. Generate and transfer it independently of Git.
- Install `receive.py` root-owned and executable as
  `/usr/local/libexec/graphspotlight-preview-receive`. The existing operator runs it over
  pinned SSH as the preview account. The receiver retains up to five deployed releases.
- Use the existing Traefik network and ACME resolver. Start or change only the
  `graphspotlight-preview` Compose project. Test nginx with `nginx -t` before replacing
  its container. Confirm TLS, the anonymous challenge, and an authenticated empty
  release before the first upload.

The receiver prints the previous release name. To back out a deployment, check the
active revision, then use the previous name from the receipt. Use `empty` to return
the first deployment to an authenticated empty site.

```sh
ssh -o StrictHostKeyChecking=yes "$GRAPHSPOTLIGHT_PREVIEW_SSH_HOST" \
  'sudo -n -u graphspotlight-preview /usr/local/libexec/graphspotlight-preview-receive rollback <previous-release>'
bash deploy/private-preview/run.sh check
```

The operator runs the build and deploy using the configured GitHub and SSH access.
