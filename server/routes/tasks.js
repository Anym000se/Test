const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router({ mergeParams: true });

const TASK_TYPES = ['twitter_follow', 'discord_join', 'linkedin_share', 'survey'];

// List tasks for a waitlist (public)
router.get('/', (req, res) => {
  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);
  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  const tasks = db.prepare(
    'SELECT id, type, label, config, points FROM tasks WHERE waitlist_id = ? AND active = 1'
  ).all(wl.id);

  res.json(tasks.map(t => ({ ...t, config: JSON.parse(t.config) })));
});

// Complete a task
router.post('/:taskId/complete', (req, res) => {
  const { referral_code, answer } = req.body;
  if (!referral_code) return res.status(400).json({ error: 'referral_code is required' });

  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ?'
  ).get(req.params.publicKey);
  if (!wl) return res.status(404).json({ error: 'Waitlist not found' });

  const sub = db.prepare(
    'SELECT * FROM subscribers WHERE referral_code = ? AND waitlist_id = ?'
  ).get(referral_code, wl.id);
  if (!sub) return res.status(404).json({ error: 'Subscriber not found' });

  const task = db.prepare(
    'SELECT * FROM tasks WHERE id = ? AND waitlist_id = ? AND active = 1'
  ).get(req.params.taskId, wl.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  // Check already completed
  const existing = db.prepare(
    'SELECT id FROM task_completions WHERE subscriber_id = ? AND task_id = ?'
  ).get(sub.id, task.id);
  if (existing) return res.status(409).json({ error: 'Task already completed' });

  // For survey tasks, require an answer
  if (task.type === 'survey' && !answer) {
    return res.status(400).json({ error: 'answer is required for survey tasks' });
  }

  db.prepare(
    'INSERT INTO task_completions (id, subscriber_id, task_id) VALUES (?, ?, ?)'
  ).run(uuidv4(), sub.id, task.id);

  // Award points and boost position
  const boost = Math.floor(task.points / 2);
  const newPoints = sub.points + task.points;
  const newPosition = Math.max(1, sub.position - boost);

  db.prepare(
    'UPDATE subscribers SET points = ?, position = ? WHERE id = ?'
  ).run(newPoints, newPosition, sub.id);

  const updated = db.prepare('SELECT * FROM subscribers WHERE id = ?').get(sub.id);

  res.json({
    success: true,
    points_earned: task.points,
    position_boost: sub.position - newPosition,
    new_position: updated.position,
    total_points: updated.points,
  });
});

// --- Dashboard-only task management (requires secret key) ---

router.post('/manage', (req, res) => {
  const { secret_key, type, label, config, points } = req.body;
  if (!secret_key) return res.status(401).json({ error: 'secret_key required' });
  if (!TASK_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of: ${TASK_TYPES.join(', ')}` });
  }

  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ? AND secret_key = ?'
  ).get(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const id = uuidv4();
  db.prepare(`
    INSERT INTO tasks (id, waitlist_id, type, label, config, points)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, wl.id, type, label, JSON.stringify(config || {}), points || 10);

  res.json({ id, type, label, config: config || {}, points: points || 10 });
});

router.delete('/manage/:taskId', (req, res) => {
  const { secret_key } = req.body;
  if (!secret_key) return res.status(401).json({ error: 'secret_key required' });

  const wl = db.prepare(
    'SELECT id FROM waitlists WHERE public_key = ? AND secret_key = ?'
  ).get(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  db.prepare(
    'UPDATE tasks SET active = 0 WHERE id = ? AND waitlist_id = ?'
  ).run(req.params.taskId, wl.id);

  res.json({ success: true });
});

module.exports = router;
