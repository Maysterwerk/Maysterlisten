const SUPABASE_URL = 'https://dzntzkscfvoftwvdnoau.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_Gjrz3XCmveBp6A8t_uj9kQ_37QgYP73';
const REST_URL = `${SUPABASE_URL}/rest/v1`;

function getActiveKey() {
  return (localStorage.getItem('todo_api_key_override') || '').trim() || DEFAULT_SUPABASE_KEY;
}

async function restRequest(path, { method = 'GET', body, prefer } = {}) {
  const key = getActiveKey();
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (prefer) headers.Prefer = prefer;

  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${REST_URL}${path}${sep}apikey=${encodeURIComponent(key)}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

let currentUser = localStorage.getItem('todo_user_name') || '';
let lists = [];
let activeListId = localStorage.getItem('todo_active_list') || null;
let items = [];
let activeFilter = 'all';
let showDone = true;

const userBtn = document.getElementById('userBtn');
const userBadge = document.getElementById('userBadge');
const userNameLabel = document.getElementById('userNameLabel');
const userModal = document.getElementById('userModal');
const userForm = document.getElementById('userForm');
const userNameInput = document.getElementById('userNameInput');
const apiKeyInput = document.getElementById('apiKeyInput');
const cancelUserBtn = document.getElementById('cancelUserBtn');

const listTabs = document.getElementById('listTabs');
const editListBtn = document.getElementById('editListBtn');
const deleteListBtn = document.getElementById('deleteListBtn');
const addListBtn = document.getElementById('addListBtn');

const listModal = document.getElementById('listModal');
const newListForm = document.getElementById('newListForm');
const newListInput = document.getElementById('newListInput');
const newListAutoDelete = document.getElementById('newListAutoDelete');
const cancelListBtn = document.getElementById('cancelListBtn');

const editListModal = document.getElementById('editListModal');
const editListForm = document.getElementById('editListForm');
const editListNameInput = document.getElementById('editListNameInput');
const editListAutoDelete = document.getElementById('editListAutoDelete');
const cancelEditListBtn = document.getElementById('cancelEditListBtn');

const filterSelect = document.getElementById('filterSelect');
const syncStatus = document.getElementById('syncStatus');
const errorBox = document.getElementById('errorBox');

const addItemForm = document.getElementById('addItemForm');
const itemQtyInput = document.getElementById('itemQtyInput');
const itemInput = document.getElementById('itemInput');
const addItemBtn = document.getElementById('addItemBtn');
const emptyListHint = document.getElementById('emptyListHint');

const activeItemsEl = document.getElementById('activeItems');
const doneSection = document.getElementById('doneSection');
const doneItemsEl = document.getElementById('doneItems');
const doneCountEl = document.getElementById('doneCount');
const doneLabelEl = document.getElementById('doneLabel');
const toggleDoneBtn = document.getElementById('toggleDoneBtn');
const doneChevron = document.getElementById('doneChevron');

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
}

function clearError() {
  errorBox.textContent = '';
  errorBox.classList.add('hidden');
}

function getCurrentList() {
  return lists.find((l) => l.id === activeListId) || null;
}

function getDoneLabel(list) {
  const hrs = list ? list.auto_delete_hours : 48;
  if (!hrs || hrs <= 0) return 'Erledigt';
  if (hrs === 168) return 'Erledigt (letzte 7 Tage)';
  return `Erledigt (letzte ${hrs} Std.)`;
}

function parseAutoDeleteValue(val) {
  const n = Number(val);
  return !n || n <= 0 ? null : n;
}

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
    userNameInput.value = '';
    apiKeyInput.value = localStorage.getItem('todo_api_key_override') || '';
    userModal.classList.remove('hidden');
    return;
  }
  userNameLabel.textContent = currentUser;
  userBadge.textContent = getInitial(currentUser);
  userBadge.style.background = getUserColor(currentUser);
}

function updateInputAvailability() {
  const hasList = Boolean(activeListId);
  itemQtyInput.disabled = !hasList;
  itemInput.disabled = !hasList;
  addItemBtn.disabled = !hasList;
  emptyListHint.classList.toggle('hidden', hasList);
  editListBtn.classList.toggle('hidden', !hasList);
  deleteListBtn.classList.toggle('hidden', !hasList);
}

// Prüft jede Liste individuell anhand von auto_delete_hours
async function cleanupOldCheckedItems() {
  for (const list of lists) {
    const hrs = list.auto_delete_hours;
    if (!hrs || hrs <= 0) continue; // null oder 0 = nie automatisch löschen
    const cutoff = encodeURIComponent(
      new Date(Date.now() - hrs * 60 * 60 * 1000).toISOString()
    );
    await restRequest(
      `/items?list_id=eq.${encodeURIComponent(list.id)}&is_checked=eq.true&checked_at=lt.${cutoff}`,
      { method: 'DELETE' }
    );
  }
}

async function loadLists() {
  const data = await restRequest('/lists?select=*&order=created_at.asc');
  lists = data || [];
  if (!activeListId || !lists.some((l) => l.id === activeListId)) {
    activeListId = lists[0]?.id || null;
    if (activeListId) {
      localStorage.setItem('todo_active_list', activeListId);
    } else {
      localStorage.removeItem('todo_active_list');
    }
  }
  renderLists();
  updateInputAvailability();
}

async function loadItems() {
  if (!activeListId) {
    items = [];
    renderItems();
    return;
  }
  const data = await restRequest(
    `/items?select=*&list_id=eq.${encodeURIComponent(activeListId)}&order=created_at.asc`
  );
  items = data || [];
  updateFilterOptions();
  renderItems();
}

function renderLists() {
  listTabs.innerHTML = '';
  lists.forEach((list) => {
    const btn = document.createElement('button');
    btn.className = `list-tab ${list.id === activeListId ? 'active' : ''}`;
    btn.textContent = list.name;
    btn.onclick = async () => {
      activeListId = list.id;
      localStorage.setItem('todo_active_list', activeListId);
      renderLists();
      updateInputAvailability();
      await loadItems();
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

  const main = document.createElement('div');
  main.className = 'item-main';

  const title = document.createElement('span');
  title.className = 'item-title';
  title.textContent = item.title;
  main.appendChild(title);

  if (item.quantity && item.quantity.trim()) {
    const qty = document.createElement('span');
    qty.className = 'item-qty';
    qty.textContent = item.quantity.trim();
    main.appendChild(qty);
  }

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

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'item-delete-btn';
  delBtn.textContent = '×';
  delBtn.title = 'Eintrag löschen';
  delBtn.setAttribute('aria-label', `${item.title} löschen`);
  delBtn.onclick = async (e) => {
    e.stopPropagation();
    await deleteItem(item);
  };

  li.append(checkbox, main, badges, delBtn);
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

  doneLabelEl.textContent = getDoneLabel(getCurrentList());
  doneCountEl.textContent = done.length;
  doneSection.classList.toggle('hidden', done.length === 0);
  doneItemsEl.classList.toggle('hidden', !showDone);
  doneChevron.textContent = showDone ? '▾' : '▸';

  doneItemsEl.innerHTML = '';
  done.forEach((item) => doneItemsEl.appendChild(createItemElement(item)));
}

async function toggleItem(item) {
  const nowChecked = !item.is_checked;
  try {
    await restRequest(`/items?id=eq.${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      body: {
        is_checked: nowChecked,
        checked_by: nowChecked ? currentUser : null,
        checked_at: nowChecked ? new Date().toISOString() : null,
      },
    });
    await loadItems();
  } catch (err) {
    showError(err.message);
  }
}

async function deleteItem(item) {
  try {
    await restRequest(`/items?id=eq.${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    });
    await loadItems();
  } catch (err) {
    showError(err.message);
  }
}

editListBtn.addEventListener('click', () => {
  const currentList = getCurrentList();
  if (!currentList) return;
  editListNameInput.value = currentList.name;
  editListAutoDelete.value = currentList.auto_delete_hours ? String(currentList.auto_delete_hours) : '0';
  editListModal.classList.remove('hidden');
});

cancelEditListBtn.addEventListener('click', () => {
  editListModal.classList.add('hidden');
});

editListForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const currentList = getCurrentList();
  const name = editListNameInput.value.trim();
  if (!currentList || !name) return;

  const auto_delete_hours = parseAutoDeleteValue(editListAutoDelete.value);
  editListModal.classList.add('hidden');

  try {
    await restRequest(`/lists?id=eq.${encodeURIComponent(currentList.id)}`, {
      method: 'PATCH',
      body: { name, auto_delete_hours },
    });
    await loadLists();
    await cleanupOldCheckedItems();
    await loadItems();
  } catch (err) {
    showError(err.message);
  }
});

deleteListBtn.addEventListener('click', async () => {
  const currentList = getCurrentList();
  if (!currentList) return;
  const ok = window.confirm(`Liste „${currentList.name}“ inklusive aller Einträge wirklich löschen?`);
  if (!ok) return;

  try {
    await restRequest(`/lists?id=eq.${encodeURIComponent(currentList.id)}`, {
      method: 'DELETE',
    });
    activeListId = null;
    localStorage.removeItem('todo_active_list');
    await loadLists();
    await loadItems();
  } catch (err) {
    showError(err.message);
  }
});

addItemForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = itemInput.value.trim();
  const quantity = itemQtyInput.value.trim();
  if (!title || !activeListId || !currentUser) return;

  itemInput.value = '';
  itemQtyInput.value = '';

  const payload = {
    list_id: activeListId,
    title,
    created_by: currentUser,
  };
  if (quantity) payload.quantity = quantity;

  try {
    await restRequest('/items', {
      method: 'POST',
      prefer: 'return=minimal',
      body: payload,
    });
    await loadItems();
  } catch (err) {
    showError(err.message);
  }
});

userBtn.addEventListener('click', () => {
  userNameInput.value = currentUser;
  apiKeyInput.value = localStorage.getItem('todo_api_key_override') || '';
  userModal.classList.remove('hidden');
});

cancelUserBtn.addEventListener('click', () => {
  if (currentUser) userModal.classList.add('hidden');
});

userForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = userNameInput.value.trim();
  if (!name) return;
  currentUser = name;
  localStorage.setItem('todo_user_name', name);

  const override = apiKeyInput.value.trim();
  if (override) {
    localStorage.setItem('todo_api_key_override', override);
  } else {
    localStorage.removeItem('todo_api_key_override');
  }

  userModal.classList.add('hidden');
  updateUserUI();
  updateFilterOptions();
  await syncAll();
});

addListBtn.addEventListener('click', () => {
  newListInput.value = '';
  newListAutoDelete.value = '48';
  listModal.classList.remove('hidden');
});

cancelListBtn.addEventListener('click', () => {
  listModal.classList.add('hidden');
});

newListForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = newListInput.value.trim();
  if (!name) return;

  const auto_delete_hours = parseAutoDeleteValue(newListAutoDelete.value);
  listModal.classList.add('hidden');

  try {
    const created = await restRequest('/lists', {
      method: 'POST',
      prefer: 'return=representation',
      body: { name, auto_delete_hours },
    });
    const row = Array.isArray(created) ? created[0] : created;
    if (row?.id) {
      activeListId = row.id;
      localStorage.setItem('todo_active_list', activeListId);
    }
    await loadLists();
    await loadItems();
  } catch (err) {
    showError(err.message);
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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js?v=7');
}

async function syncAll() {
  try {
    await loadLists();
    await loadItems();
    clearError();
    syncStatus.textContent = 'Sync aktiv';
  } catch (err) {
    console.error(err);
    syncStatus.textContent = 'Auth / Fehler';
    showError(err.message || String(err));
  }
}

(async function init() {
  updateUserUI();
  updateInputAvailability();
  await syncAll();
  try {
    await cleanupOldCheckedItems();
    await loadItems();
  } catch (e) {
    console.warn('cleanup skipped:', e);
  }
  setInterval(syncAll, 15000);
})();
