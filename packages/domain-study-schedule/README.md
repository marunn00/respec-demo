# @respec/domain-study-schedule

Deterministic study-schedule feature pack (`pack.id = domain-study-schedule`). All time math is plain code; times are minutes since midnight in Asia/Seoul (UTC+9, no DST). Weekdays are 0 = Sunday .. 6 = Saturday.

## Goodnotes verification

- Goodnotes Auto Backup supports **Google Drive, Dropbox, OneDrive and WebDAV only** (NOT iCloud Drive). The watcher therefore watches the desktop-synced folder of one of those services.
- `snapshotPdf(bytes)` hashes each page's content stream and annotations with sha256. Only `{mtimeMs, pageCount, pageHashes[]}` is stored; PDF contents stay local.
- `diffSnapshots(prev, next)` returns changed pages and the minutes window between the two modification times.
- iPad Shortcuts webhook: `POST {event: session_start|session_end, app, ts}` with `Authorization: Bearer <shared secret>`. Stale timestamps (default >5 min skew) are rejected; start/end are paired into a session; 10+ minutes counts as proof; duplicate events are ignored.
