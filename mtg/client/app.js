/* ── State ───────────────────────────────────────────────────────────────── */
const state = {
  view: 'inventory',
  cards: [],
  decks: [],
  currentDeckId: null,
  currentDeckCards: [],
  previewCard: null,
  addTargetCardId: null,
};

/* ── API ─────────────────────────────────────────────────────────────────── */
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* ── Navigation ──────────────────────────────────────────────────────────── */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    switchView(view);
  });
});

function switchView(view) {
  state.view = view;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach(s => {
    s.hidden = s.id !== `view-${view}`;
    s.classList.toggle('active', s.id === `view-${view}`);
  });
  if (view === 'inventory') loadInventory();
  if (view === 'decks')     loadDecks();
  if (view === 'ai')        populateAiDeckSource();
}

/* ── Inventory ───────────────────────────────────────────────────────────── */
async function loadInventory() {
  const q      = document.getElementById('inventory-search').value;
  const format = document.getElementById('format-filter').value;
  const params = new URLSearchParams();
  if (q)               params.set('q', q);
  if (format !== 'all') params.set('format', format);
  state.cards = await api('GET', '/cards?' + params);
  renderInventory();
}

function renderInventory() {
  const grid  = document.getElementById('card-grid');
  const empty = document.getElementById('inventory-empty');
  const stats = document.getElementById('inventory-stats');

  if (state.cards.length === 0) {
    grid.innerHTML = '';
    empty.hidden = false;
    stats.innerHTML = '';
    return;
  }
  empty.hidden = true;

  const total  = state.cards.reduce((s, c) => s + c.quantity, 0);
  const unique = state.cards.length;
  stats.innerHTML = `<span>${unique}</span> unique cards &nbsp;·&nbsp; <span>${total}</span> total copies`;

  grid.innerHTML = state.cards.map(card => cardHTML(card)).join('');
  grid.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', e => {
      e.stopPropagation();
      const { action, id } = el.dataset;
      if (action === 'inc')       updateQty(id, 1);
      if (action === 'dec')       updateQty(id, -1);
      if (action === 'remove')    removeCard(id);
      if (action === 'add-deck')  openAddToDeckModal(id, el.dataset.name);
    });
  });
}

function cardHTML(card) {
  const rarity  = card.rarity;
  const rareBadge = (rarity === 'mythic' || rarity === 'rare')
    ? `<span class="badge badge-rarity-${rarity}">${rarity[0].toUpperCase()}</span>` : '';
  const foilBadge = card.foil ? `<span class="badge badge-foil">✦ Foil</span>` : '';
  const pips = (card.color_identity.length ? card.color_identity : ['C'])
    .map(c => `<span class="color-pip pip-${c}" title="${colorName(c)}"></span>`).join('');
  const img = card.image_uri
    ? `<img class="card-img" src="${card.image_uri}" alt="${esc(card.name)}" loading="lazy" />`
    : `<div class="card-img-placeholder">${esc(card.name)}</div>`;

  return `
    <div class="card-item">
      <div class="card-img-wrap">
        ${img}
        <div class="card-badges">
          <span class="badge badge-qty">×${card.quantity}</span>
          ${rareBadge}${foilBadge}
        </div>
      </div>
      <div class="card-info">
        <div class="card-name">${esc(card.name)}</div>
        <div class="card-type">${esc(card.type_line)}</div>
        <div class="card-set">${esc(card.set_name ?? '')}</div>
        <div class="card-color-pips">${pips}</div>
      </div>
      <div class="card-actions">
        <button class="btn btn-ghost" data-action="dec"      data-id="${card.id}" title="Remove one">−</button>
        <button class="btn btn-ghost" data-action="inc"      data-id="${card.id}" title="Add one">+</button>
        <button class="btn btn-ghost" data-action="add-deck" data-id="${card.id}" data-name="${esc(card.name)}" title="Add to deck">🃏</button>
        <button class="btn btn-danger" data-action="remove"  data-id="${card.id}" title="Remove all">✕</button>
      </div>
    </div>`;
}

async function updateQty(id, delta) {
  const card = state.cards.find(c => c.id === id);
  if (!card) return;
  const newQty = card.quantity + delta;
  if (newQty <= 0) return removeCard(id);
  await api('PATCH', `/cards/${id}`, { quantity: newQty });
  loadInventory();
}

async function removeCard(id) {
  if (!confirm('Remove this card from your inventory?')) return;
  await api('DELETE', `/cards/${id}`);
  loadInventory();
}

/* ── Add card modal ──────────────────────────────────────────────────────── */
const addCardModal    = document.getElementById('add-card-modal');
const cardSearchInput = document.getElementById('card-search-input');
const autocompleteList = document.getElementById('autocomplete-list');
const cardPreview     = document.getElementById('card-preview');

document.getElementById('add-card-btn').addEventListener('click', () => {
  cardPreview.hidden = true;
  cardSearchInput.value = '';
  autocompleteList.hidden = true;
  addCardModal.showModal();
  cardSearchInput.focus();
});
document.getElementById('modal-close-btn').addEventListener('click', () => addCardModal.close());

let autocompleteTimer;
cardSearchInput.addEventListener('input', () => {
  clearTimeout(autocompleteTimer);
  const q = cardSearchInput.value.trim();
  if (q.length < 2) { autocompleteList.hidden = true; return; }
  autocompleteTimer = setTimeout(() => fetchAutocomplete(q), 250);
});

async function fetchAutocomplete(q) {
  try {
    const data = await api('GET', `/cards/scryfall/autocomplete?q=${encodeURIComponent(q)}`);
    const names = data.data?.slice(0, 8) ?? [];
    if (!names.length) { autocompleteList.hidden = true; return; }
    autocompleteList.innerHTML = names.map(n =>
      `<li data-name="${esc(n)}">${esc(n)}</li>`
    ).join('');
    autocompleteList.hidden = false;
    autocompleteList.querySelectorAll('li').forEach(li => {
      li.addEventListener('click', () => {
        cardSearchInput.value = li.dataset.name;
        autocompleteList.hidden = true;
        fetchCardPreview(li.dataset.name);
      });
    });
  } catch { /* ignore */ }
}

async function fetchCardPreview(name) {
  cardPreview.hidden = true;
  state.previewCard = null;
  try {
    const card = await api('GET', `/cards/scryfall/named?q=${encodeURIComponent(name)}`);
    state.previewCard = card;
    const face = card.card_faces?.[0] ?? card;
    document.getElementById('preview-img').src   = face.image_uris?.normal ?? card.image_uris?.normal ?? '';
    document.getElementById('preview-name').textContent = card.name;
    document.getElementById('preview-type').textContent = face.type_line ?? card.type_line ?? '';
    document.getElementById('preview-text').textContent = face.oracle_text ?? card.oracle_text ?? '';
    document.getElementById('preview-meta').textContent =
      `${card.set_name} · ${card.rarity} · CMC ${card.cmc}`;
    cardPreview.hidden = false;
  } catch (err) {
    cardPreview.hidden = true;
    alert('Card not found: ' + err.message);
  }
}

document.getElementById('confirm-add-btn').addEventListener('click', async () => {
  if (!state.previewCard) return;
  const quantity  = parseInt(document.getElementById('add-quantity').value, 10) || 1;
  const condition = document.getElementById('add-condition').value;
  const foil      = document.getElementById('add-foil').checked;
  try {
    await api('POST', '/cards', { scryfall_id: state.previewCard.id, quantity, condition, foil });
    addCardModal.close();
    loadInventory();
  } catch (err) {
    alert('Failed to add card: ' + err.message);
  }
});

/* ── Inventory search/filter live ────────────────────────────────────────── */
let filterTimer;
document.getElementById('inventory-search').addEventListener('input', () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(loadInventory, 300);
});
document.getElementById('format-filter').addEventListener('change', loadInventory);

/* ── Decks ───────────────────────────────────────────────────────────────── */
async function loadDecks() {
  state.decks = await api('GET', '/decks');
  renderDecks();
  if (state.currentDeckId) loadDeckDetail(state.currentDeckId);
}

function renderDecks() {
  const list  = document.getElementById('deck-list');
  const empty = document.getElementById('decks-empty');
  if (!state.decks.length) { list.innerHTML = ''; empty.hidden = false; return; }
  empty.hidden = true;
  list.innerHTML = state.decks.map(d => `
    <div class="deck-item ${d.id === state.currentDeckId ? 'active' : ''}" data-id="${d.id}">
      <div class="deck-item-name">${esc(d.name)}</div>
      <div class="deck-item-meta">${d.card_count} cards</div>
      <span class="deck-item-format">${formatLabel(d.format)}</span>
    </div>`
  ).join('');
  list.querySelectorAll('.deck-item').forEach(el => {
    el.addEventListener('click', () => {
      state.currentDeckId = el.dataset.id;
      renderDecks();
      loadDeckDetail(el.dataset.id);
    });
  });
}

async function loadDeckDetail(deckId) {
  const deck  = await api('GET', `/decks/${deckId}`);
  state.currentDeckCards = deck.cards;
  renderDeckDetail(deck);
}

function renderDeckDetail(deck) {
  const el = document.getElementById('deck-detail');
  const commander = deck.cards.find(c => c.is_commander);
  const nonCommander = deck.cards.filter(c => !c.is_commander);
  const totalCount = deck.cards.reduce((s, c) => s + c.deck_quantity, 0);

  const commanderBanner = commander ? `
    <div class="commander-banner">
      <img class="commander-img" src="${commander.image_uri || ''}" alt="${esc(commander.name)}" />
      <div>
        <div class="commander-label">Commander</div>
        <div class="commander-name">${esc(commander.name)}</div>
      </div>
      <div style="margin-left:auto">
        <button class="btn btn-ghost btn-sm" data-remove-commander="${commander.id}">Remove</button>
      </div>
    </div>` : '';

  const cardRows = nonCommander.map(c => `
    <div class="deck-card-row">
      <span class="deck-card-qty">${c.deck_quantity}×</span>
      <span class="deck-card-name">${esc(c.name)}</span>
      <span class="deck-card-type">${esc(c.type_line)}</span>
      <span class="deck-card-remove" data-remove-card="${c.id}" title="Remove">✕</span>
    </div>`
  ).join('');

  el.innerHTML = `
    <div class="deck-detail-header">
      <div>
        <div class="deck-detail-title">${esc(deck.name)}</div>
        <div class="deck-detail-format">${formatLabel(deck.format)}</div>
      </div>
      <div class="deck-detail-actions">
        <button class="btn btn-ghost btn-sm" id="deck-add-cards-btn">+ Add Cards</button>
        <button class="btn btn-danger btn-sm" id="deck-delete-btn">Delete Deck</button>
      </div>
    </div>
    ${commanderBanner}
    <div class="deck-card-list">${cardRows}</div>
    <div class="deck-card-count">${totalCount} card${totalCount !== 1 ? 's' : ''}</div>`;

  el.querySelector('#deck-add-cards-btn')?.addEventListener('click', () => {
    switchView('inventory');
    document.getElementById('inventory-search').value = '';
    loadInventory();
  });
  el.querySelector('#deck-delete-btn')?.addEventListener('click', async () => {
    if (!confirm(`Delete deck "${deck.name}"?`)) return;
    await api('DELETE', `/decks/${deck.id}`);
    state.currentDeckId = null;
    loadDecks();
    document.getElementById('deck-detail').innerHTML = '<div class="deck-detail-empty"><p>Select a deck to view its cards.</p></div>';
  });
  el.querySelectorAll('[data-remove-card]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api('DELETE', `/decks/${deck.id}/cards/${btn.dataset.removeCard}`);
      loadDeckDetail(deck.id);
      loadDecks();
    });
  });
  el.querySelectorAll('[data-remove-commander]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api('DELETE', `/decks/${deck.id}/cards/${btn.dataset.removeCommander}`);
      loadDeckDetail(deck.id);
      loadDecks();
    });
  });
}

/* ── Create deck modal ───────────────────────────────────────────────────── */
const createDeckModal = document.getElementById('create-deck-modal');
document.getElementById('create-deck-btn').addEventListener('click', () => {
  document.getElementById('deck-name-input').value = '';
  createDeckModal.showModal();
});
document.getElementById('deck-modal-close-btn').addEventListener('click', () => createDeckModal.close());
document.getElementById('confirm-create-deck-btn').addEventListener('click', async () => {
  const name   = document.getElementById('deck-name-input').value.trim();
  const format = document.getElementById('deck-format-select').value;
  if (!name) return;
  await api('POST', '/decks', { name, format });
  createDeckModal.close();
  loadDecks();
});

/* ── Add to deck modal ───────────────────────────────────────────────────── */
const addToDeckModal = document.getElementById('add-to-deck-modal');
document.getElementById('add-to-deck-close-btn').addEventListener('click', () => addToDeckModal.close());

async function openAddToDeckModal(cardId, cardName) {
  state.addTargetCardId = cardId;
  document.getElementById('add-to-deck-title').textContent = `Add "${cardName}" to Deck`;

  if (!state.decks.length) state.decks = await api('GET', '/decks');

  const list = document.getElementById('deck-pick-list');
  if (!state.decks.length) {
    list.innerHTML = '<p style="color:var(--text-muted);padding:12px">No decks yet. Create one first.</p>';
  } else {
    list.innerHTML = state.decks.map(d => `
      <div class="deck-pick-item" data-deck-id="${d.id}" data-deck-format="${d.format}">
        <div>
          <div class="deck-pick-name">${esc(d.name)}</div>
          <div class="deck-pick-meta">${formatLabel(d.format)} · ${d.card_count} cards</div>
        </div>
        <span class="btn btn-ghost btn-sm">Add</span>
      </div>`
    ).join('');

    list.querySelectorAll('.deck-pick-item').forEach(item => {
      item.addEventListener('click', async () => {
        const card = state.cards.find(c => c.id === state.addTargetCardId);
        const isCommanderFormat = item.dataset.deckFormat === 'commander' || item.dataset.deckFormat === 'brawl' || item.dataset.deckFormat === 'historic_brawl';
        const isLegendary = card?.type_line?.includes('Legendary') &&
          (card?.type_line?.includes('Creature') || card?.type_line?.includes('Planeswalker'));
        const setAsCommander = isCommanderFormat && isLegendary &&
          confirm(`Set "${card.name}" as the commander for this deck?`);

        await api('POST', `/decks/${item.dataset.deckId}/cards`, {
          card_id: state.addTargetCardId,
          quantity: 1,
          is_commander: setAsCommander,
        });
        addToDeckModal.close();
        if (state.currentDeckId === item.dataset.deckId) loadDeckDetail(state.currentDeckId);
        loadDecks();
      });
    });
  }
  addToDeckModal.showModal();
}

/* ── AI Strategy ─────────────────────────────────────────────────────────── */
async function populateAiDeckSource() {
  if (!state.decks.length) state.decks = await api('GET', '/decks');
  const sel = document.getElementById('ai-source');
  const existing = sel.value;
  sel.innerHTML = '<option value="">My full inventory</option>' +
    state.decks.map(d => `<option value="${d.id}">${esc(d.name)} (${formatLabel(d.format)})</option>`).join('');
  if (existing) sel.value = existing;
}

document.getElementById('ai-analyse-btn').addEventListener('click', async () => {
  const format  = document.getElementById('ai-format').value;
  const deckId  = document.getElementById('ai-source').value || null;
  const errEl   = document.getElementById('ai-error');
  const loading = document.getElementById('ai-loading');
  const result  = document.getElementById('ai-result');

  errEl.hidden = true;
  result.hidden = true;
  loading.hidden = false;
  document.getElementById('ai-analyse-btn').disabled = true;

  try {
    const data = await api('POST', '/ai/strategy', { format, deck_id: deckId });
    document.getElementById('ai-result-meta').textContent =
      `Format: ${formatLabel(format)} · ${data.card_count} cards analysed`;
    document.getElementById('ai-result-body').innerHTML = renderMarkdown(data.analysis);
    result.hidden = false;
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  } finally {
    loading.hidden = true;
    document.getElementById('ai-analyse-btn').disabled = false;
  }
});

document.getElementById('ai-clear-btn').addEventListener('click', () => {
  document.getElementById('ai-result').hidden = true;
});

/* ── Simple markdown renderer ────────────────────────────────────────────── */
function renderMarkdown(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/^(?!<[hup]|<\/[hup])(.+)$/gm, '$1')
    .replace(/^<\/p><p>$/, '')
    .trim();
}

/* ── Helpers ─────────────────────────────────────────────────────────────── */
function esc(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function colorName(c) {
  return { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' }[c] ?? c;
}

function formatLabel(f) {
  return {
    commander:     'Commander',
    standard:      'Standard',
    pioneer:       'Pioneer',
    modern:        'Modern',
    legacy:        'Legacy',
    vintage:       'Vintage',
    pauper:        'Pauper',
    brawl:         'Brawl',
    historic_brawl:'Historic Brawl',
    draft:         'Draft',
    sealed:        'Sealed',
  }[f] ?? f;
}

/* ── Init ────────────────────────────────────────────────────────────────── */
loadInventory();
