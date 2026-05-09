# Drive Web

A small self-hosted web file manager for the Seagate20TB external drive on the mini PC.

## Mini PC Deployment

- Source path: `/home/davis/drive-web`
- Service: `drive-web.service`
- Drive mount: `/mnt/seagate20tb`
- Internal port: `8730`
- Direct Tailscale URL: `http://100.96.182.111:8730`
- Tailscale Serve URL: `https://davis-mini-pc-1.tail59b3f5.ts.net/`

Useful commands on the mini:

```bash
systemctl status drive-web.service
systemctl restart drive-web.service
journalctl -u drive-web.service -f
```

The runtime config and generated auth secret live on the mini under:

```bash
/home/davis/.config/drive-web/config.json
```
