-- Only sums by day. Nothing here belongs to one installation: no id, no address, no single report is kept.

-- Installations that were active: kind is d (that day), w (that week, by its Monday) or m (that month, by its first day).
CREATE TABLE active (day TEXT NOT NULL, kind TEXT NOT NULL, dim TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (kind, dim, day, key)) WITHOUT ROWID;
-- How many of the active ones of a day were first active `age` days before it (0: new that day).
CREATE TABLE ages (day TEXT NOT NULL, age INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, age)) WITHOUT ROWID;
-- What the models were sent and wrote back. `input` counts everything sent, `cached` the part of it read from the
-- provider's cache. `cost` is in dollars at list prices; `unpriced` the tokens of models with no known price.
CREATE TABLE tokens (day TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, maker TEXT NOT NULL,
 input INTEGER NOT NULL, cached INTEGER NOT NULL, written INTEGER NOT NULL, output INTEGER NOT NULL, requests INTEGER NOT NULL,
 cost REAL NOT NULL, unpriced INTEGER NOT NULL, PRIMARY KEY (day, provider, model)) WITHOUT ROWID;
-- Requests by the hour, UTC.
CREATE TABLE hours (day TEXT NOT NULL, hour INTEGER NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY (day, hour)) WITHOUT ROWID;
-- The random numbers of the reports taken lately, so one sent twice counts once. They say nothing of the sender and go after three days.
CREATE TABLE batches (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;
-- Links for providers: the hash of each link's secret, whom it is for and which maker's models it shows.
CREATE TABLE shares (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, maker TEXT NOT NULL, created INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
