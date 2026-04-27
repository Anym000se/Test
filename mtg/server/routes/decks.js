const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

function parseCard(c) {
  return {
    ...c,
    colors:         JSON.parse(c.colors),
    color_identity: JSON.parse(c.color_identity),
    legalities:     JSON.parse(c.legalities),
    foil:           !!c.foil,
  };
}

router.get('/', (req, res) => {
  const decks = db.prepare('SELECT * FROM mtg_decks ORDER BY created_at DESC').all();
  res.json(decks.map(d => {
    const { total } = db.prepare(
      'SELECT SUM(quantity) as total FROM mtg_deck_cards WHERE deck_id = ?'
    ).get(d.id);
    const commander = db.prepare(`
      SELECT c.name, c.image_uri, c.color_identity FROM mtg_deck_cards dc
      JOIN mtg_cards c ON c.id = dc.card_id
      WHERE dc.deck_id = ? AND dc.is_commander = 1 LIMIT 1
    `).get(d.id);
    return {
      ...d,
      card_count: total ?? 0,
      commander: commander
        ? { ...commander, color_identity: JSON.parse(commander.color_identity) }
        : null,
    };
  }));
});

router.post('/', (req, res) => {
  const { name, format = 'commander', description = '' } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = uuidv4();
  db.prepare('INSERT INTO mtg_decks (id, name, format, description) VALUES (?,?,?,?)').run(id, name, format, description);
  res.status(201).json(db.prepare('SELECT * FROM mtg_decks WHERE id = ?').get(id));
});

router.get('/:id', (req, res) => {
  const deck = db.prepare('SELECT * FROM mtg_decks WHERE id = ?').get(req.params.id);
  if (!deck) return res.status(404).json({ error: 'Deck not found' });

  const cards = db.prepare(`
    SELECT dc.id as deck_card_id, dc.quantity as deck_quantity, dc.is_commander, c.*
    FROM mtg_deck_cards dc
    JOIN mtg_cards c ON c.id = dc.card_id
    WHERE dc.deck_id = ?
    ORDER BY dc.is_commander DESC, c.cmc ASC, c.name ASC
  `).all(req.params.id);

  res.json({ ...deck, cards: cards.map(parseCard) });
});

router.post('/:id/cards', (req, res) => {
  const { card_id, quantity = 1, is_commander = false } = req.body;
  if (!db.prepare('SELECT id FROM mtg_decks WHERE id = ?').get(req.params.id))
    return res.status(404).json({ error: 'Deck not found' });
  if (!db.prepare('SELECT id FROM mtg_cards WHERE id = ?').get(card_id))
    return res.status(404).json({ error: 'Card not found in inventory' });

  const existing = db.prepare(
    'SELECT id FROM mtg_deck_cards WHERE deck_id = ? AND card_id = ?'
  ).get(req.params.id, card_id);

  if (existing) {
    db.prepare('UPDATE mtg_deck_cards SET quantity = quantity + ? WHERE id = ?').run(quantity, existing.id);
  } else {
    db.prepare(
      'INSERT INTO mtg_deck_cards (id, deck_id, card_id, quantity, is_commander) VALUES (?,?,?,?,?)'
    ).run(uuidv4(), req.params.id, card_id, quantity, is_commander ? 1 : 0);
  }
  res.json({ ok: true });
});

router.patch('/:id/cards/:cardId', (req, res) => {
  const { quantity, is_commander } = req.body;
  db.prepare(`
    UPDATE mtg_deck_cards
    SET quantity     = COALESCE(?, quantity),
        is_commander = COALESCE(?, is_commander)
    WHERE deck_id = ? AND card_id = ?
  `).run(
    quantity ?? null,
    is_commander != null ? (is_commander ? 1 : 0) : null,
    req.params.id, req.params.cardId
  );
  res.json({ ok: true });
});

router.delete('/:id/cards/:cardId', (req, res) => {
  db.prepare('DELETE FROM mtg_deck_cards WHERE deck_id = ? AND card_id = ?')
    .run(req.params.id, req.params.cardId);
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM mtg_deck_cards WHERE deck_id = ?').run(req.params.id);
  db.prepare('DELETE FROM mtg_decks WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
