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

## Push notifications

`zam-push` is [Sygnal](https://github.com/element-hq/sygnal). When a message arrives, Synapse posts the
room and event ids to it (never the text), and it passes them on, encrypted for the one browser they are
meant for, to that browser's push service (Apple, Google, Mozilla or Microsoft). Zam then fetches the
message itself. nginx lets only this server post to it. It needs about 70 MB of memory.

| Here                             | On the server                          |
| -------------------------------- | -------------------------------------- |
| `push/sygnal.yaml`               | `/etc/zam-push/sygnal.yaml`            |
| `push/zam-push.service`          | `/etc/systemd/system/zam-push.service` |
| `push/requirements.txt`          | installed in `/opt/venvs/zam-push`     |
| nowhere: it is the site's secret | `/etc/zam-push/vapid_private_key.pem`  |

- Its public key is `webpush_vapid_public_key` in `config.json`. With a new key every device has to
  register again, which happens the next time Zam is opened there.
- Sygnal 0.17.0 sends nothing with `pywebpush` 2.5 or Twisted 26, so those two are held back.

```bash
journalctl -u zam-push -n 50
systemctl status zam-push
```
