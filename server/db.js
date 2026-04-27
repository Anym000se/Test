const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

const db = new Database(path.join(dataDir, 'waitlisted.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id                     TEXT PRIMARY KEY,
    email                  TEXT UNIQUE NOT NULL,
    stripe_customer_id     TEXT,
    stripe_subscription_id TEXT,
    plan                   TEXT NOT NULL DEFAULT 'free',
    created_at             INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS waitlists (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    public_key  TEXT UNIQUE NOT NULL,
    secret_key  TEXT UNIQUE NOT NULL,
    customer_id TEXT,
    settings    TEXT NOT NULL DEFAULT '{}',
    created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (customer_id) REFERENCES customers(id)
  );

  CREATE TABLE IF NOT EXISTS subscribers (
    id            TEXT PRIMARY KEY,
    waitlist_id   TEXT NOT NULL,
    email         TEXT NOT NULL,
    name          TEXT,
    referral_code TEXT UNIQUE NOT NULL,
    referred_by   TEXT,
    position      INTEGER NOT NULL,
    points        INTEGER NOT NULL DEFAULT 0,
    created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (waitlist_id) REFERENCES waitlists(id),
    UNIQUE(waitlist_id, email)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id          TEXT PRIMARY KEY,
    waitlist_id TEXT NOT NULL,
    type        TEXT NOT NULL,
    label       TEXT NOT NULL,
    config      TEXT NOT NULL DEFAULT '{}',
    points      INTEGER NOT NULL DEFAULT 10,
    active      INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (waitlist_id) REFERENCES waitlists(id)
  );

  CREATE TABLE IF NOT EXISTS task_completions (
    id            TEXT PRIMARY KEY,
    subscriber_id TEXT NOT NULL,
    task_id       TEXT NOT NULL,
    completed_at  INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (subscriber_id) REFERENCES subscribers(id),
    FOREIGN KEY (task_id) REFERENCES tasks(id),
    UNIQUE(subscriber_id, task_id)
  );

  CREATE TABLE IF NOT EXISTS integrations (
    id          TEXT PRIMARY KEY,
    waitlist_id TEXT NOT NULL,
    provider    TEXT NOT NULL,
    config      TEXT NOT NULL DEFAULT '{}',
    active      INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (waitlist_id) REFERENCES waitlists(id),
    UNIQUE(waitlist_id, provider)
  );

  CREATE TABLE IF NOT EXISTS mtg_cards (
    id               TEXT PRIMARY KEY,
    scryfall_id      TEXT NOT NULL UNIQUE,
    name             TEXT NOT NULL,
    set_code         TEXT,
    set_name         TEXT,
    collector_number TEXT,
    mana_cost        TEXT DEFAULT '',
    cmc              REAL DEFAULT 0,
    type_line        TEXT DEFAULT '',
    oracle_text      TEXT DEFAULT '',
    colors           TEXT DEFAULT '[]',
    color_identity   TEXT DEFAULT '[]',
    rarity           TEXT,
    image_uri        TEXT,
    legalities       TEXT DEFAULT '{}',
    quantity         INTEGER NOT NULL DEFAULT 1,
    condition        TEXT NOT NULL DEFAULT 'NM',
    foil             INTEGER NOT NULL DEFAULT 0,
    created_at       INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS mtg_decks (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    format      TEXT NOT NULL DEFAULT 'commander',
    description TEXT DEFAULT '',
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS mtg_deck_cards (
    id           TEXT PRIMARY KEY,
    deck_id      TEXT NOT NULL,
    card_id      TEXT NOT NULL,
    quantity     INTEGER NOT NULL DEFAULT 1,
    is_commander INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (deck_id) REFERENCES mtg_decks(id),
    FOREIGN KEY (card_id) REFERENCES mtg_cards(id),
    UNIQUE(deck_id, card_id)
  );
`);

module.exports = db;
