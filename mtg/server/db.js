const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

const db = new Database(path.join(dataDir, 'mtg.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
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
