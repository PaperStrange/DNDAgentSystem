# Durable server operations

Use Node **22.13 or newer**, a persistent **local** volume, and one server process per data directory. Browser delivery is the supported reconstruction target. SQLite provides durability for the existing prototype rules, not a rules migration.

```sh
npm ci
DND_DATA_DIR=/path/to/persistent-data DND_OFFLINE=1 npm start
```

`adventures.sqlite` holds account password hashes, character records, active rooms, session tokens, hidden objectives, logs, RNG state and command receipts. It is private server data; never place it under `public/`. The database uses WAL and `synchronous=FULL`. Do not copy just the main database while the service is running. Keep the volume and backups private.

On first use, valid `accounts.json` and `characters.json` files are copied to `legacy-archive/` and imported transactionally. Runtime JSON is no longer tracked by Git. Existing local originals are left in place and are not reread once their SQLite documents exist. Unreadable or corrupt legacy JSON blocks startup instead of resetting data. Imported characters retain prototype semantics. The browser preserves old unscoped local records as an exportable archive and does not assign them to whichever account logs in next.

## Transactions and recovery

Mutating commands and timer actions share a serialized commit queue. Because the existing engine has one global RNG, the initial implementation serializes across rooms as well as within each room. Model-only evaluation/background requests run outside that queue. Rules commands must not await provider or filesystem I/O inside the queue.

Room/character changes, RNG and the request receipt commit together before success acknowledgements and snapshots are sent. If a durable mutation fails, the server closes connections and stops; restarting loads the last committed state. A matching retry uses the saved receipt. Reusing an ID for a different payload is rejected. This avoids continuing from an in-memory state that differs from disk.

After a process restart, games wait without timers until a participant reconnects. Their turn resources, entity positions, objectives and RNG sequence are restored; reconnect then reconstructs timers. Password login resumes the account's existing room and rotates its token. Active/finished saved adventures are not removed by the old six-hour idle sweep. During normal operation the existing behavior of disconnected-player turn advancement remains; this is not a general pause-when-offline feature.

The current save stores active rooms. Explicitly leaving/closing/resetting a room still follows its existing lifecycle. End-of-adventure text logs are exported separately; a permanent, cross-device chronicle library is M3 work. Keep backups before releases, migrations or maintenance.

## Backup and restore

Create a consistent backup while the service runs:

```sh
node tools/storage-backup.mjs backup --data-dir /path/to/persistent-data --output /path/to/backups/adventure-2026-12-02.sqlite
```

Existing outputs are refused unless `--overwrite` is explicitly supplied. Backups include committed WAL contents.

To restore, stop the server, then run:

```sh
node tools/storage-backup.mjs restore --data-dir /path/to/persistent-data --input /path/to/backups/adventure-2026-12-02.sqlite
```

Restore validates integrity, schema and JSON before replacing data. It takes `server.lock`, refuses a live server PID, and preserves the previous main database and sidecars under a dated recovery prefix returned as `previousBackup`. Restart with the same data directory and verify login, private objectives and room continuation. The included tests exercise a fresh restore and a WAL-containing prior database. Arrange backup scheduling and off-volume retention in the deployment platform; this repository does not silently schedule either.

## Protocol version 1

```json
{"t":"game:endturn","protocolVersion":1,"requestId":"client-generated-unique-id"}
```

Replies include `s:ack` with `requestId`, `ok`, `code` and `stateVersion`; snapshots include `protocolVersion` and `stateVersion`. Optional `expectedStateVersion` gives optimistic concurrency checking. The version is global to this single-server world. Receipts are keyed by persistent player ID and request ID. Clients resend pending commands after reconnect only to the same player identity and server. Private snapshots remain viewer-specific.

Unversioned legacy commands remain accepted during migration; they have no exactly-once retry guarantee without a request ID. Presentation-only requests (`game:eval`, `room:bg-random`, `game:log-export`) do not persist receipts or advance the world version. Unknown versions, malformed coordinates/types and excessive payloads return explicit errors. Current caps are 128 KiB per frame, 64 queued messages per socket and 128 queued durable operations; auth and model work have separate limits.

## Model limits

Optional `config.llm` fields and defaults:

```json
{
  "maxConcurrent": 2,
  "maxQueued": 16,
  "maxInputTokens": 16384,
  "maxOutputTokens": 2048,
  "maxResponseBytes": 131072,
  "maxTimeoutMs": 60000
}
```

The input limit conservatively counts UTF-8 bytes plus framing; it is not a tokenizer or billing estimate. Output includes provider `max_tokens` and independent local response bounds. `chat` accepts `signal` and `maxTokens`; `getLlmUsage()` exposes aggregate process-local counters without retaining prompts or credentials. Counters reset on restart; durable per-campaign billing and spend quotas remain future work. Failed, cancelled, malformed, oversized, timed-out and overloaded requests fall back without granting rewards or changing goal predicates.
