const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const Anthropic = require('@anthropic-ai/sdk');

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const FORMAT_RULES = {
  commander:     '100-card singleton deck, one legendary creature or planeswalker as commander, 40 starting life, all cards must match commander color identity, multiplayer focused',
  standard:      '60-card minimum, up to 4 copies per card, rotating format with recent sets only',
  pioneer:       '60-card minimum, up to 4 copies, non-rotating from 2012 (Return to Ravnica) onward',
  modern:        '60-card minimum, up to 4 copies, non-rotating from 8th Edition / Mirrodin (2003) onward',
  legacy:        '60-card minimum, up to 4 copies, nearly all sets legal with a short banned list',
  vintage:       '60-card minimum, most powerful format — some cards restricted to 1 copy',
  pauper:        '60-card minimum, commons only across all editions',
  brawl:         '60-card commander variant using the Standard card pool',
  historic_brawl:'100-card commander variant on MTG Arena with historic card pool',
  draft:         'Limited format: build a 40-card deck from booster packs during a draft',
  sealed:        'Limited format: build a 40-card deck from 6 booster packs',
};

// ── Scryfall helpers ──────────────────────────────────────────────────────────

async function scryfallGet(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'MTGInventoryApp/1.0', 'Accept': 'application/json' },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Scryfall ${res.status}: ${body}`);
  }
  return res.json();
}

function extractCardData(sc) {
  // Double-faced cards have image_uris on each face, not the root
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

router.get('/cards', (req, res) => {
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

router.post('/cards', async (req, res) => {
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

router.patch('/cards/:id', (req, res) => {
  const { quantity, condition, foil } = req.body;
  const card = db.prepare('SELECT * FROM mtg_cards WHERE id = ?').get(req.params.id);
  if (!card) return res.status(404).json({ error: 'Card not found' });

  db.prepare(`
    UPDATE mtg_cards
    SET quantity  = COALESCE(?, quantity),
        condition = COALESCE(?, condition),
        foil      = COALESCE(?, foil)
    WHERE id = ?
  `).run(quantity ?? null, condition ?? null, foil != null ? (foil ? 1 : 0) : null, req.params.id);

  res.json(parseCard(db.prepare('SELECT * FROM mtg_cards WHERE id = ?').get(req.params.id)));
});

router.delete('/cards/:id', (req, res) => {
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

// ── Decks ─────────────────────────────────────────────────────────────────────

router.get('/decks', (req, res) => {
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

router.post('/decks', (req, res) => {
  const { name, format = 'commander', description = '' } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = uuidv4();
  db.prepare('INSERT INTO mtg_decks (id, name, format, description) VALUES (?,?,?,?)').run(id, name, format, description);
  res.status(201).json(db.prepare('SELECT * FROM mtg_decks WHERE id = ?').get(id));
});

router.get('/decks/:id', (req, res) => {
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

router.post('/decks/:id/cards', (req, res) => {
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

router.patch('/decks/:id/cards/:cardId', (req, res) => {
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

router.delete('/decks/:id/cards/:cardId', (req, res) => {
  db.prepare('DELETE FROM mtg_deck_cards WHERE deck_id = ? AND card_id = ?')
    .run(req.params.id, req.params.cardId);
  res.json({ ok: true });
});

router.delete('/decks/:id', (req, res) => {
  db.prepare('DELETE FROM mtg_deck_cards WHERE deck_id = ?').run(req.params.id);
  db.prepare('DELETE FROM mtg_decks WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ── AI Strategy ───────────────────────────────────────────────────────────────

router.post('/ai/strategy', async (req, res) => {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(400).json({ error: 'ANTHROPIC_API_KEY not configured' });
    }

    const { format = 'commander', deck_id } = req.body;

    let cards, commander = null;

    if (deck_id) {
      const rows = db.prepare(`
        SELECT dc.is_commander, dc.quantity as deck_quantity, c.*
        FROM mtg_deck_cards dc JOIN mtg_cards c ON c.id = dc.card_id
        WHERE dc.deck_id = ?
      `).all(deck_id);
      cards = rows.map(parseCard);
      commander = cards.find(c => c.is_commander);
    } else {
      cards = db.prepare('SELECT * FROM mtg_cards').all().map(parseCard);
    }

    if (cards.length === 0) return res.status(400).json({ error: 'No cards to analyse' });

    const cardList = cards.map(c =>
      `- ${c.name} (x${deck_id ? c.deck_quantity : c.quantity}): ${c.type_line} | CMC ${c.cmc} | ${c.oracle_text?.replace(/\n/g, ' ') ?? ''}`
    ).join('\n');

    const commanderSection = commander
      ? `\n**Commander:** ${commander.name} (${commander.type_line})\n${commander.oracle_text?.replace(/\n/g, ' ')}\n`
      : '';

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: [
        {
          type: 'text',
          text: `You are an expert Magic: The Gathering strategist with deep knowledge of all formats, card synergies, archetypes, and both competitive and casual play. You help players understand their collection and build effective, fun strategies.

When analysing a collection or deck:
1. Identify the strongest themes and synergies present in the cards
2. Suggest concrete deck strategies or archetypes that match the collection
3. Highlight the most powerful card combinations and why they work
4. Consider the format rules and restrictions carefully
5. Give specific, actionable advice — not generic tips

Respond using these exact markdown sections:
## Strategy Overview
## Key Themes & Synergies
## Powerful Combinations
## Deck Building Recommendations
## Cards to Look For

Be enthusiastic and specific. Name actual cards when explaining synergies.`,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [
        {
          role: 'user',
          content: `Analyse my Magic: The Gathering ${deck_id ? 'deck' : 'collection'} for the **${format}** format.

**Format rules:** ${FORMAT_RULES[format] ?? format}
${commanderSection}
**My cards (${cards.length} unique):**
${cardList}

Please provide a detailed strategy analysis.`,
        },
      ],
    });

    res.json({
      analysis: message.content[0].text,
      format,
      card_count: cards.length,
      tokens_used: message.usage,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
