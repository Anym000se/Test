const http = require('http');
const express = require('express');
const cors = require('cors');
const path = require('path');
const { setupWS } = require('./ws');

const app = express();
const server = http.createServer(app);

setupWS(server);

app.use(cors());
app.use(express.json());

// Serve dashboard and widget static files
app.use('/dashboard', express.static(path.join(__dirname, '../dashboard')));
app.use('/widget', express.static(path.join(__dirname, '../widget')));

// API routes
const waitlistRouter = require('./routes/waitlist');
const tasksRouter = require('./routes/tasks');
const dashboardRouter = require('./routes/dashboard');
const integrationsRouter = require('./routes/integrations');

app.use('/api/waitlist', waitlistRouter);
app.use('/api/waitlist/:publicKey/tasks', tasksRouter);
app.use('/api/waitlist/:publicKey/dashboard', dashboardRouter);
app.use('/api/waitlist/:publicKey/integrations', integrationsRouter);

app.get('/health', (_, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Waitlisted server running on http://localhost:${PORT}`);
  console.log(`Dashboard: http://localhost:${PORT}/dashboard`);
  console.log(`Widget:    http://localhost:${PORT}/widget/waitlisted.js`);
});
