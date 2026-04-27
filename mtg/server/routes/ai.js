const express = require('express');
const router = express.Router();
const Anthropic = require('@anthropic-ai/sdk');
const db = require('../db');

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const FORMAT_RULES = {
  commander:      '100-card singleton deck, one legendary creature or planeswalker as commander, 40 starting life, all cards must match commander colour identity, multiplayer focused',
  standard:       '60-card minimum, up to 4 copies per card, rotating format with recent sets only',
  pioneer:        '60-card minimum, up to 4 copies, non-rotating from 2012 (Return to Ravnica) onward',
  modern:         '60-card minimum, up to 4 copies, non-rotating from 8th Edition / Mirrodin (2003) onward',
  legacy:         '60-card minimum, up to 4 copies, nearly all sets legal with a short banned list',
  vintage:        '60-card minimum, most powerful format — some cards restricted to 1 copy',
  pauper:         '60-card minimum, commons only across all editions',
  brawl:          '60-card commander variant using the Standard card pool',
  historic_brawl: '100-card commander variant on MTG Arena with historic card pool',
  draft:          'Limited format: build a 40-card deck from booster packs during a draft',
  sealed:         'Limited format: build a 40-card deck from 6 booster packs',
};

function parseCard(c) {
  return {
    ...c,
    colors:         JSON.parse(c.colors),
    color_identity: JSON.parse(c.color_identity),
    legalities:     JSON.parse(c.legalities),
  };
}

router.post('/strategy', async (req, res) => {
  try {
    if (!process.env.ANTHROPIC_API_KEY)
      return res.status(400).json({ error: 'ANTHROPIC_API_KEY is not configured' });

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

    if (cards.length === 0)
      return res.status(400).json({ error: 'No cards to analyse' });

    const cardList = cards
      .map(c => `- ${c.name} (x${deck_id ? c.deck_quantity : c.quantity}): ${c.type_line} | CMC ${c.cmc} | ${c.oracle_text?.replace(/\n/g, ' ') ?? ''}`)
      .join('\n');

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
3. Highlight the most powerful card combinations and explain why they work
4. Consider the format rules and restrictions carefully
5. Give specific, actionable advice — name actual cards when explaining synergies

Respond using these exact markdown sections:
## Strategy Overview
## Key Themes & Synergies
## Powerful Combinations
## Deck Building Recommendations
## Cards to Look For`,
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
      analysis:   message.content[0].text,
      format,
      card_count: cards.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
