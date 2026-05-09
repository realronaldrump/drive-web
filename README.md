# Big Beautiful Drive

A small self-hosted web file manager for the external drive on the mini PC.

## Mini PC Deployment

- Source path: `/home/davis/drive-web`
- Service: `drive-web.service`
- Drive mount: `/mnt/seagate20tb`
- Internal port: `8730`
- Direct Tailscale URL: `http://100.96.182.111:8730`
- Tailscale Serve URL: `https://davis-mini-pc-1.tail59b3f5.ts.net/`
- Access control: Tailscale only. The app does not add its own username/password prompt, so keep port `8730` restricted to the tailnet or Tailscale Serve.

Useful commands on the mini:

```bash
systemctl status drive-web.service
systemctl restart drive-web.service
journalctl -u drive-web.service -f
```
