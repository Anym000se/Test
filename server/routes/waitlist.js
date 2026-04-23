const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { broadcast } = require('../ws');

const router = express.Router();

function makeCode(len = 8) {
  return Math.random().toString(36).substring(2, 2 + len).toUpperCase();
}

// Create a new waitlist
router.post('/', (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });

  const id = uuidv4();
  const public_key = 'pk_' + makeCode(16);
  const secret_key = 'sk_' + makeCode(32);

  db.prepare(`
    INSERT INTO waitlists (id, name, public_key, secret_key)
    VALUES (?, ?, ?, ?)
  `).run(id, name, public_key, secret_key);

  res.json({ id, name, public_key, secret_key });
});

// Get waitlist public info (for widget bootstrap)
router.get('/:publicKey', (req, res) => {
  const wl = db.prepare(
    'SELECT id, name, settings FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);

  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  const count = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ?'
  ).get(wl.id).c;

  res.json({ id: wl.id, name: wl.name, count, settings: JSON.parse(wl.settings) });
});

// Sign up for a waitlist
router.post('/:publicKey/signup', (req, res) => {
  const { email, name, referred_by } = req.body;
  if (!email) return res.status(400).json({ error: 'email is required' });

  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);
  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  // Check for existing subscriber
  const existing = db.prepare(
    'SELECT * FROM subscribers WHERE waitlist_id = ? AND email = ?'
  ).get(wl.id, email.toLowerCase());

  if (existing) {
    const tasks = db.prepare(
      'SELECT id, type, label, config, points FROM tasks WHERE waitlist_id = ? AND active = 1'
    ).all(wl.id);
    const completions = db.prepare(
      'SELECT task_id FROM task_completions WHERE subscriber_id = ?'
    ).all(existing.id).map(r => r.task_id);
    return res.json({
      ...existing,
      tasks: tasks.map(t => ({ ...t, config: JSON.parse(t.config), completed: completions.includes(t.id) })),
      already_registered: true,
    });
  }

  const position = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ?'
  ).get(wl.id).c + 1;

  const id = uuidv4();
  const referral_code = makeCode(8);

  // Award points to referrer
  let referrer = null;
  if (referred_by) {
    referrer = db.prepare(
      'SELECT * FROM subscribers WHERE referral_code = ? AND waitlist_id = ?'
    ).get(referred_by, wl.id);
    if (referrer) {
      const newPoints = referrer.points + 5;
      const newPosition = Math.max(1, referrer.position - 3);
      db.prepare(
        'UPDATE subscribers SET points = ?, position = ? WHERE id = ?'
      ).run(newPoints, newPosition, referrer.id);
    }
  }

  db.prepare(`
    INSERT INTO subscribers (id, waitlist_id, email, name, referral_code, referred_by, position, points)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, wl.id, email.toLowerCase(), name || null, referral_code, referred_by || null, position);

  const subscriber = db.prepare('SELECT * FROM subscribers WHERE id = ?').get(id);

  const tasks = db.prepare(
    'SELECT id, type, label, config, points FROM tasks WHERE waitlist_id = ? AND active = 1'
  ).all(wl.id);

  const totalCount = position;
  broadcast(wl.id, { type: 'new_signup', count: totalCount });

  // Fire integrations async
  syncIntegrations(wl.id, { email: subscriber.email, name: subscriber.name });

  res.json({
    ...subscriber,
    tasks: tasks.map(t => ({ ...t, config: JSON.parse(t.config), completed: false })),
  });
});

// Get subscriber position (by referral code)
router.get('/:publicKey/position/:referralCode', (req, res) => {
  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);
  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  const sub = db.prepare(
    'SELECT * FROM subscribers WHERE referral_code = ? AND waitlist_id = ?'
  ).get(req.params.referralCode, wl.id);
  if (!sub) return res.status(404).json({ error: 'Subscriber not found' });

  const total = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ?'
  ).get(wl.id).c;

  const tasks = db.prepare(
    'SELECT id, type, label, config, points FROM tasks WHERE waitlist_id = ? AND active = 1'
  ).all(wl.id);
  const completions = db.prepare(
    'SELECT task_id FROM task_completions WHERE subscriber_id = ?'
  ).all(sub.id).map(r => r.task_id);

  res.json({
    ...sub,
    total,
    tasks: tasks.map(t => ({ ...t, config: JSON.parse(t.config), completed: completions.includes(t.id) })),
  });
});

// Get live count (for social proof widget)
router.get('/:publicKey/count', (req, res) => {
  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);
  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  const count = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ?'
  ).get(wl.id).c;

  res.json({ count });
});

function syncIntegrations(waitlistId, subscriber) {
  const integrations = db.prepare(
    'SELECT * FROM integrations WHERE waitlist_id = ? AND active = 1'
  ).all(waitlistId);

  for (const integration of integrations) {
    const config = JSON.parse(integration.config);
    if (integration.provider === 'mailchimp') syncMailchimp(config, subscriber);
    if (integration.provider === 'convertkit') syncConvertKit(config, subscriber);
    if (integration.provider === 'airtable') syncAirtable(config, subscriber);
    if (integration.provider === 'notion') syncNotion(config, subscriber);
  }
}

async function syncMailchimp({ api_key, list_id, dc }, { email, name }) {
  if (!api_key || !list_id || !dc) return;
  const fetch = require('node-fetch');
  const [first_name, ...rest] = (name || '').split(' ');
  try {
    await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${list_id}/members`, {
      method: 'POST',
      headers: {
        Authorization: `apikey ${api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email_address: email,
        status: 'subscribed',
        merge_fields: { FNAME: first_name || '', LNAME: rest.join(' ') },
      }),
    });
  } catch (_) {}
}

async function syncConvertKit({ api_key, form_id }, { email, name }) {
  if (!api_key || !form_id) return;
  const fetch = require('node-fetch');
  try {
    await fetch(`https://api.convertkit.com/v3/forms/${form_id}/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key, email, first_name: name || '' }),
    });
  } catch (_) {}
}

async function syncAirtable({ api_key, base_id, table_name }, { email, name }) {
  if (!api_key || !base_id || !table_name) return;
  const fetch = require('node-fetch');
  try {
    await fetch(`https://api.airtable.com/v0/${base_id}/${encodeURIComponent(table_name)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: { Email: email, Name: name || '' } }),
    });
  } catch (_) {}
}

async function syncNotion({ api_key, database_id }, { email, name }) {
  if (!api_key || !database_id) return;
  const fetch = require('node-fetch');
  try {
    await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${api_key}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28',
      },
      body: JSON.stringify({
        parent: { database_id },
        properties: {
          Email: { title: [{ text: { content: email } }] },
          Name: { rich_text: [{ text: { content: name || '' } }] },
        },
      }),
    });
  } catch (_) {}
}

module.exports = router;
