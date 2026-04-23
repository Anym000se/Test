const express = require('express');
const db = require('../db');

const router = express.Router({ mergeParams: true });

function authWaitlist(publicKey, secretKey) {
  return db.prepare(
    'SELECT * FROM waitlists WHERE public_key = ? AND secret_key = ?'
  ).get(publicKey, secretKey);
}

// Dashboard overview
router.get('/', (req, res) => {
  const { secret_key } = req.query;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const total = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ?'
  ).get(wl.id).c;

  const today = Math.floor(Date.now() / 1000) - 86400;
  const todayCount = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ? AND created_at >= ?'
  ).get(wl.id, today).c;

  const thisWeek = Math.floor(Date.now() / 1000) - 86400 * 7;
  const weekCount = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ? AND created_at >= ?'
  ).get(wl.id, thisWeek).c;

  const referralLeaders = db.prepare(`
    SELECT s.email, s.name, s.referral_code, s.points, s.position,
      COUNT(r.id) as referral_count
    FROM subscribers s
    LEFT JOIN subscribers r ON r.referred_by = s.referral_code AND r.waitlist_id = s.waitlist_id
    WHERE s.waitlist_id = ?
    GROUP BY s.id
    ORDER BY referral_count DESC, s.points DESC
    LIMIT 10
  `).all(wl.id);

  const taskStats = db.prepare(`
    SELECT t.label, t.type, t.points, COUNT(tc.id) as completions
    FROM tasks t
    LEFT JOIN task_completions tc ON tc.task_id = t.id
    WHERE t.waitlist_id = ?
    GROUP BY t.id
    ORDER BY completions DESC
  `).all(wl.id);

  res.json({
    name: wl.name,
    public_key: wl.public_key,
    stats: { total, today: todayCount, this_week: weekCount },
    referral_leaders: referralLeaders,
    task_stats: taskStats,
    settings: JSON.parse(wl.settings),
  });
});

// List subscribers (paginated)
router.get('/subscribers', (req, res) => {
  const { secret_key, page = 1, limit = 50, search = '' } = req.query;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const offset = (parseInt(page) - 1) * parseInt(limit);
  const like = `%${search}%`;

  const subscribers = db.prepare(`
    SELECT s.*,
      COUNT(r.id) as referral_count,
      (SELECT COUNT(*) FROM task_completions tc WHERE tc.subscriber_id = s.id) as tasks_completed
    FROM subscribers s
    LEFT JOIN subscribers r ON r.referred_by = s.referral_code AND r.waitlist_id = s.waitlist_id
    WHERE s.waitlist_id = ? AND (s.email LIKE ? OR COALESCE(s.name, '') LIKE ?)
    GROUP BY s.id
    ORDER BY s.position ASC
    LIMIT ? OFFSET ?
  `).all(wl.id, like, like, parseInt(limit), offset);

  const total = db.prepare(
    'SELECT COUNT(*) as c FROM subscribers WHERE waitlist_id = ? AND (email LIKE ? OR COALESCE(name, \'\') LIKE ?)'
  ).get(wl.id, like, like).c;

  res.json({ subscribers, total, page: parseInt(page), limit: parseInt(limit) });
});

// Export CSV
router.get('/export', (req, res) => {
  const { secret_key } = req.query;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const subscribers = db.prepare(`
    SELECT s.position, s.email, s.name, s.referral_code, s.points,
      COUNT(r.id) as referrals,
      datetime(s.created_at, 'unixepoch') as joined_at
    FROM subscribers s
    LEFT JOIN subscribers r ON r.referred_by = s.referral_code AND r.waitlist_id = s.waitlist_id
    WHERE s.waitlist_id = ?
    GROUP BY s.id
    ORDER BY s.position ASC
  `).all(wl.id);

  const header = 'Position,Email,Name,Referral Code,Points,Referrals,Joined At\n';
  const rows = subscribers.map(s =>
    [s.position, s.email, s.name || '', s.referral_code, s.points, s.referrals, s.joined_at]
      .map(v => `"${String(v).replace(/"/g, '""')}"`)
      .join(',')
  ).join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="waitlist-${wl.id}.csv"`);
  res.send(header + rows);
});

// Update settings
router.patch('/settings', (req, res) => {
  const { secret_key, settings } = req.body;
  const wl = authWaitlist(req.params.publicKey, secret_key);
  if (!wl) return res.status(403).json({ error: 'Invalid secret_key' });

  const current = JSON.parse(wl.settings);
  const updated = { ...current, ...settings };
  db.prepare('UPDATE waitlists SET settings = ? WHERE id = ?').run(JSON.stringify(updated), wl.id);

  res.json({ settings: updated });
});

module.exports = router;
