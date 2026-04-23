const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router({ mergeParams: true });

const PROVIDERS = ['mailchimp', 'convertkit', 'airtable', 'notion'];

function authWaitlist(publicKey, secretKey) {
  return db.prepare(
    'SELECT * FROM waitlists WHERE public_key = ? AND secret_key = ?'
  ).get(publicKey, secretKey);
}

// List integrations
router.get('/', (req, res) => {
  const { secret_key } = req.query;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const integrations = db.prepare(
    'SELECT id, provider, active FROM integrations WHERE waitlist_id = ?'
  ).all(wl.id);

  res.json(integrations);
});

// Upsert an integration
router.put('/:provider', (req, res) => {
  const { secret_key, config } = req.body;
  const { provider } = req.params;

  if (!PROVIDERS.includes(provider)) {
    return res.status(400).json({ error: `provider must be one of: ${PROVIDERS.join(', ')}` });
  }

  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const existing = db.prepare(
    'SELECT id FROM integrations WHERE waitlist_id = ? AND provider = ?'
  ).get(wl.id, provider);

  if (existing) {
    db.prepare(
      'UPDATE integrations SET config = ?, active = 1 WHERE id = ?'
    ).run(JSON.stringify(config || {}), existing.id);
  } else {
    db.prepare(
      'INSERT INTO integrations (id, waitlist_id, provider, config) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), wl.id, provider, JSON.stringify(config || {}));
  }

  res.json({ provider, active: true });
});

// Disable an integration
router.delete('/:provider', (req, res) => {
  const { secret_key } = req.body;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  db.prepare(
    'UPDATE integrations SET active = 0 WHERE waitlist_id = ? AND provider = ?'
  ).run(wl.id, req.params.provider);

  res.json({ success: true });
});

module.exports = router;
