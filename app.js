'use strict';
/* StudyAI — all state lives in localStorage on this device. */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('studyai_' + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('studyai_' + key, JSON.stringify(value)); } catch { /* storage full/blocked */ } }
};
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const fmtDate = iso => { if (!iso) return ''; const d = new Date(iso + 'T00:00:00'); return isNaN(d) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

/* ---------- Navigation ---------- */
function showView(name) {
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'dashboard') renderDashboard();
}
$$('.nav-item').forEach(n => n.addEventListener('click', () => showView(n.dataset.view)));
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) showView(g.dataset.goto); });

/* ---------- State ---------- */
let tasks = store.get('tasks', []);
let decks = store.get('decks', []);          // {id,name,cards:[{id,front,back}]}
let questions = store.get('questions', []);  // {id,text,options[4],correct,explain}
let attempts = store.get('attempts', []);    // {id,at,score,total}
let sessions = store.get('sessions', []);    // {id,at,minutes,label,mode}
let activity = store.get('activity', []);    // {at,text}
function logActivity(text) { activity.unshift({ at: Date.now(), text }); activity = activity.slice(0, 12); store.set('activity', activity); }

/* ---------- Dashboard ---------- */
function renderDashboard() {
  const h = new Date().getHours();
  $('#dash-greeting').textContent = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const done = tasks.filter(t => t.done).length;
  $('#stat-tasks').textContent = done + ' / ' + tasks.length;
  $('#stat-tasks-bar').style.width = (tasks.length ? Math.round(done / tasks.length * 100) : 0) + '%';
  const overdue = tasks.filter(t => !t.done && t.due && t.due < todayISO()).length;
  $('#stat-tasks-note').textContent = !tasks.length ? 'No tasks yet — add one in the planner'
    : overdue ? overdue + ' overdue task' + (overdue > 1 ? 's' : '') + ' need attention'
    : done === tasks.length ? 'All caught up. Nice work.' : (tasks.length - done) + ' still to go';
  const cardCount = decks.reduce((n, d) => n + d.cards.length, 0);
  $('#stat-cards').textContent = cardCount;
  $('#stat-cards-note').textContent = 'Across ' + decks.length + ' deck' + (decks.length === 1 ? '' : 's');
  if (attempts.length) {
    const best = Math.max(...attempts.map(a => Math.round(a.score / a.total * 100)));
    $('#stat-quiz').textContent = best + '%';
    $('#stat-quiz-note').textContent = attempts.length + ' attempt' + (attempts.length === 1 ? '' : 's') + ' · latest ' +
      Math.round(attempts[0].score / attempts[0].total * 100) + '%';
  } else { $('#stat-quiz').textContent = '—'; $('#stat-quiz-note').textContent = 'No attempts yet'; }
  const focusMin = sessions.filter(s => s.mode === 'focus').reduce((n, s) => n + s.minutes, 0);
  $('#stat-focus').textContent = focusMin >= 60 ? Math.floor(focusMin / 60) + 'h ' + (focusMin % 60) + 'm' : focusMin + ' min';
  const focusCount = sessions.filter(s => s.mode === 'focus').length;
  $('#stat-focus-note').textContent = focusCount ? focusCount + ' focus session' + (focusCount === 1 ? '' : 's') + ' logged' : 'No sessions logged';

  const due = tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1).slice(0, 5);
  $('#dash-due').innerHTML = due.length ? due.map(t =>
    '<div class="list-row"><div class="grow"><div class="title">' + esc(t.title) + '</div><div class="meta">' +
    (t.subject ? '<span class="tag subject">' + esc(t.subject) + '</span>' : '') +
    (t.due ? '<span>' + dueLabel(t) + '</span>' : '<span>No due date</span>') + '</div></div></div>').join('')
    : '<div class="empty"><strong>Nothing due</strong><p>Add a task in the planner and it will show up here.</p><button class="btn primary" data-goto="planner">Open planner</button></div>';
  $('#dash-activity').innerHTML = activity.length ? activity.slice(0, 6).map(a =>
    '<div class="list-row"><div class="grow"><div>' + esc(a.text) + '</div><div class="meta"><span>' +
    new Date(a.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '</span></div></div></div>').join('')
    : '<div class="empty"><strong>No activity yet</strong><p>Complete a task, take a quiz or finish a focus session and it will be recorded here.</p></div>';
}
function dueLabel(t) {
  if (!t.due) return '';
  if (t.due < todayISO()) return '<span class="tag overdue">Overdue · ' + fmtDate(t.due) + '</span>';
  if (t.due === todayISO()) return '<span class="tag today">Due today</span>';
  return 'Due ' + fmtDate(t.due);
}

/* ---------- Planner ---------- */
let taskFilter = 'all';
function renderPlanner() {
  store.set('tasks', tasks);
  const done = tasks.filter(t => t.done).length;
  const pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  $('#planner-bar').style.width = pct + '%';
  $('#planner-pct').textContent = pct + '%';
  $('#task-count').textContent = done + ' of ' + tasks.length + ' done';
  const subjects = [...new Set(tasks.map(t => t.subject).filter(Boolean))];
  $('#subject-list').innerHTML = subjects.map(s => '<option value="' + esc(s) + '">').join('');
  $('#subject-progress').innerHTML = subjects.length ? subjects.map(s => {
    const st = tasks.filter(t => t.subject === s), sd = st.filter(t => t.done).length;
    const p = Math.round(sd / st.length * 100);
    return '<div class="subject-progress-row"><span class="name">' + esc(s) + '</span><div class="bar"><span data-w="' + p + '"></span></div><span class="pct">' + sd + '/' + st.length + '</span></div>';
  }).join('') : '';
  $$('#subject-progress .bar span[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });
  const visible = tasks.filter(t => taskFilter === 'all' || (taskFilter === 'done') === t.done)
    .sort((a, b) => (a.done - b.done) || ((a.due || '9999') < (b.due || '9999') ? -1 : 1));
  $('#task-list').innerHTML = visible.length ? visible.map(t =>
    '<div class="list-row"><input type="checkbox" class="task-check" data-task="' + t.id + '"' + (t.done ? ' checked' : '') + ' aria-label="Mark done">' +
    '<div class="grow"><div class="title' + (t.done ? ' done-title' : '') + '">' + esc(t.title) + '</div><div class="meta">' +
    (t.subject ? '<span class="tag subject">' + esc(t.subject) + '</span>' : '') +
    (t.priority === 'high' ? '<span class="tag high">High priority</span>' : t.priority === 'low' ? '<span class="tag low">Low</span>' : '') +
    (t.done ? '<span class="tag done">Done</span>' : dueLabel(t)) +
    '</div></div><button class="icon-btn" data-del-task="' + t.id + '" title="Delete task" aria-label="Delete task">✕</button></div>').join('')
    : '<div class="empty"><strong>' + (tasks.length ? 'Nothing in this view' : 'No tasks yet') + '</strong><p>' +
      (tasks.length ? 'Try a different filter above.' : 'Add your first study task above — subject, due date, priority — and start ticking things off.') + '</p></div>';
}
$('#task-form').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('#task-title').value.trim(); if (!title) return;
  tasks.unshift({ id: uid(), title, subject: $('#task-subject').value.trim(), due: $('#task-due').value, priority: $('#task-priority').value, done: false, created: Date.now() });
  e.target.reset(); $('#task-priority').value = 'normal';
  renderPlanner(); toast('Task added');
});
$$('#view-planner .seg').forEach(b => b.addEventListener('click', () => {
  taskFilter = b.dataset.filter;
  $$('#view-planner .seg').forEach(x => x.classList.toggle('active', x === b));
  renderPlanner();
}));
$('#task-list').addEventListener('click', e => {
  const del = e.target.closest('[data-del-task]');
  if (del) { tasks = tasks.filter(t => t.id !== del.dataset.delTask); renderPlanner(); toast('Task deleted'); }
});
$('#task-list').addEventListener('change', e => {
  const box = e.target.closest('[data-task]'); if (!box) return;
  const t = tasks.find(x => x.id === box.dataset.task); if (!t) return;
  t.done = box.checked;
  if (t.done) logActivity('Completed task: ' + t.title);
  renderPlanner();
});

/* ---------- Flashcards ---------- */
let selectedDeckId = store.get('selectedDeck', null);
let study = { order: [], index: 0, flipped: false, know: 0, dont: 0, scored: {} };
const currentDeck = () => decks.find(d => d.id === selectedDeckId) || decks[0] || null;

function renderFlashcards(resetStudy) {
  store.set('decks', decks); store.set('selectedDeck', selectedDeckId);
  const deck = currentDeck();
  if (deck) selectedDeckId = deck.id;
  $('#deck-list').innerHTML = decks.length ? decks.map(d =>
    '<div class="deck-row' + (deck && d.id === deck.id ? ' selected' : '') + '"><button class="grow deck-open" data-deck="' + d.id + '"><strong>' + esc(d.name) + '</strong><br><small>' + d.cards.length + ' card' + (d.cards.length === 1 ? '' : 's') + '</small></button>' +
    '<button class="icon-btn" data-del-deck="' + d.id + '" title="Delete deck" aria-label="Delete deck">✕</button></div>').join('')
    : '<div class="empty"><strong>No decks yet</strong><p>Create your first deck above, or load the sample deck to see how revision works.</p></div>';
  $('#card-deck').innerHTML = decks.length ? decks.map(d => '<option value="' + d.id + '"' + (deck && d.id === deck.id ? ' selected' : '') + '>' + esc(d.name) + '</option>').join('')
    : '<option value="">Create a deck first</option>';
  $('#card-hint').textContent = decks.length ? '' : 'Create a deck first, then add cards to it.';
  if (resetStudy || !study.order.length) resetStudySession();
  renderStudy(); renderCardList();
}
function resetStudySession() {
  const deck = currentDeck();
  study = { order: deck ? deck.cards.map(c => c.id) : [], index: 0, flipped: false, know: 0, dont: 0, scored: {} };
}
function renderStudy() {
  const deck = currentDeck();
  $('#study-title').textContent = deck ? 'Study: ' + deck.name : 'Study session';
  $('#study-score').textContent = 'Know ' + study.know + ' · Don’t know ' + study.dont +
    (study.know + study.dont ? ' · ' + Math.round(study.know / (study.know + study.dont) * 100) + '% known' : '');
  const area = $('#study-area');
  if (!deck || !deck.cards.length) {
    area.innerHTML = '<div class="empty"><strong>No cards to study yet</strong><p>' +
      (deck ? 'Add cards to “' + esc(deck.name) + '” using the form above.' : 'Create a deck and add cards, or load the sample deck.') + '</p></div>';
    return;
  }
  study.order = study.order.filter(id => deck.cards.some(c => c.id === id));
  deck.cards.forEach(c => { if (!study.order.includes(c.id)) study.order.push(c.id); });
  if (study.index >= study.order.length) study.index = 0;
  const card = deck.cards.find(c => c.id === study.order[study.index]);
  area.innerHTML =
    '<div class="flip-scene"><button type="button" class="flip-card' + (study.flipped ? ' flipped' : '') + '" id="flip-card" aria-label="Flip card">' +
    '<span class="flip-face"><span class="face-label">Question</span><span class="face-text">' + esc(card.front) + '</span><span class="face-hint">Click to reveal the answer</span></span>' +
    '<span class="flip-face back"><span class="face-label">Answer</span><span class="face-text">' + esc(card.back) + '</span><span class="face-hint">Click to flip back</span></span>' +
    '</button></div>' +
    '<div class="study-controls">' +
    '<button class="btn ghost" id="card-prev" type="button">← Prev</button>' +
    '<button class="btn dontknow" id="card-dont" type="button">Don’t know</button>' +
    '<button class="btn know" id="card-know" type="button">Know ✓</button>' +
    '<button class="btn ghost" id="card-next" type="button">Next →</button>' +
    '<button class="btn ghost" id="card-shuffle" type="button">Shuffle</button></div>' +
    '<p class="study-meta">Card ' + (study.index + 1) + ' of ' + study.order.length +
    (study.scored[card.id] ? ' · scored: ' + (study.scored[card.id] === 'know' ? 'Know' : 'Don’t know') : '') + '</p>';
  $('#flip-card').addEventListener('click', () => { study.flipped = !study.flipped; $('#flip-card').classList.toggle('flipped', study.flipped); });
  const move = d => { study.index = (study.index + d + study.order.length) % study.order.length; study.flipped = false; renderStudy(); };
  $('#card-prev').addEventListener('click', () => move(-1));
  $('#card-next').addEventListener('click', () => move(1));
  $('#card-shuffle').addEventListener('click', () => {
    for (let i = study.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [study.order[i], study.order[j]] = [study.order[j], study.order[i]]; }
    study.index = 0; study.flipped = false; renderStudy(); toast('Deck shuffled');
  });
  const score = kind => {
    const prev = study.scored[card.id];
    if (prev === 'know') study.know--; if (prev === 'dont') study.dont--;
    study.scored[card.id] = kind; if (kind === 'know') study.know++; else study.dont++;
    if (Object.keys(study.scored).length === study.order.length) logActivity('Finished flashcard deck “' + deck.name + '” — ' + study.know + '/' + study.order.length + ' known');
    if (study.index < study.order.length - 1) { study.index++; study.flipped = false; }
    renderStudy();
  };
  $('#card-know').addEventListener('click', () => score('know'));
  $('#card-dont').addEventListener('click', () => score('dont'));
}
function renderCardList() {
  const deck = currentDeck();
  $('#card-list').innerHTML = deck && deck.cards.length ? deck.cards.map((c, i) =>
    '<div class="list-row"><div class="grow"><div class="title">' + (i + 1) + '. ' + esc(c.front) + '</div><div class="meta"><span>' + esc(c.back) + '</span></div></div>' +
    '<button class="icon-btn" data-del-card="' + c.id + '" title="Delete card" aria-label="Delete card">✕</button></div>').join('')
    : '<p class="muted">No cards in this deck yet.</p>';
}
$('#deck-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#deck-name').value.trim(); if (!name) return;
  const deck = { id: uid(), name, cards: [] };
  decks.push(deck); selectedDeckId = deck.id; e.target.reset();
  renderFlashcards(true); toast('Deck created');
});
$('#card-form').addEventListener('submit', e => {
  e.preventDefault();
  const deck = decks.find(d => d.id === $('#card-deck').value);
  if (!deck) { toast('Create a deck first'); return; }
  deck.cards.push({ id: uid(), front: $('#card-front').value.trim(), back: $('#card-back').value.trim() });
  selectedDeckId = deck.id; $('#card-front').value = ''; $('#card-back').value = '';
  renderFlashcards(false); toast('Card added to ' + deck.name);
});
$('#deck-list').addEventListener('click', e => {
  const del = e.target.closest('[data-del-deck]');
  if (del) { decks = decks.filter(d => d.id !== del.dataset.delDeck); if (selectedDeckId === del.dataset.delDeck) selectedDeckId = null; renderFlashcards(true); toast('Deck deleted'); return; }
  const pick = e.target.closest('[data-deck]');
  if (pick) { selectedDeckId = pick.dataset.deck; renderFlashcards(true); }
});
$('#card-list').addEventListener('click', e => {
  const del = e.target.closest('[data-del-card]'); if (!del) return;
  const deck = currentDeck(); if (!deck) return;
  deck.cards = deck.cards.filter(c => c.id !== del.dataset.delCard);
  renderFlashcards(false); toast('Card deleted');
});
$('#sample-deck-btn').addEventListener('click', () => {
  const deck = { id: uid(), name: 'Sample — General Science', cards: [
    { id: uid(), front: 'What is the powerhouse of the cell?', back: 'The mitochondrion — it produces ATP, the cell’s energy currency.' },
    { id: uid(), front: 'What is the chemical symbol for gold?', back: 'Au, from the Latin word “aurum”.' },
    { id: uid(), front: 'How many sides does a hexagon have?', back: 'Six.' },
    { id: uid(), front: 'What force keeps planets in orbit around the Sun?', back: 'Gravity.' },
    { id: uid(), front: 'At what temperature does water boil at sea level?', back: '100°C (212°F).' },
    { id: uid(), front: 'Which gas do plants absorb from the air for photosynthesis?', back: 'Carbon dioxide (CO₂).' }
  ] };
  decks.push(deck); selectedDeckId = deck.id;
  renderFlashcards(true); toast('Sample deck loaded — click a card to flip it');
});

/* ---------- Quiz ---------- */
let quizRun = null; // {order:[question], index, answers:[]}
function renderQuiz() {
  store.set('questions', questions); store.set('attempts', attempts);
  $('#q-count').textContent = questions.length + ' question' + (questions.length === 1 ? '' : 's');
  $('#start-quiz-btn').disabled = !questions.length;
  $('#question-list').innerHTML = questions.length ? questions.map((q, i) =>
    '<div class="list-row"><div class="grow"><div class="title">' + (i + 1) + '. ' + esc(q.text) + '</div>' +
    '<div class="meta"><span>Answer: ' + 'ABCD'[q.correct] + ' — ' + esc(q.options[q.correct]) + '</span></div></div>' +
    '<button class="icon-btn" data-del-q="' + q.id + '" title="Delete question" aria-label="Delete question">✕</button></div>').join('')
    : '<div class="empty"><strong>Question bank is empty</strong><p>Add your own questions on the left, or load the sample quiz to try it instantly.</p></div>';
  $('#quiz-history').innerHTML = attempts.length ? attempts.slice(0, 6).map(a =>
    '<div class="list-row"><div class="grow"><strong>' + a.score + ' / ' + a.total + '</strong> <span class="muted">(' + Math.round(a.score / a.total * 100) + '%)</span>' +
    '<div class="meta"><span>' + new Date(a.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '</span></div></div></div>').join('')
    : '<p class="muted">No attempts yet. Your scores will be recorded here.</p>';
}
$('#question-form').addEventListener('submit', e => {
  e.preventDefault();
  questions.push({ id: uid(), text: $('#q-text').value.trim(),
    options: [$('#q-a').value.trim(), $('#q-b').value.trim(), $('#q-c').value.trim(), $('#q-d').value.trim()],
    correct: Number($('#q-correct').value), explain: $('#q-explain').value.trim() });
  e.target.reset(); renderQuiz(); toast('Question added');
});
$('#question-list').addEventListener('click', e => {
  const del = e.target.closest('[data-del-q]'); if (!del) return;
  questions = questions.filter(q => q.id !== del.dataset.delQ); renderQuiz(); toast('Question deleted');
});
$('#clear-quiz-btn').addEventListener('click', () => {
  if (!questions.length) { toast('Question bank is already empty'); return; }
  questions = []; renderQuiz(); toast('Question bank cleared');
});
$('#sample-quiz-btn').addEventListener('click', () => {
  const sample = [
    { text: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], correct: 1, explain: 'Mars looks red because of iron oxide (rust) on its surface.' },
    { text: 'What is 15% of 200?', options: ['20', '25', '30', '35'], correct: 2, explain: '10% of 200 is 20 and 5% is 10, so 15% is 30.' },
    { text: 'Which organ pumps blood around the human body?', options: ['Liver', 'Lung', 'Kidney', 'Heart'], correct: 3, explain: 'The heart pumps blood through the circulatory system.' },
    { text: 'What is the past tense of “teach”?', options: ['Teached', 'Taught', 'Teaching', 'Teaches'], correct: 1, explain: '“Teach” is irregular: teach → taught → taught.' },
    { text: 'Which gas makes up most of Earth’s atmosphere?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Argon'], correct: 2, explain: 'Nitrogen makes up about 78% of the atmosphere; oxygen is about 21%.' },
    { text: 'If a train travels 60 km in 45 minutes, what is its average speed?', options: ['60 km/h', '75 km/h', '80 km/h', '90 km/h'], correct: 2, explain: '45 minutes is 0.75 hours, and 60 ÷ 0.75 = 80 km/h.' }
  ];
  sample.forEach(q => questions.push(Object.assign({ id: uid() }, q)));
  renderQuiz(); toast('Sample quiz loaded — press Start quiz');
});
$('#start-quiz-btn').addEventListener('click', () => {
  if (!questions.length) { toast('Add or load questions first'); return; }
  quizRun = { order: questions.slice(), index: 0, answers: new Array(questions.length).fill(null) };
  $('#quiz-main').classList.add('hidden'); $('#quiz-result').classList.add('hidden');
  $('#quiz-runner').classList.remove('hidden');
  renderQuizQuestion();
  $('#quiz-runner').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
function renderQuizQuestion() {
  const q = quizRun.order[quizRun.index], n = quizRun.order.length, picked = quizRun.answers[quizRun.index];
  $('#quiz-runner').innerHTML =
    '<div class="card-head wrap"><h2>Question ' + (quizRun.index + 1) + ' of ' + n + '</h2><span class="pill">' + quizRun.answers.filter(a => a !== null).length + ' answered</span></div>' +
    '<div class="bar big quiz-progress"><span data-w="' + Math.round((quizRun.index + 1) / n * 100) + '"></span></div>' +
    '<p class="quiz-question">' + esc(q.text) + '</p>' +
    q.options.map((o, i) => '<button type="button" class="quiz-option' + (picked === i ? ' selected' : '') + '" data-opt="' + i + '"><span class="letter">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>').join('') +
    '<div class="btn-row"><button class="btn ghost" id="quiz-prev" type="button"' + (quizRun.index === 0 ? ' disabled' : '') + '>← Previous</button>' +
    (quizRun.index < n - 1 ? '<button class="btn primary" id="quiz-next" type="button">Next →</button>'
      : '<button class="btn primary" id="quiz-submit" type="button">Submit quiz</button>') +
    '<button class="btn danger-ghost" id="quiz-quit" type="button">Quit</button></div>' +
    '<p class="hint" id="quiz-hint"></p>';
  $$('#quiz-runner .bar span[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });
  $$('#quiz-runner [data-opt]').forEach(b => b.addEventListener('click', () => { quizRun.answers[quizRun.index] = Number(b.dataset.opt); renderQuizQuestion(); }));
  const prev = $('#quiz-prev'); if (prev) prev.addEventListener('click', () => { quizRun.index--; renderQuizQuestion(); });
  const next = $('#quiz-next'); if (next) next.addEventListener('click', () => {
    if (quizRun.answers[quizRun.index] === null) { $('#quiz-hint').textContent = 'Pick an answer to continue — or go back and review.'; return; }
    quizRun.index++; renderQuizQuestion();
  });
  const submit = $('#quiz-submit'); if (submit) submit.addEventListener('click', finishQuiz);
  $('#quiz-quit').addEventListener('click', () => {
    quizRun = null; $('#quiz-runner').classList.add('hidden'); $('#quiz-main').classList.remove('hidden');
  });
}
function finishQuiz() {
  if (quizRun.answers.some(a => a === null)) {
    quizRun.index = quizRun.answers.indexOf(null); renderQuizQuestion();
    $('#quiz-hint').textContent = 'This question is still unanswered.';
    return;
  }
  const score = quizRun.order.reduce((n, q, i) => n + (quizRun.answers[i] === q.correct ? 1 : 0), 0);
  const total = quizRun.order.length, pct = Math.round(score / total * 100);
  attempts.unshift({ id: uid(), at: Date.now(), score, total });
  logActivity('Quiz attempt: scored ' + score + '/' + total + ' (' + pct + '%)');
  const verdict = pct === 100 ? 'Perfect score. Outstanding.' : pct >= 75 ? 'Strong work — review the misses below.' : pct >= 50 ? 'Good start — the explanations below will help.' : 'Keep going — review each explanation and try again.';
  $('#quiz-result').innerHTML =
    '<div class="score-hero"><div class="score">' + score + ' / ' + total + '</div><p>' + pct + '% · ' + verdict + '</p></div>' +
    quizRun.order.map((q, i) => {
      const ok = quizRun.answers[i] === q.correct;
      return '<div class="review-row ' + (ok ? 'correct' : 'wrong') + '"><div class="verdict">' + (ok ? '✓ Correct' : '✕ Incorrect') + ' — Question ' + (i + 1) + '</div>' +
        '<strong>' + esc(q.text) + '</strong><div>Your answer: ' + 'ABCD'[quizRun.answers[i]] + ' — ' + esc(q.options[quizRun.answers[i]]) + '</div>' +
        (ok ? '' : '<div>Correct answer: ' + 'ABCD'[q.correct] + ' — ' + esc(q.options[q.correct]) + '</div>') +
        (q.explain ? '<p class="explain">' + esc(q.explain) + '</p>' : '') + '</div>';
    }).join('') +
    '<div class="btn-row"><button class="btn primary" id="quiz-again" type="button">Retake quiz</button><button class="btn ghost" id="quiz-back" type="button">Back to question bank</button></div>';
  $('#quiz-runner').classList.add('hidden'); $('#quiz-result').classList.remove('hidden');
  quizRun = null; renderQuiz();
  $('#quiz-again').addEventListener('click', () => $('#start-quiz-btn').click());
  $('#quiz-back').addEventListener('click', () => { $('#quiz-result').classList.add('hidden'); $('#quiz-main').classList.remove('hidden'); });
  $('#quiz-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- Pomodoro ---------- */
const RING = 2 * Math.PI * 96;
let timer = { mode: 'focus', focusMin: 25, breakMin: 5, total: 25 * 60, left: 25 * 60, running: false, handle: null, endAt: 0 };
function timerDuration() { return (timer.mode === 'focus' ? timer.focusMin : timer.breakMin) * 60; }
function renderTimer() {
  const m = Math.floor(timer.left / 60), s = timer.left % 60;
  $('#timer-display').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  $('#timer-label').textContent = timer.running ? (timer.mode === 'focus' ? 'Focusing…' : 'On a break…')
    : timer.left === timer.total ? (timer.mode === 'focus' ? 'Ready to focus' : 'Ready for a break') : 'Paused';
  $('#timer-toggle').textContent = timer.running ? 'Pause' : (timer.left < timer.total ? 'Resume' : 'Start');
  const ring = $('#ring-fg');
  ring.style.strokeDashoffset = String(RING * (1 - (timer.total ? timer.left / timer.total : 0)));
  ring.classList.toggle('break', timer.mode === 'break');
  $('#mode-focus').classList.toggle('active', timer.mode === 'focus');
  $('#mode-break').classList.toggle('active', timer.mode === 'break');
  document.title = timer.running ? $('#timer-display').textContent + ' · ' + (timer.mode === 'focus' ? 'Focus' : 'Break') + ' — StudyAI' : 'StudyAI — Academic Intelligence Platform';
}
function setTimerMode(mode) {
  stopTimer(); timer.mode = mode; timer.total = timerDuration(); timer.left = timer.total; renderTimer();
}
function stopTimer() { timer.running = false; if (timer.handle) { clearInterval(timer.handle); timer.handle = null; } }
function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1174.66].forEach((freq, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.22 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.5);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.22); o.stop(ctx.currentTime + i * 0.22 + 0.55);
    });
  } catch { /* audio unavailable */ }
}
function finishTimer() {
  stopTimer();
  const minutes = Math.round(timer.total / 60);
  const label = $('#timer-task').value.trim();
  sessions.unshift({ id: uid(), at: Date.now(), minutes, label, mode: timer.mode });
  store.set('sessions', sessions);
  logActivity((timer.mode === 'focus' ? 'Focus session' : 'Break') + ' completed: ' + minutes + ' min' + (label ? ' — ' + label : ''));
  chime();
  toast(timer.mode === 'focus' ? 'Focus session complete — time for a break' : 'Break over — ready for another round?');
  timer.mode = timer.mode === 'focus' ? 'break' : 'focus';
  timer.total = timerDuration(); timer.left = timer.total;
  renderTimer(); renderSessions();
}
$('#timer-toggle').addEventListener('click', () => {
  if (timer.running) { stopTimer(); renderTimer(); return; }
  timer.running = true; timer.endAt = Date.now() + timer.left * 1000;
  timer.handle = setInterval(() => {
    timer.left = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000));
    if (timer.left <= 0) { finishTimer(); return; }
    renderTimer();
  }, 250);
  renderTimer();
});
$('#timer-reset').addEventListener('click', () => { stopTimer(); timer.total = timerDuration(); timer.left = timer.total; renderTimer(); });
$('#mode-focus').addEventListener('click', () => setTimerMode('focus'));
$('#mode-break').addEventListener('click', () => setTimerMode('break'));
$('#timer-settings').addEventListener('submit', e => {
  e.preventDefault();
  timer.focusMin = Math.min(180, Math.max(1, Number($('#focus-min').value) || 25));
  timer.breakMin = Math.min(60, Math.max(1, Number($('#break-min').value) || 5));
  $('#focus-min').value = timer.focusMin; $('#break-min').value = timer.breakMin;
  store.set('timerSettings', { focusMin: timer.focusMin, breakMin: timer.breakMin });
  setTimerMode(timer.mode); toast('Timer durations updated');
});
function renderSessions() {
  store.set('sessions', sessions);
  const total = sessions.filter(s => s.mode === 'focus').reduce((n, s) => n + s.minutes, 0);
  $('#focus-total').textContent = total + ' min focus total';
  $('#clear-log-btn').style.display = sessions.length ? '' : 'none';
  $('#session-log').innerHTML = sessions.length ? sessions.slice(0, 12).map(s =>
    '<div class="list-row"><span class="tag ' + (s.mode === 'focus' ? 'subject' : 'done') + '">' + (s.mode === 'focus' ? 'Focus' : 'Break') + '</span>' +
    '<div class="grow"><strong>' + s.minutes + ' min</strong>' + (s.label ? ' — ' + esc(s.label) : '') +
    '<div class="meta"><span>' + new Date(s.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '</span></div></div></div>').join('')
    : '<div class="empty"><strong>No sessions yet</strong><p>Press Start and complete a focus session — it will be logged here with your total focus time.</p></div>';
}
$('#clear-log-btn').addEventListener('click', () => { sessions = []; renderSessions(); toast('Session log cleared'); });

/* ---------- Notes summarizer ---------- */
const STOPWORDS = new Set(('the a an and or but if then else when while of at by for with about into through after over between out against during without before under around among is are was were be been being have has had do does did will would shall should can could may might must i you he she it we they this that these those as to in on from not no so than too very just also more most other some such only own same don should now s t m re ll ve d').split(' '));
let lastSummary = '';
function wordsOf(text) { return (text.toLowerCase().match(/[a-z][a-z'-]*/g) || []).map(w => w.replace(/^'+|'+$/g, '')).filter(Boolean); }
function updateNotesMeta() {
  const words = wordsOf($('#notes-input').value).length;
  $('#notes-meta').textContent = words + ' word' + (words === 1 ? '' : 's') + (words ? ' · ~' + Math.max(1, Math.round(words / 200)) + ' min read' : '');
}
$('#notes-input').addEventListener('input', updateNotesMeta);
function summarize(text) {
  const sentences = (text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [])
    .map(s => s.trim()).filter(s => wordsOf(s).length >= 4);
  if (sentences.length < 3) return null;
  const freq = {};
  wordsOf(text).forEach(w => { if (!STOPWORDS.has(w) && w.length > 2) freq[w] = (freq[w] || 0) + 1; });
  const maxFreq = Math.max(1, ...Object.values(freq));
  const scored = sentences.map((s, i) => {
    const ws = wordsOf(s).filter(w => freq[w]);
    const score = ws.length ? ws.reduce((n, w) => n + freq[w] / maxFreq, 0) / Math.sqrt(ws.length) : 0;
    return { s, i, score: score * (i === 0 ? 1.15 : 1) };
  });
  const keep = Math.min(sentences.length, Math.max(3, Math.round(sentences.length * 0.32)));
  const picked = scored.slice().sort((a, b) => b.score - a.score).slice(0, keep).sort((a, b) => a.i - b.i);
  const terms = Object.entries(freq).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 12);
  return { summary: picked.map(p => p.s).join(' '), picked: picked.length, total: sentences.length, terms };
}
$('#summarize-btn').addEventListener('click', () => {
  const text = $('#notes-input').value.trim();
  const hint = $('#notes-hint');
  if (!text) { hint.textContent = 'Paste some notes first — or load the sample notes to see how it works.'; return; }
  const result = summarize(text);
  if (!result) { hint.textContent = 'That text is too short to summarize. Paste at least three full sentences.'; return; }
  hint.textContent = '';
  lastSummary = result.summary;
  const words = wordsOf(text).length, sumWords = wordsOf(result.summary).length;
  $('#summary-output').innerHTML = '<p class="summary-text">' + esc(result.summary) + '</p>' +
    '<p class="muted summary-meta">' + result.picked + ' key sentences from ' + result.total + ' · ' + words + ' words → ' + sumWords +
    ' words (' + Math.round((1 - sumWords / words) * 100) + '% shorter) · original read time ~' + Math.max(1, Math.round(words / 200)) + ' min</p>';
  $('#key-terms').innerHTML = result.terms.length
    ? '<div class="term-chips">' + result.terms.map(([w, n]) => '<span class="term-chip">' + esc(w) + ' <small>×' + n + '</small></span>').join('') + '</div>'
    : '<p class="muted">No repeated key terms found in this text.</p>';
  $('#copy-summary-btn').disabled = false;
  logActivity('Summarized notes (' + words + ' words → ' + sumWords + ')');
});
$('#copy-summary-btn').addEventListener('click', async () => {
  if (!lastSummary) return;
  try { await navigator.clipboard.writeText(lastSummary); toast('Summary copied to clipboard'); }
  catch { toast('Copy failed — select the summary text and copy manually'); }
});
$('#clear-notes-btn').addEventListener('click', () => {
  $('#notes-input').value = ''; lastSummary = ''; updateNotesMeta();
  $('#summary-output').innerHTML = '<div class="empty"><strong>Nothing summarized yet</strong><p>Paste at least a few sentences of notes on the left, then press Summarize.</p></div>';
  $('#key-terms').innerHTML = '<p class="muted">Key terms will appear here after summarizing.</p>';
  $('#copy-summary-btn').disabled = true; $('#notes-hint').textContent = '';
});
$('#sample-notes-btn').addEventListener('click', () => {
  $('#notes-input').value = [
    'Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose. It takes place primarily in the leaves, inside organelles called chloroplasts. Chloroplasts contain chlorophyll, the green pigment that absorbs sunlight, mainly in the blue and red parts of the spectrum.',
    'The overall equation for photosynthesis is carbon dioxide plus water, in the presence of light, producing glucose and oxygen. The oxygen released comes from the splitting of water molecules, not from carbon dioxide. This was confirmed by isotope experiments using heavy oxygen.',
    'Photosynthesis happens in two stages. The light-dependent reactions occur in the thylakoid membranes of the chloroplast and produce ATP and NADPH while releasing oxygen. The light-independent reactions, known as the Calvin cycle, take place in the stroma and use ATP and NADPH to fix carbon dioxide into sugar.',
    'Several factors limit the rate of photosynthesis, including light intensity, carbon dioxide concentration, and temperature. At low light intensity, increasing light increases the rate, but eventually the rate plateaus when another factor becomes limiting. Farmers use this knowledge in greenhouses, where extra carbon dioxide and artificial lighting can raise crop yields.',
    'Photosynthesis matters far beyond the plant itself. It maintains the oxygen level in the atmosphere and forms the base of almost every food chain on Earth. Understanding photosynthesis also helps scientists design artificial leaves that could produce clean fuel from sunlight, water, and carbon dioxide.'
  ].join('\n\n');
  updateNotesMeta(); $('#notes-hint').textContent = 'Sample notes loaded — press Summarize.';
});

/* ---------- Init + animation ---------- */
(function init() {
  const saved = store.get('timerSettings', null);
  if (saved) { timer.focusMin = saved.focusMin || 25; timer.breakMin = saved.breakMin || 5; $('#focus-min').value = timer.focusMin; $('#break-min').value = timer.breakMin; timer.total = timerDuration(); timer.left = timer.total; }
  renderDashboard(); renderPlanner(); renderFlashcards(true); renderQuiz(); renderTimer(); renderSessions(); updateNotesMeta();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && window.gsap) {
    try {
      if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
      gsap.from('.sidebar .brand, .sidebar .nav-item', { x: -18, opacity: 0, duration: .55, stagger: .05, ease: 'power2.out', clearProps: 'all' });
      gsap.from('#view-dashboard .reveal', { y: 22, opacity: 0, duration: .65, stagger: .07, ease: 'power2.out', clearProps: 'all' });
      if (window.ScrollTrigger) {
        $$('#view-dashboard .tool').forEach((el, i) => gsap.from(el, {
          y: 24, opacity: 0, duration: .55, delay: i * .04, ease: 'power2.out', clearProps: 'all',
          scrollTrigger: { trigger: el, start: 'top 94%', once: true }
        }));
      }
      /* Safety: never leave content hidden if an animation is interrupted. */
      setTimeout(() => { if (window.gsap) gsap.set('.reveal, .tool, .nav-item, .brand', { clearProps: 'all', opacity: 1 }); }, 2500);
    } catch { /* animation is optional */ }
  }
})();
