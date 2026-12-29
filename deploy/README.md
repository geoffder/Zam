# The site at chat.shakeandwake.xyz

Pushing to `shared-emoji-room` updates the site by itself:

1. GitHub (`.github/workflows/web-build.yml`) checks, tests and builds the push and puts the
   result in the `web-build` pre-release. If anything fails, nothing is published.
2. The server looks there every 3 minutes (`zam-update.timer`) and installs a new build.

The server's files, copied from this folder by hand:

| Here                              | On the server                    |
| --------------------------------- | -------------------------------- |
| `zam-update`                      | `/usr/local/sbin/zam-update`     |
| `zam-update.service`, `.timer`    | `/etc/systemd/system/`           |
| `nginx-site`                      | `/etc/nginx/sites-available/zam` |
| `config.json` (`SELF_HOSTING.md`) | `/etc/zam/config.json`           |

The certificate came from
`certbot certonly --nginx -d chat.shakeandwake.xyz --deploy-hook "systemctl reload nginx"` and renews
by itself.

`/srv/zam` holds the last three versions in `releases/`, `current` pointing at the live one, and
`assets/` with the hashed files of older versions that open pages may still ask for. It belongs to
the user `zam-deploy`, which can write nowhere else.

```bash
systemctl status zam-update.timer      # is it on
journalctl -u zam-update -n 50         # what it did
sudo systemctl start zam-update        # look for a build right now

# go back to an older version, and stay there
ls -t /srv/zam/releases
sudo touch /srv/zam/hold
sudo ln -sfn releases/<version> /srv/zam/current
# follow new builds again
sudo rm /srv/zam/hold
```
