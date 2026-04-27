const http = require('http');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const { setupWS } = require('./ws');
const { cdnWidget } = require('./middleware/cdn');

const app = express();
const server = http.createServer(app);

setupWS(server);

app.use(cors());
app.use(compression());

// Stripe webhook needs raw body — mount before express.json()
const billingRouter = require('./routes/billing');
app.use('/api/billing', billingRouter);

app.use(express.json());

// Landing page
app.use('/', express.static(path.join(__dirname, '../landing'), { index: 'index.html' }));

// Dashboard
app.use('/dashboard', express.static(path.join(__dirname, '../dashboard')));

// Billing success page
app.use('/billing', express.static(path.join(__dirname, '../billing')));

// Widget JS — CDN-aware (versioned + unversioned)
const widgetDir = path.join(__dirname, '../widget');
app.use('/widget', cdnWidget(widgetDir));
app.use('/widget', express.static(widgetDir));

// API routes
const waitlistRouter = require('./routes/waitlist');
const tasksRouter = require('./routes/tasks');
const dashboardRouter = require('./routes/dashboard');
const integrationsRouter = require('./routes/integrations');
const mtgRouter = require('./routes/mtg');

app.use('/api/waitlist', waitlistRouter);
app.use('/api/waitlist/:publicKey/tasks', tasksRouter);
app.use('/api/waitlist/:publicKey/dashboard', dashboardRouter);
app.use('/api/waitlist/:publicKey/integrations', integrationsRouter);
app.use('/api/mtg', mtgRouter);

// MTG inventory app
app.use('/mtg', express.static(path.join(__dirname, '../mtg')));

app.get('/health', (_, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Waitlisted server running on http://localhost:${PORT}`);
  console.log(`Landing:   http://localhost:${PORT}/`);
  console.log(`Dashboard: http://localhost:${PORT}/dashboard`);
  console.log(`Widget:    http://localhost:${PORT}/widget/waitlisted.js`);
  console.log(`Widget CDN path example: http://localhost:${PORT}/widget/v1/waitlisted.js`);
  console.log(`MTG Inventory:  http://localhost:${PORT}/mtg`);
});
