let currentUser = null;
let excursions = [];

function escapeHtml(value) {
  if (!value) return "";
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char] || char));
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    const raw = localStorage.getItem("user");
    currentUser = raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error("Failed to parse stored user", err);
    currentUser = null;
  }

  if (!currentUser || currentUser.role_code !== "GUIDE") {
    window.location.href = "/login.html";
    return;
  }

  initializeGuideInfo();
  await loadGuideExcursions();

  const form = document.getElementById("guideExcursionForm");
  if (form) {
    form.addEventListener("submit", saveExcursionDetails);
  }

  const logoutBtn = document.getElementById("logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("user");
      window.location.href = "/login.html";
    });
  }
});

function initializeGuideInfo() {
  document.getElementById("guideName").textContent = currentUser.display_name || "";
  document.getElementById("guideEmail").textContent = currentUser.email || "";
}

async function loadGuideExcursions() {
  try {
    const res = await fetch(`/api/guide/${currentUser.id}/excursions`);
    if (!res.ok) {
      throw new Error("Failed to load excursions");
    }

    const data = await res.json();
    excursions = Array.isArray(data) ? data : [];
    renderExcursionsList();
  } catch (error) {
    console.error("Failed to load excursions:", error);
  }
}

function renderExcursionsList() {
  const container = document.getElementById("guideExcursionsList");
  if (!container) return;

  if (!excursions.length) {
    container.innerHTML = `
      <div class="no-results">
        <p><i class="fas fa-map-marked-alt fa-2x"></i></p>
        <p>Экскурсии не назначены</p>
      </div>
    `;
    return;
  }

  container.innerHTML = excursions.map(ex => {
    const excursionDate = ex.date ? new Date(ex.date) : null;
    const dateLabel = excursionDate && !Number.isNaN(excursionDate.getTime())
      ? excursionDate.toLocaleString("ru-RU")
      : "—";
    const bookingsCount = Number(ex.bookings_count) || 0;
    const priceLabel = ex.price !== null && ex.price !== undefined
      ? Number(ex.price).toLocaleString("ru-RU") + " ₽"
      : "Бесплатно";
    const description = ex.description ? escapeHtml(ex.description) : "Описание отсутствует";

    return `
      <div class="excursion-card guide-card" data-excursion-id="${ex.id}">
        <div class="excursion-card-header">
          <h3>${escapeHtml(ex.title || "Без названия")}</h3>
          <span class="excursion-date">${dateLabel}</span>
        </div>
        <div class="excursion-card-body">
          <p><strong>Стоимость:</strong> ${priceLabel}</p>
          <p><strong>Записано участников:</strong> ${bookingsCount}</p>
          <p><strong>Описание:</strong> ${description}</p>
        </div>
        <div class="excursion-card-actions">
          <button class="btn-small btn-secondary" data-action="open" data-excursion-id="${ex.id}">
            <i class="fas fa-folder-open"></i> Открыть
          </button>
        </div>
      </div>
    `;
  }).join("\n");

  container.querySelectorAll('[data-action="open"]').forEach(btn => {
    btn.addEventListener("click", () => openExcursionDetails(Number(btn.dataset.excursionId)));
  });
}

function openExcursionDetails(excursionId) {
  const excursion = excursions.find(ex => Number(ex.id) === Number(excursionId));
  if (!excursion) return;

  const detailsBlock = document.getElementById("excursionDetails");
  if (!detailsBlock) return;

  detailsBlock.style.display = "block";

  document.getElementById("guideExcursionId").value = excursion.id;
  document.getElementById("guideExcursionTitle").value = excursion.title || "";
  document.getElementById("guideExcursionDescription").value = excursion.description || "";

  loadExcursionParticipantsForGuide(excursion.id);
}

async function loadExcursionParticipantsForGuide(excursionId) {
  const container = document.getElementById("guideParticipantsList");
  if (!container) return;

  container.innerHTML = '<p class="muted">Загрузка...</p>';

  try {
    const res = await fetch(`/api/guide/excursions/${excursionId}/participants`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data && data.error ? data.error : "Не удалось получить участников");
    }

    if (!Array.isArray(data) || data.length === 0) {
      container.innerHTML = '<p class="muted">Пока нет записавшихся участников</p>';
      return;
    }

    container.innerHTML = data.map(item => `
      <div class="participant-item" data-booking-id="${item.id}">
        <div class="participant-info">
          <div class="participant-name">${escapeHtml(item.display_name || "Без имени")}</div>
          <div class="participant-email">${escapeHtml(item.email || "")}</div>
        </div>
        <div class="participant-actions">
          <label>
            <input type="checkbox" class="participant-attended" ${item.attended ? "checked" : ""} data-booking-id="${item.id}">
            Посещение отмечено
          </label>
        </div>
      </div>
    `).join("\n");

    container.querySelectorAll('.participant-attended').forEach(checkbox => {
      checkbox.addEventListener("change", () => toggleParticipantAttendance(checkbox));
    });
  } catch (error) {
    console.error("Ошибка загрузки участников:", error);
    container.innerHTML = '<p class="error">Не удалось загрузить участников</p>';
  }
}

async function toggleParticipantAttendance(checkbox) {
  const bookingId = Number(checkbox.dataset.bookingId);
  if (Number.isNaN(bookingId)) {
    return;
  }

  try {
    const res = await fetch(`/api/guide/bookings/${bookingId}/attendance`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attended: checkbox.checked })
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data && data.error ? data.error : 'Не удалось обновить посещение');
    }
  } catch (error) {
    console.error('Ошибка обновления посещения:', error);
    alert(error.message || 'Не удалось обновить посещение');
    checkbox.checked = !checkbox.checked;
  }
}

async function saveExcursionDetails(event) {
  event.preventDefault();

  const excursionId = Number(document.getElementById("guideExcursionId").value);
  const title = document.getElementById("guideExcursionTitle").value.trim();
  const description = document.getElementById("guideExcursionDescription").value.trim();

  if (Number.isNaN(excursionId)) {
    alert("Экскурсия не выбрана");
    return;
  }

  if (!title) {
    alert("Название не может быть пустым");
    return;
  }

  try {
    const res = await fetch(`/api/guide/excursions/${excursionId}/description`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data && data.error ? data.error : 'Не удалось сохранить изменения');
    }

    const excursion = excursions.find(ex => Number(ex.id) === excursionId);
    if (excursion) {
      excursion.title = title;
      excursion.description = description;
    }

    renderExcursionsList();
    alert("Изменения сохранены");
  } catch (error) {
    console.error('Ошибка сохранения экскурсии:', error);
    alert(error.message || 'Не удалось сохранить изменения');
  }
}
