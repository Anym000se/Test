const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

app.use(cors());
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, '../client')));

// API routes
const cardsRouter = require('./routes/cards');
const decksRouter = require('./routes/decks');
const aiRouter    = require('./routes/ai');

app.use('/api/cards',  cardsRouter);
app.use('/api/decks',  decksRouter);
app.use('/api/ai',     aiRouter);

app.get('/health', (_, res) => res.json({ ok: true }));

// Fallback to index.html for SPA
app.get('*', (_, res) => res.sendFile(path.join(__dirname, '../client/index.html')));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`MTG Inventory running on http://localhost:${PORT}`);
});
