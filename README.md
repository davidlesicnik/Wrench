# Wrench

Wrench opens directly to the garage of one LubeLogger instance. Docker Compose configures the upstream address and API key. Select a vehicle to view its expenses or add a fuel, service, repair, upgrade or tax entry. The container reads and writes through LubeLogger using the configured key.

## Run with Docker Compose

Copy `.env.example` to `.env` and set these values.

| Setting | Value |
| --- | --- |
| `LUBELOGGER_URL` | LubeLogger base URL reachable from the container, including any path prefix. |
| `LUBELOGGER_API_KEY` | Key with vehicle read access and the permissions needed for the writes you use. |
| `WRENCH_PUBLIC_URL` | External HTTPS origin of Wrench, such as `https://wrench.example.org`. |
| `AUTHELIA_URL` | HTTPS origin of the Authelia portal, such as `https://login.example.org`. |
| `AUTHELIA_GROUP` | Authelia group allowed to use the garage, such as `admins`. |

### Authelia SSO

1. Configure an Authelia session cookie domain that covers both origins, such as `example.org`. Set an access policy requiring authentication for the Wrench hostname and put the intended users in `AUTHELIA_GROUP`.
2. Route the Wrench hostname over HTTPS to `127.0.0.1:4180` on the Compose host. Preserve the browser’s `Cookie` and `Origin` headers and allow Wrench’s `Set-Cookie` response header through.
3. Ensure the container can reach `AUTHELIA_URL/api/authz/auth-request` over trusted HTTPS. Wrench uses this endpoint to check the session and group on every page, asset, and API request. This integration uses the Authelia session cookie and requires no OIDC client.
4. Run `docker compose config --quiet` and `docker compose up --build -d`. Open the configured Wrench URL in a private window. It should redirect to Authelia and open the garage after an allowed user signs in.

An anonymous request to `/api/vehicles` should return `401`. A signed-in user outside the allowed group should receive `403`. If Wrench returns `503`, check the configured portal URL and connectivity from the container. The LubeLogger key stays server-side, and all allowed users share its garage permissions.

Run `docker compose up -d` after changing the settings. Use `docker compose down` to stop Wrench.

## Local development

With Node 22.12+ and the LubeLogger URL and key set in `.env`, run `npm ci` and `npm run dev`. Open [the local dev server](http://127.0.0.1:5173). Vite provides hot reload. The dev server binds to loopback, skips Authelia, and uses the configured garage for reads and writes. Local development needs only the two LubeLogger settings from the table.

## Maintenance

Open a vehicle and select **Maintenance**. An Editor key can create and update reminders and record services. Permanent removal requires delete permission. If LubeLogger uses a decimal comma, set `LUBELOGGER_DECIMAL_SEPARATOR=,` for linked service costs.

Opening or reloading Wrench requires an online SSO check. Keep an authenticated vehicle page open to work with its cached reminders while offline. Edits, reschedules, removals, and linked services can then be saved offline. Reopen Wrench when connected to sync pending work. Creating a new reminder requires a connection.

[Garage contract](docs/garage-contract.md) · [Migration plan](docs/superpowers/plans/2026-11-29-wrench-pwa.md)
