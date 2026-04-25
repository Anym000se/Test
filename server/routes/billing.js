const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const router = express.Router();

const stripe = process.env.STRIPE_SECRET_KEY
  ? require('stripe')(process.env.STRIPE_SECRET_KEY)
  : null;

const PLANS = {
  free: {
    name: 'Free',
    price: 0,
    maxWaitlists: 1,
    maxSubscribers: 500,
    integrations: false,
  },
  pro: {
    name: 'Pro',
    price: 2900,
    stripePriceId: process.env.STRIPE_PRICE_PRO,
    maxWaitlists: 5,
    maxSubscribers: Infinity,
    integrations: true,
  },
  growth: {
    name: 'Growth',
    price: 7900,
    stripePriceId: process.env.STRIPE_PRICE_GROWTH,
    maxWaitlists: Infinity,
    maxSubscribers: Infinity,
    integrations: true,
  },
};

// ── Free-tier registration (no payment) ────────────────────────────────────
router.post('/register', (req, res) => {
  const { email, waitlist_name } = req.body;
  if (!email || !waitlist_name) {
    return res.status(400).json({ error: 'email and waitlist_name are required' });
  }

  let customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(email.toLowerCase());

  if (!customer) {
    const id = uuidv4();
    db.prepare(
      'INSERT INTO customers (id, email, plan) VALUES (?, ?, ?)'
    ).run(id, email.toLowerCase(), 'free');
    customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  }

  // Check waitlist limit for free plan
  const plan = PLANS[customer.plan] || PLANS.free;
  const existingCount = db.prepare(
    'SELECT COUNT(*) as c FROM waitlists WHERE customer_id = ?'
  ).get(customer.id).c;

  if (existingCount >= plan.maxWaitlists) {
    return res.status(403).json({
      error: `Your ${customer.plan} plan allows ${plan.maxWaitlists} waitlist(s). Upgrade to create more.`,
      upgrade_required: true,
    });
  }

  const wl = createWaitlist(customer.id, waitlist_name);
  res.json({ public_key: wl.public_key, secret_key: wl.secret_key, plan: customer.plan });
});

// ── Stripe checkout session ────────────────────────────────────────────────
router.post('/checkout', async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Stripe is not configured' });

  const { email, plan, waitlist_name } = req.body;
  if (!email || !plan || !waitlist_name) {
    return res.status(400).json({ error: 'email, plan, and waitlist_name are required' });
  }
  if (!PLANS[plan] || plan === 'free') {
    return res.status(400).json({ error: 'Invalid plan' });
  }

  const priceId = PLANS[plan].stripePriceId;
  if (!priceId) return res.status(503).json({ error: 'Stripe price ID not configured for this plan' });

  const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { email: email.toLowerCase(), plan, waitlist_name },
      success_url: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/#pricing`,
    });

    res.json({ url: session.url });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Stripe webhook ─────────────────────────────────────────────────────────
router.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  if (!stripe) return res.status(503).send('Stripe not configured');

  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send(`Webhook error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const { email, plan, waitlist_name } = session.metadata;

    let customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
    if (!customer) {
      const id = uuidv4();
      db.prepare(
        'INSERT INTO customers (id, email, stripe_customer_id, stripe_subscription_id, plan) VALUES (?, ?, ?, ?, ?)'
      ).run(id, email, session.customer, session.subscription, plan);
    } else {
      db.prepare(
        'UPDATE customers SET stripe_customer_id = ?, stripe_subscription_id = ?, plan = ? WHERE id = ?'
      ).run(session.customer, session.subscription, plan, customer.id);
    }

    customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
    createWaitlist(customer.id, waitlist_name);
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object;
    db.prepare(
      'UPDATE customers SET plan = ? WHERE stripe_subscription_id = ?'
    ).run('free', sub.id);
  }

  res.json({ received: true });
});

// ── Session lookup (success page) ─────────────────────────────────────────
router.get('/session/:sessionId', async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Stripe not configured' });

  try {
    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId);
    const email = session.metadata?.email;
    if (!email) return res.status(404).json({ error: 'Session not found' });

    const customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const waitlist = db.prepare(
      'SELECT public_key, secret_key, name FROM waitlists WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1'
    ).get(customer.id);

    res.json({ plan: customer.plan, waitlist });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Plan info (public) ─────────────────────────────────────────────────────
router.get('/plans', (_, res) => {
  res.json(
    Object.entries(PLANS).map(([id, p]) => ({
      id,
      name: p.name,
      price: p.price,
      maxWaitlists: p.maxWaitlists === Infinity ? null : p.maxWaitlists,
      maxSubscribers: p.maxSubscribers === Infinity ? null : p.maxSubscribers,
      integrations: p.integrations,
    }))
  );
});

// ── Helper ─────────────────────────────────────────────────────────────────
function createWaitlist(customerId, name) {
  const id = uuidv4();
  const public_key = 'pk_' + Math.random().toString(36).substring(2, 18).toUpperCase();
  const secret_key = 'sk_' + Math.random().toString(36).substring(2, 34).toUpperCase();
  db.prepare(
    'INSERT INTO waitlists (id, name, public_key, secret_key, customer_id) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name, public_key, secret_key, customerId);
  return db.prepare('SELECT * FROM waitlists WHERE id = ?').get(id);
}

module.exports = router;
