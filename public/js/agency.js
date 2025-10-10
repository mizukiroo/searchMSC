let currentUser;
let excursionsData = [];
let guidesData = [];
let objectsData = [];

document.addEventListener("DOMContentLoaded", async () => {
  try {
    currentUser = JSON.parse(localStorage.getItem("user"));
  } catch (err) {
    console.error("Failed to parse stored user:", err);
    currentUser = null;
  }

  if (!currentUser || currentUser.role_code !== "AGENCY") {
    window.location.href = "/login.html";
    return;
  }

  initializeAgencyInfo();
  await loadAgencyData();

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  const filterSelect = document.getElementById("excursionsFilter");
  if (filterSelect) {
    filterSelect.addEventListener("change", loadExcursions);
  }

  const createForm = document.getElementById("createExcursionForm");
  if (createForm) {
    createForm.addEventListener("submit", createExcursion);
  }

  const searchObjects = document.getElementById("searchObjects");
  if (searchObjects) {
    searchObjects.addEventListener("input", filterObjects);
  }

  const guideAccountForm = document.getElementById("createGuideAccountForm");
  if (guideAccountForm) {
    guideAccountForm.addEventListener("submit", createGuideAccount);
  }

  const logoutButton = document.getElementById("logout");
  if (logoutButton) {
    logoutButton.addEventListener("click", () => {
      localStorage.removeItem("user");
      window.location.href = "/login.html";
    });
  }
});

function initializeAgencyInfo() {
  const nameEl = document.getElementById("agencyName");
  const emailEl = document.getElementById("agencyEmail");

  if (nameEl) nameEl.textContent = currentUser.display_name || "";
  if (emailEl) emailEl.textContent = currentUser.email || "";
}

async function loadAgencyData() {
  await Promise.all([
    loadExcursions(),
    loadGuides(),
    loadObjects(),
    updateStats()
  ]);
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(content => content.classList.remove("active"));

  const activeButton = document.querySelector(`[data-tab="${tabName}"]`);
  const activeContent = document.getElementById(`${tabName}Tab`);

  if (activeButton) activeButton.classList.add("active");
  if (activeContent) activeContent.classList.add("active");

  if (tabName === "guides") {
    loadGuidesList();
  }
}

async function loadExcursions() {
  try {
    const res = await fetch(`/api/agency/${currentUser.id}/excursions`);
    if (!res.ok) {
      throw new Error("Failed to load excursions");
    }

    const data = await res.json();
    excursionsData = Array.isArray(data) ? data : [];
    renderExcursionsGrid();
  } catch (error) {
    console.error("Failed to load excursions:", error);
  }
}

function renderExcursionsGrid() {
  const grid = document.getElementById("excursionsGrid");
  if (!grid) return;

  const filterSelect = document.getElementById("excursionsFilter");
  const filter = filterSelect ? filterSelect.value : "all";

  let filteredData = Array.isArray(excursionsData) ? [...excursionsData] : [];
  const now = new Date();

  if (filter === "upcoming") {
    filteredData = filteredData.filter(ex => new Date(ex.date) > now);
  } else if (filter === "past") {
    filteredData = filteredData.filter(ex => new Date(ex.date) <= now);
  }

  if (!filteredData.length) {
    grid.innerHTML = `
      <div class="no-results">
        <p><i class="fas fa-map-marked-alt fa-2x"></i></p>
        <p>No excursions yet</p>
        <p>Create a new excursion to see it here.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = "";

  filteredData.forEach(excursion => {
    const card = document.createElement("div");
    card.className = "excursion-card";

    const excursionDate = excursion.date ? new Date(excursion.date) : null;
    const bookingsCount = Number(excursion.bookings_count) || 0;
    const objectsCount = Number(excursion.objects_count) || 0;
    const priceValue = excursion.price !== null && excursion.price !== undefined ? Number(excursion.price) : null;

    const priceLabel = priceValue !== null ? `${priceValue.toLocaleString('ru-RU')} RUB` : "Free";
    const dateLabel = excursionDate && !Number.isNaN(excursionDate.getTime())
      ? excursionDate.toLocaleDateString('ru-RU')
      : "N/A";

    card.innerHTML = `
      <div class="excursion-card-header">
        <h3>${escapeHtml(excursion.title || "Untitled")}</h3>
        <span class="excursion-date">${dateLabel}</span>
      </div>
      <div class="excursion-card-body">
        <p><strong>Guide:</strong> ${escapeHtml(excursion.guide_name || "Not assigned")}</p>
        <p><strong>Participants:</strong> ${bookingsCount}</p>
        <p><strong>Objects:</strong> ${objectsCount}</p>
        <p><strong>Price:</strong> ${priceLabel}</p>
      </div>
      <div class="excursion-card-actions">
        <button class="btn-small btn-secondary btn-excursion-details" data-excursion-id="${excursion.id}">
          <i class="fas fa-users"></i> Participants
        </button>
        <button class="btn-small btn-danger btn-delete-excursion" data-excursion-id="${excursion.id}">
          <i class="fas fa-trash"></i> Delete
        </button>
      </div>
      <div class="excursion-details" id="excursionDetails-${excursion.id}" style="display: none;">
        <div class="excursion-participants" data-loaded="false">
          <p class="muted">Loading...</p>
        </div>
      </div>
    `;

    const detailsButton = card.querySelector(".btn-excursion-details");
    if (detailsButton) {
      detailsButton.addEventListener("click", () => toggleExcursionDetails(Number(detailsButton.dataset.excursionId)));
    }

    const deleteButton = card.querySelector(".btn-delete-excursion");
    if (deleteButton) {
      deleteButton.addEventListener("click", () => deleteExcursion(Number(deleteButton.dataset.excursionId)));
    }

    grid.appendChild(card);
  });
}


async function toggleExcursionDetails(excursionId) {
  const details = document.getElementById(`excursionDetails-${excursionId}`);
  if (!details) return;

  const container = details.querySelector(".excursion-participants");
  const isHidden = details.style.display === "none" || !details.style.display;

  if (isHidden) {
    details.style.display = "block";
    if (container && container.dataset.loaded !== "true") {
      await loadExcursionParticipants(excursionId, container);
    }
  } else {
    details.style.display = "none";
  }
}

async function loadExcursionParticipants(excursionId, container) {
  container.innerHTML = '<p class="muted">Loading...</p>';

  try {
    const res = await fetch(`/api/agency/excursions/${excursionId}/bookings?agency_id=${currentUser.id}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data && data.error ? data.error : "Unable to load participants");
    }

    if (!Array.isArray(data) || data.length === 0) {
      container.innerHTML = '<p class="muted">Участников пока нет</p>';
      return;
    }

    container.innerHTML = data.map(item => `
      <div class="participant-item">
        <div class="participant-info">
          <div class="participant-name">${escapeHtml(item.display_name || "Без имени")}</div>
          <div class="participant-email">${escapeHtml(item.email || "")}</div>
        </div>
        <div class="participant-actions">
          <span class="participant-date">${item.booked_at ? new Date(item.booked_at).toLocaleString('ru-RU') : ''}</span>
        </div>
      </div>
    `).join("\n");
  } catch (error) {
    console.error("Failed to load excursion participants:", error);
    container.innerHTML = '<p class="error">Не удалось загрузить участников</p>';
  }
}



function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("ru-RU");
}

function escapeHtml(value) {
  if (!value) return "";
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

async function loadGuides() {
  try {
    const res = await fetch("/api/users?role=GUIDE");
    if (!res.ok) {
      throw new Error("Failed to load guides");
    }

    const data = await res.json();
    guidesData = Array.isArray(data)
      ? data.map(guide => ({ ...guide, id: Number(guide.id) }))
      : [];

    populateGuidesSelect();

    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab && activeTab.dataset.tab === 'guides') {
      loadGuidesList();
    }
  } catch (error) {
    console.error("Failed to load guides:", error);
  }
}

function populateGuidesSelect() {
  const select = document.getElementById("excursionGuide");
  if (!select) return;

  select.innerHTML = '<option value="">Выберите гида</option>';

  guidesData.forEach(guide => {
    const option = document.createElement("option");
    option.value = guide.id ?? '';
    option.textContent = guide.display_name || guide.email || '';
    select.appendChild(option);
  });
}

function loadGuidesList() {
  const container = document.getElementById("guidesList");
  if (!container) return;

  if (!guidesData.length) {
    container.innerHTML = `
      <div class="no-results">
        <p><i class="fas fa-users fa-2x"></i></p>
        <p>Пока нет ни одного гида</p>
        <p>Создайте аккаунт, чтобы он появился в списке</p>
      </div>
    `;
    return;
  }

  container.innerHTML = "";

  guidesData.forEach(guide => {
    const card = document.createElement("div");
    card.className = "guide-card";
    card.innerHTML = `
      <div class="guide-info">
        <h4>${escapeHtml(guide.display_name || "Без имени")}</h4>
        <p>${escapeHtml(guide.email || "")}</p>
      </div>
      <div class="guide-actions">
        <button class="btn-small btn-danger" data-guide-id="${guide.id}">
          <i class="fas fa-user-minus"></i> Удалить роль
        </button>
      </div>
    `;

    const removeButton = card.querySelector("button[data-guide-id]");
    if (removeButton) {
      removeButton.addEventListener("click", () => removeGuideRole(Number(removeButton.dataset.guideId), guide.display_name || guide.email || "гид"));
    }

    container.appendChild(card);
  });
}

async function createGuideAccount(event) {
  event.preventDefault();

  const displayName = document.getElementById("newGuideName").value.trim();
  const email = document.getElementById("newGuideEmail").value.trim();
  const password = document.getElementById("newGuidePassword").value.trim();

  if (!displayName || !email || !password) {
    alert("Введите имя, email и пароль гида");
    return;
  }

  try {
    const res = await fetch('/api/agency/guides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: displayName, email, password })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data && data.error ? data.error : 'Не удалось создать гида');
    }

    const form = document.getElementById("createGuideAccountForm");
    if (form) form.reset();

    await loadGuides();
    loadGuidesList();
    populateGuidesSelect();

    alert("Аккаунт гида создан");
  } catch (error) {
    console.error('Ошибка создания гида:', error);
    alert(error.message || 'Не удалось создать гида');
  }
}

async function removeGuideRole(userId, userName) {
  if (!confirm(`Снять роль гида у пользователя "${userName}"?`)) {
    return;
  }

  try {
    const res = await fetch(`/api/agency/guides/${userId}`, {
      method: 'DELETE'
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data && data.error ? data.error : 'Не удалось изменить роль гида');
    }

    await loadGuides();
    loadGuidesList();
    populateGuidesSelect();

    alert(`Роль гида удалена у пользователя "${userName}"`);
  } catch (error) {
    console.error('Ошибка изменения роли гида:', error);
    alert(error.message || 'Не удалось изменить роль гида');
  }
}

async function loadObjects() {
  try {
    const res = await fetch("/api/objects?q=");
    if (!res.ok) {
      throw new Error("Failed to load objects");
    }

    objectsData = await res.json();
    renderObjectsList();
  } catch (error) {
    console.error("Failed to load objects:", error);
  }
}

function renderObjectsList() {
  const container = document.getElementById("objectsList");
  if (!container) return;

  container.innerHTML = "";

  (objectsData || []).slice(0, 50).forEach(obj => {
    const label = document.createElement("label");
    label.className = "object-checkbox";
    label.innerHTML = `
      <input type="checkbox" name="excursionObjects" value="${obj.id}">
      <span class="checkbox-label">
        <strong>${escapeHtml(obj.name || "Без названия")}</strong>
        <span class="object-details">${escapeHtml(obj.district || '')} ${escapeHtml(obj.category || '')}</span>
      </span>
    `;
    container.appendChild(label);
  });
}

function filterObjects() {
  const searchTerm = (document.getElementById("searchObjects")?.value || "").toLowerCase();
  document.querySelectorAll('.object-checkbox').forEach(checkbox => {
    const text = checkbox.textContent.toLowerCase();
    checkbox.style.display = text.includes(searchTerm) ? 'block' : 'none';
  });
}

async function createExcursion(event) {
  event.preventDefault();

  const selectedObjects = Array.from(document.querySelectorAll('input[name="excursionObjects"]:checked'))
    .map(cb => Number(cb.value))
    .filter(value => !Number.isNaN(value) && value > 0);

  const title = document.getElementById("excursionTitle").value.trim();
  const description = document.getElementById("excursionDescription").value.trim();
  const guideRaw = document.getElementById("excursionGuide").value;
  const dateValue = document.getElementById("excursionDate").value;
  const priceRaw = document.getElementById("excursionPrice").value.trim();

  if (!title || !dateValue) {
    alert("Название и дата экскурсии обязательны");
    return;
  }

  const guideId = guideRaw ? Number(guideRaw) : null;
  if (guideRaw && Number.isNaN(guideId)) {
    alert("Некорректно выбран гид");
    return;
  }

  const priceValue = priceRaw ? Number(priceRaw) : 0;
  if (Number.isNaN(priceValue) || priceValue < 0) {
    alert("Некорректное значение стоимости");
    return;
  }

  const payload = {
    title,
    description: description || null,
    guide_id: guideId,
    agency_id: currentUser.id,
    date: dateValue,
    price: priceValue,
    objects: Array.from(new Set(selectedObjects))
  };

  try {
    const res = await fetch("/api/agency/excursions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const result = await res.json();
    if (!res.ok || !result.success) {
      throw new Error(result && result.error ? result.error : "Не удалось создать экскурсию");
    }

    event.target.reset();
    document.querySelectorAll('input[name="excursionObjects"]').forEach(cb => (cb.checked = false));

    await Promise.all([loadExcursions(), updateStats()]);
    switchTab('excursions');
    alert("Экскурсия успешно создана");
  } catch (error) {
    console.error("Ошибка создания экскурсии:", error);
    alert(error.message || "Не удалось создать экскурсию");
  }
}

async function deleteExcursion(excursionId) {
  if (!confirm("Удалить экскурсию?")) {
    return;
  }

  try {
    const res = await fetch(`/api/agency/excursions/${excursionId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agency_id: currentUser.id })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data && data.error ? data.error : 'Не удалось удалить экскурсию');
    }

    await Promise.all([loadExcursions(), updateStats()]);
    alert("Экскурсия удалена");
  } catch (error) {
    console.error('Ошибка удаления экскурсии:', error);
    alert(error.message || 'Не удалось удалить экскурсию');
  }
}

async function updateStats() {
  try {
    const res = await fetch(`/api/agency/${currentUser.id}/stats`);
    if (!res.ok) {
      throw new Error("Failed to load stats");
    }

    const stats = await res.json();
    document.getElementById("totalExcursions").textContent = Number(stats.total_excursions || 0);
    document.getElementById("totalBookings").textContent = Number(stats.total_bookings || 0);
    document.getElementById("totalRevenue").textContent = `${Number(stats.total_revenue || 0).toLocaleString('ru-RU')} ₽`;
  } catch (error) {
    console.error("Failed to load agency stats:", error);
  }
}
