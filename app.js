import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://dzntzkscfvoftwvdnoau.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR6bnR6a3NjZnZvZnR3dmRub2F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NjE0NzksImV4cCI6MjExMzMzNzQ3OX0.ZETgylbg8vUNwjf_MEfRJrRgrCQ6YJz_TP1aTjUnPaE';
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

// Wichtig: Bei den neuen sb_publishable_... Keys darf kein ungültiger Bearer-Header
// über alte Auth-Schemata gesendet werden. Daher explizit nur apikey setzen.
const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
  global: {
    headers: {
      apikey: SUPABASE_KEY,
    },
  },
});

// State
let currentUser = localStorage.getItem('todo_user_name') || '';
let lists = [];
let activeListId = localStorage.getItem('todo_active_list') || null;
let items = [];
let activeFilter = 'all';
let showDone = true;

// DOM Elements
const userBtn = document.getElementById('userBtn');
const userBadge = document.getElementById('userBadge');
const userNameLabel = document.getElementById('userNameLabel');
const userModal = document.getElementById('userModal');
const userForm = document.getElementById('userForm');
const userNameInput = document.getElementById('userNameInput');

const listTabs = document.getElementById('listTabs');
const addListBtn = document.getElementById('addListBtn');
const listModal = document.getElementById('listModal');
const newListForm = document.getElementById('newListForm');
const newListInput = document.getElementById('newListInput');
const cancelListBtn = document.getElementById('cancelListBtn');

const filterSelect = document.getElementById('filterSelect');
const syncStatus = document.getElementById('syncStatus');

const addItemForm = document.getElementById('addItemForm');
const itemInput = document.getElementById('itemInput');
const addItemBtn = document.getElementById('addItemBtn');
const emptyListHint = document.getElementById('emptyListHint');

const activeItemsEl = document.getElementById('activeItems');
const doneSection = document.getElementById('doneSection');
const doneItemsEl = document.getElementById('doneItems');
const doneCountEl = document.getElementById('doneCount');
const toggleDoneBtn = document.getElementById('toggleDoneBtn');
const doneChevron = document.getElementById('doneChevron');

function getUserColor(name = '') {
  const palette = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#f472b6'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

function getInitial(name = '?') {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function updateUserUI() {
  if (!currentUser) {
    userModal.classList.remove('hidden');
    return;
  }
  userNameLabel.textContent = currentUser;
  userBadge.textContent = getInitial(currentUser);
  userBadge.style.background = getUserColor(currentUser);
}

function updateInputAvailability() {
  const hasList = Boolean(activeListId);
  itemInput.disabled = !hasList;
  addItemBtn.disabled = !hasList;
  emptyListHint.classList.toggle('hidden', hasList);
}

// Abgehakte Einträge älter als 48 Std. löschen
async function cleanupOldCheckedItems() {
  const cutoff = new Date(Date.now() - FORTY_EIGHT_HOURS_MS).toISOString();
  await db
    .from('items')
    .delete()
    .eq('is_checked', true)
    .lt('checked_at', cutoff);
}

async function loadLists() {
  const { data, error } = await db
    .from('lists')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('loadLists error:', error);
    syncStatus.textContent = 'Offline / Fehler';
    updateInputAvailability();
    return;
  }

  lists = data || [];
  if (!activeListId || !lists.some((l) => l.id === activeListId)) {
    activeListId = lists[0]?.id || null;
    if (activeListId) {
      localStorage.setItem('todo_active_list', activeListId);
    } else {
      localStorage.removeItem('todo_active_list');
    }
  }
  syncStatus.textContent = 'Live';
  renderLists();
  updateInputAvailability();
}

async function loadItems() {
  if (!activeListId) {
    items = [];
    renderItems();
    return;
  }
  const { data, error } = await db
    .from('items')
    .select('*')
    .eq('list_id', activeListId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('loadItems error:', error);
    syncStatus.textContent = 'Offline / Fehler';
    return;
  }

  items = data || [];
  syncStatus.textContent = 'Live';
  updateFilterOptions();
  renderItems();
}

function renderLists() {
  listTabs.innerHTML = '';
  lists.forEach((list) => {
    const btn = document.createElement('button');
    btn.className = `list-tab ${list.id === activeListId ? 'active' : ''}`;
    btn.textContent = list.name;
    btn.onclick = () => {
      activeListId = list.id;
      localStorage.setItem('todo_active_list', activeListId);
      renderLists();
      updateInputAvailability();
      loadItems();
    };
    listTabs.appendChild(btn);
  });
}

function updateFilterOptions() {
  const names = new Set();
  if (currentUser) names.add(currentUser);
  items.forEach((item) => {
    if (item.created_by) names.add(item.created_by);
    if (item.checked_by) names.add(item.checked_by);
  });

  const previous = activeFilter;
  filterSelect.innerHTML = '<option value="all">Alle Einträge</option>';
  [...names].sort().forEach((name) => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name === currentUser ? `${name} (ich)` : name;
    filterSelect.appendChild(opt);
  });

  if ([...names].includes(previous)) {
    filterSelect.value = previous;
  } else {
    activeFilter = 'all';
    filterSelect.value = 'all';
  }
}

function createItemElement(item) {
  const li = document.createElement('li');
  li.className = `item ${item.is_checked ? 'done' : ''}`;

  const checkbox = document.createElement('div');
  checkbox.className = 'checkbox';
  checkbox.textContent = item.is_checked ? '✓' : '';

  const title = document.createElement('span');
  title.className = 'item-title';
  title.textContent = item.title;

  const badges = document.createElement('div');
  badges.className = 'item-badges';

  const creatorBadge = document.createElement('span');
  creatorBadge.className = 'badge badge-sm';
  creatorBadge.textContent = getInitial(item.created_by);
  creatorBadge.style.background = getUserColor(item.created_by);
  creatorBadge.title = `Eingetragen von ${item.created_by}`;
  badges.appendChild(creatorBadge);

  if (item.is_checked && item.checked_by && item.checked_by !== item.created_by) {
    const checkerBadge = document.createElement('span');
    checkerBadge.className = 'badge badge-sm';
    checkerBadge.textContent = getInitial(item.checked_by);
    checkerBadge.style.background = getUserColor(item.checked_by);
    checkerBadge.title = `Abgehakt von ${item.checked_by}`;
    badges.appendChild(checkerBadge);
  }

  li.append(checkbox, title, badges);
  li.onclick = () => toggleItem(item);
  return li;
}

function renderItems() {
  const filtered = items.filter((item) => {
    if (activeFilter === 'all') return true;
    return item.created_by === activeFilter || item.checked_by === activeFilter;
  });

  const active = filtered.filter((i) => !i.is_checked);
  const done = filtered
    .filter((i) => i.is_checked)
    .sort((a, b) => new Date(b.checked_at) - new Date(a.checked_at));

  activeItemsEl.innerHTML = '';
  active.forEach((item) => activeItemsEl.appendChild(createItemElement(item)));

  doneCountEl.textContent = done.length;
  doneSection.classList.toggle('hidden', done.length === 0);
  doneItemsEl.classList.toggle('hidden', !showDone);
  doneChevron.textContent = showDone ? '▾' : '▸';

  doneItemsEl.innerHTML = '';
  done.forEach((item) => doneItemsEl.appendChild(createItemElement(item)));
}

async function toggleItem(item) {
  const nowChecked = !item.is_checked;
  const payload = {
    is_checked: nowChecked,
    checked_by: nowChecked ? currentUser : null,
    checked_at: nowChecked ? new Date().toISOString() : null,
  };

  await db.from('items').update(payload).eq('id', item.id);
}

// Event Listeners
addItemForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = itemInput.value.trim();
  if (!title || !activeListId || !currentUser) return;

  itemInput.value = '';
  const { error } = await db.from('items').insert({
    list_id: activeListId,
    title,
    created_by: currentUser,
  });
  if (error) console.error('insert item error:', error);
});

userBtn.addEventListener('click', () => {
  userNameInput.value = currentUser;
  userModal.classList.remove('hidden');
});

userForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = userNameInput.value.trim();
  if (!name) return;
  currentUser = name;
  localStorage.setItem('todo_user_name', name);
  userModal.classList.add('hidden');
  updateUserUI();
  updateFilterOptions();
});

addListBtn.addEventListener('click', () => {
  newListInput.value = '';
  listModal.classList.remove('hidden');
});

cancelListBtn.addEventListener('click', () => {
  listModal.classList.add('hidden');
});

newListForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = newListInput.value.trim();
  if (!name) return;
  listModal.classList.add('hidden');

  const { data, error } = await db.from('lists').insert({ name }).select().single();
  if (error) {
    console.error('insert list error:', error);
    return;
  }
  if (data) {
    activeListId = data.id;
    localStorage.setItem('todo_active_list', activeListId);
    await loadLists();
    await loadItems();
  }
});

filterSelect.addEventListener('change', (e) => {
  activeFilter = e.target.value;
  renderItems();
});

toggleDoneBtn.addEventListener('click', () => {
  showDone = !showDone;
  renderItems();
});

// Realtime Subscriptions
db.channel('todo-changes')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'lists' }, () => {
    loadLists();
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => {
    loadItems();
  })
  .subscribe();

// Service Worker registrieren
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

// Start
(async function init() {
  updateUserUI();
  updateInputAvailability();
  await cleanupOldCheckedItems();
  await loadLists();
  await loadItems();
})();
