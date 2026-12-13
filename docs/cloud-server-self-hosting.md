# Self-Hosting `cloud-server` (Portable Bundle + Tailscale)

Waypoint's desktop and web clients are local-first. To sync encrypted workspaces across devices when you're out and about, you can run `cloud-server` on your own hardware (including a **Raspberry Pi 2B**, NAS, or small VPS) as a zero-knowledge sync relay.

## 1. Build the Portable Bundle

From the repository root on your development machine:

```sh
npm run bundle:cloud-server
```

This creates `dist/cloud-server-portable/` containing:
- `server.mjs` — Single-file bundle of `cloud-server` (no `npm install` or `node_modules` required).
- `.env.example` — Environment template.
- `setup.sh` — Generates random secrets into `.env` and creates `./data`.
- `README.md` — Quick-start & `systemd` instructions.

## 2. Copy to Your Server / Raspberry Pi

```sh
scp -r dist/cloud-server-portable pi@raspberrypi.local:~/waypoint-cloud
```

On the Pi (requires **Node.js 20+**):

```sh
cd ~/waypoint-cloud
chmod +x setup.sh
./setup.sh
node server.mjs
```

`setup.sh` prints your generated `CLOUD_SERVER_KEY` and writes `.env` with `CLOUD_SERVER_HOST=127.0.0.1` and `CLOUD_SERVER_PORT=3200`.

## 3. Expose Privately via Tailscale

With `cloud-server` bound to `127.0.0.1:3200`, run:

```sh
tailscale serve --bg http://127.0.0.1:3200
```

This gives you automatic HTTPS + WSS (`https://<machine>.<tailnet>.ts.net`) reachable **only** by devices on your Tailscale network—no router port forwarding required.

## 4. Connect Waypoint

1. Open **Workspace Settings → Zero-Knowledge Sync** in Waypoint.
2. Enter your Tailscale URL (`https://<machine>.<tailnet>.ts.net`), a **Remote Workspace ID**, **Device Name**, and the `CLOUD_SERVER_KEY` from `.env`.
3. Click **Enable Zero-Knowledge Sync** (leave **Encryption Key** blank on your first device to auto-generate a 256-bit key).
4. Copy the generated encryption key and paste it into your other devices when enabling sync for the same **Remote Workspace ID**.
