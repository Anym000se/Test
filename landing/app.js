'use strict';

// ── Demo widget interaction ────────────────────────────────────────────────
let demoJoined = false;
let demoCount = 2847;

document.getElementById('demo-join-btn').addEventListener('click', () => {
  if (demoJoined) return;
  const email = document.getElementById('demo-email').value.trim();
  const errEl = document.getElementById('demo-error');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errEl.textContent = 'Enter a valid email to see the demo.';
    errEl.classList.remove('hidden');
    return;
  }
  errEl.classList.add('hidden');
  demoJoined = true;
  demoCount++;

  document.getElementById('widget-demo-form').classList.add('hidden');
  const posScreen = document.getElementById('widget-demo-position');
  posScreen.classList.remove('hidden');
  animateCount(document.getElementById('demo-pos-num'), 0, 312, '#', 900);
  document.getElementById('demo-pos-total').textContent = demoCount.toLocaleString();
});

document.getElementById('demo-copy').addEventListener('click', function () {
  this.textContent = 'Copied!';
  setTimeout(() => { this.textContent = 'Copy'; }, 1800);
});

// Fake live counter animation on the social proof bar
const proofEl = document.getElementById('proof-counter');
let proofCount = 2847;
setInterval(() => {
  if (Math.random() > 0.4) {
    proofCount += Math.floor(Math.random() * 3) + 1;
    animateCount(proofEl, proofCount - 2, proofCount, '', 600);
  }
}, 3500);

function animateCount(el, from, to, prefix = '', duration = 900) {
  const start = performance.now();
  function step(now) {
    const p = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    el.textContent = prefix + Math.round(from + (to - from) * ease).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ── Signup modal ──────────────────────────────────────────────────────────
let currentPlan = 'free';

function openModal(plan) {
  currentPlan = plan;
  const titles = { free: 'Start for free', pro: 'Start Pro — $29/mo', growth: 'Start Growth — $79/mo' };
  const footnotes = {
    free: 'Free forever · No credit card required',
    pro: 'Billed monthly · Cancel anytime',
    growth: 'Billed monthly · Cancel anytime',
  };
  document.getElementById('modal-title').textContent = titles[plan] || 'Get started';
  document.getElementById('modal-footnote').textContent = footnotes[plan] || '';
  document.getElementById('modal-error').classList.add('hidden');
  document.getElementById('modal-btn').textContent = plan === 'free' ? 'Create waitlist' : 'Continue to checkout';
  document.getElementById('signup-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.getElementById('modal-name').focus(), 50);
}

function closeModal() {
  document.getElementById('signup-modal').classList.add('hidden');
  document.body.style.overflow = '';
}

document.getElementById('signup-modal').addEventListener('click', function (e) {
  if (e.target === this) closeModal();
});

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

async function handleSignup() {
  const name = document.getElementById('modal-name').value.trim();
  const email = document.getElementById('modal-email').value.trim();
  const errEl = document.getElementById('modal-error');
  const btn = document.getElementById('modal-btn');

  if (!name) { errEl.textContent = 'Waitlist name is required.'; errEl.classList.remove('hidden'); return; }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errEl.textContent = 'Enter a valid email address.';
    errEl.classList.remove('hidden');
    return;
  }
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Loading...';

  try {
    if (currentPlan === 'free') {
      const res = await fetch('/api/billing/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, waitlist_name: name }),
      });
      const data = await res.json();
      if (data.error) { errEl.textContent = data.error; errEl.classList.remove('hidden'); return; }

      // Store keys and redirect to success page
      sessionStorage.setItem('wl_new', JSON.stringify({ ...data, waitlist_name: name }));
      window.location.href = '/billing/success';
    } else {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, plan: currentPlan, waitlist_name: name }),
      });
      const data = await res.json();
      if (data.error) { errEl.textContent = data.error; errEl.classList.remove('hidden'); return; }
      window.location.href = data.url;
    }
  } catch (_) {
    errEl.textContent = 'Something went wrong. Please try again.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = currentPlan === 'free' ? 'Create waitlist' : 'Continue to checkout';
  }
}
