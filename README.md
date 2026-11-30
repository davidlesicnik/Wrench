# Wrench

Wrench opens directly to the garage of one LubeLogger instance. Docker Compose configures the upstream address and API key. Select a vehicle to view its expenses or add a fuel, service, repair, upgrade or tax entry. The container reads and writes through LubeLogger using the configured key.

## Run with Docker Compose

1. Copy `.env.example` to `.env`.
2. Set `LUBELOGGER_URL` to the base URL reachable from the container, including any path prefix. Set `LUBELOGGER_API_KEY` to a key with vehicle read and expense creation access.
3. Run `docker compose up --build -d` and open [Wrench](http://127.0.0.1:4180).

Run `docker compose up -d` after changing the connection settings. Use `docker compose down` to stop Wrench.

Compose binds to loopback. Everyone with access to Wrench can use the configured key’s garage, expense, and maintenance permissions. Put authentication on your reverse proxy before sharing it outside the host. The API key stays in the container environment.

## Maintenance

Open a vehicle and select **Maintenance**. An Editor key can create and update reminders and record services. Permanent removal requires delete permission. If LubeLogger uses a decimal comma, set `LUBELOGGER_DECIMAL_SEPARATOR=,` for linked service costs.

Use HTTPS for offline use outside localhost. Open the vehicle while connected to cache its reminders. Edits, reschedules, removals, and linked services can then be saved offline. Reopen Wrench when connected to sync pending work. Creating a new reminder requires a connection.

[Garage contract](docs/garage-contract.md) · [Migration plan](docs/superpowers/plans/2026-11-29-wrench-pwa.md)
