const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

// ── Scryfall helpers ──────────────────────────────────────────────────────────

async function scryfallGet(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'MTGInventoryApp/1.0', 'Accept': 'application/json' },
  });
  if (!res.ok) throw new Error(`Scryfall ${res.status}: ${await res.text()}`);
  return res.json();
}

function extractCardData(sc) {
  const face = sc.card_faces?.[0] ?? sc;
  return {
    scryfall_id:      sc.id,
    name:             sc.name,
    set_code:         sc.set,
    set_name:         sc.set_name,
    collector_number: sc.collector_number,
    mana_cost:        face.mana_cost ?? sc.mana_cost ?? '',
    cmc:              sc.cmc ?? 0,
    type_line:        face.type_line ?? sc.type_line ?? '',
    oracle_text:      face.oracle_text ?? sc.oracle_text ?? '',
    colors:           JSON.stringify(sc.colors ?? face.colors ?? []),
    color_identity:   JSON.stringify(sc.color_identity ?? []),
    rarity:           sc.rarity,
    image_uri:        face.image_uris?.normal ?? sc.image_uris?.normal ?? null,
    legalities:       JSON.stringify(sc.legalities ?? {}),
  };
}

function parseCard(c) {
  return {
    ...c,
    colors:         JSON.parse(c.colors),
    color_identity: JSON.parse(c.color_identity),
    legalities:     JSON.parse(c.legalities),
    foil:           !!c.foil,
  };
}

// ── Inventory ─────────────────────────────────────────────────────────────────

router.get('/', (req, res) => {
  const { q, format } = req.query;
  let sql = 'SELECT * FROM mtg_cards';
  const params = [];
  const where = [];

  if (q) {
    where.push('name LIKE ?');
    params.push(`%${q}%`);
  }
  if (format && format !== 'all') {
    where.push(`json_extract(legalities, '$.' || ?) = 'legal'`);
    params.push(format);
  }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY name ASC';

  res.json(db.prepare(sql).all(...params).map(parseCard));
});

router.post('/', async (req, res) => {
  try {
    const { scryfall_id, name, quantity = 1, condition = 'NM', foil = false } = req.body;
    if (!scryfall_id && !name) return res.status(400).json({ error: 'scryfall_id or name required' });

    const sc = scryfall_id
      ? await scryfallGet(`https://api.scryfall.com/cards/${scryfall_id}`)
      : await scryfallGet(`https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`);

    const data = extractCardData(sc);

    const existing = db.prepare('SELECT * FROM mtg_cards WHERE scryfall_id = ?').get(data.scryfall_id);
    if (existing) {
      db.prepare('UPDATE mtg_cards SET quantity = quantity + ? WHERE id = ?').run(quantity, existing.id);
      return res.json(parseCard(db.prepare('SELECT * FROM mtg_cards WHERE id = ?').get(existing.id)));
    }

    const id = uuidv4();
    db.prepare(`
      INSERT INTO mtg_cards
        (id, scryfall_id, name, set_code, set_name, collector_number,
         mana_cost, cmc, type_line, oracle_text, colors, color_identity,
         rarity, image_uri, legalities, quantity, condition, foil)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, data.scryfall_id, data.name, data.set_code, data.set_name,
      data.collector_number, data.mana_cost, data.cmc, data.type_line,
      data.oracle_text, data.colors, data.color_identity, data.rarity,
      data.image_uri, data.legalities, quantity, condition, foil ? 1 : 0
    );

    res.status(201).json(parseCard(db.prepare('SELECT * FROM mtg_cards WHERE id = ?').get(id)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', (req, res) => {
  const { quantity, condition, foil } = req.body;
  if (!db.prepare('SELECT id FROM mtg_cards WHERE id = ?').get(req.params.id))
    return res.status(404).json({ error: 'Card not found' });

  db.prepare(`
    UPDATE mtg_cards
    SET quantity  = COALESCE(?, quantity),
        condition = COALESCE(?, condition),
        foil      = COALESCE(?, foil)
    WHERE id = ?
  `).run(quantity ?? null, condition ?? null, foil != null ? (foil ? 1 : 0) : null, req.params.id);

  res.json(parseCard(db.prepare('SELECT * FROM mtg_cards WHERE id = ?').get(req.params.id)));
});

router.delete('/:id', (req, res) => {
  if (!db.prepare('SELECT id FROM mtg_cards WHERE id = ?').get(req.params.id))
    return res.status(404).json({ error: 'Card not found' });
  db.prepare('DELETE FROM mtg_cards WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ── Scryfall proxy ────────────────────────────────────────────────────────────

router.get('/scryfall/autocomplete', async (req, res) => {
  try {
    const data = await scryfallGet(
      `https://api.scryfall.com/cards/autocomplete?q=${encodeURIComponent(req.query.q || '')}`
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/scryfall/named', async (req, res) => {
  try {
    const data = await scryfallGet(
      `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(req.query.q || '')}`
    );
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

module.exports = router;
