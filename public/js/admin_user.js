let currentUser = null;
const allowedRoles = new Set(["ADMIN_USER", "ADMIN_SUPER"]);
let currentSearch = "";

document.addEventListener("DOMContentLoaded", () => {
  try {
    const stored = localStorage.getItem("user");
    if (!stored) {
      redirectToLogin();
      return;
    }
    currentUser = JSON.parse(stored);
  } catch (err) {
    console.error("Failed to parse stored user", err);
    redirectToLogin();
    return;
  }

  if (!allowedRoles.has(currentUser.role_code)) {
    redirectToLogin();
    return;
  }

  const info = document.getElementById("adminInfo");
  if (info) {
    info.textContent = `${currentUser.display_name} · ${currentUser.email}`;
  }

  setupHandlers();
  loadUsers();
  loadExcursions();
});

function redirectToLogin() {
  localStorage.removeItem("user");
  window.location.href = "../login.html";
}

function setupHandlers() {
  const logoutBtn = document.getElementById("logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("user");
      window.location.href = "../login.html";
    });
  }

  const searchInput = document.getElementById("userSearch");
  const searchBtn = document.getElementById("userSearchBtn");
  const resetBtn = document.getElementById("userResetBtn");

  if (searchBtn && searchInput) {
    searchBtn.addEventListener("click", () => {
      currentSearch = searchInput.value.trim();
      loadUsers();
    });
  }

  if (resetBtn && searchInput) {
    resetBtn.addEventListener("click", () => {
      searchInput.value = "";
      currentSearch = "";
      loadUsers();
    });
  }

  if (searchInput) {
    searchInput.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        currentSearch = searchInput.value.trim();
        loadUsers();
      }
    });
  }
}

function authHeaders(extra = {}) {
  return Object.assign({}, extra, { "X-User-Id": currentUser.id });
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ru-RU");
}

function formatPrice(value) {
  if (value === null || value === undefined) return "—";
  const number = Number(value);
  if (Number.isNaN(number)) return "—";
  return `${number.toFixed(2)}`;
}

async function loadUsers() {
  const tbody = document.getElementById("usersTableBody");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';
  try {
    const url = new URL(window.location.origin + "/api/admin/user/users");
    if (currentSearch) {
      url.searchParams.set("search", currentSearch);
    }
    const res = await fetch(url.pathname + url.search, { headers: authHeaders() });
    const data = await parseJson(res);
    renderUsers(tbody, data);
  } catch (err) {
    console.error("Failed to load users", err);
    tbody.innerHTML = '<tr><td colspan="7">Error loading users</td></tr>';
  }
}

function renderUsers(tbody, records) {
  if (!Array.isArray(records) || records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7">No users found</td></tr>';
    return;
  }

  const rows = records
    .map(record => {
      const blocked = record.blocked_until ? formatDate(record.blocked_until) : "—";
      const created = record.created_at ? formatDate(record.created_at) : "—";
      return `<tr>
        <td>${record.id}</td>
        <td>${escapeHtml(record.display_name || "")}</td>
        <td>${escapeHtml(record.email || "")}</td>
        <td>${record.is_active ? "active" : "inactive"}</td>
        <td>${blocked}</td>
        <td>${created}</td>
        <td class="actions">
          <button data-id="${record.id}" class="btn-delete-user">Delete</button>
        </td>
      </tr>`;
    })
    .join("");

  tbody.innerHTML = rows;
  tbody.querySelectorAll("button.btn-delete-user").forEach(button => {
    button.addEventListener("click", () => handleDeleteUser(button.dataset.id));
  });
}

async function loadExcursions() {
  const tbody = document.getElementById("excursionsTableBody");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="8">Loading...</td></tr>';
  try {
    const res = await fetch("/api/admin/user/excursions", { headers: authHeaders() });
    const data = await parseJson(res);
    renderExcursions(tbody, data);
  } catch (err) {
    console.error("Failed to load excursions", err);
    tbody.innerHTML = '<tr><td colspan="8">Error loading excursions</td></tr>';
  }
}

function renderExcursions(tbody, records) {
  if (!Array.isArray(records) || records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8">No excursions found</td></tr>';
    return;
  }

  const rows = records
    .map(record => {
      const date = record.date ? formatDate(record.date) : "—";
      const created = record.created_at ? formatDate(record.created_at) : "—";
      return `<tr>
        <td>${record.id}</td>
        <td>${escapeHtml(record.title || "")}</td>
        <td>${date}</td>
        <td>${formatPrice(record.price)}</td>
        <td>${escapeHtml(record.guide_name || "—")}</td>
        <td>${escapeHtml(record.agency_name || "—")}</td>
        <td>${created}</td>
        <td class="actions">
          <button data-id="${record.id}" class="btn-delete-excursion">Delete</button>
        </td>
      </tr>`;
    })
    .join("");

  tbody.innerHTML = rows;
  tbody.querySelectorAll("button.btn-delete-excursion").forEach(button => {
    button.addEventListener("click", () => handleDeleteExcursion(button.dataset.id));
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

async function handleDeleteUser(id) {
  if (!confirm(`Delete user #${id}?`)) {
    return;
  }
  try {
    const res = await fetch(`/api/admin/user/users/${id}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    await parseJson(res);
    loadUsers();
  } catch (err) {
    console.error("Failed to delete user", err);
    alert(err.message || "Failed to delete user");
  }
}

async function handleDeleteExcursion(id) {
  if (!confirm(`Delete excursion #${id}?`)) {
    return;
  }
  try {
    const res = await fetch(`/api/admin/user/excursions/${id}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    await parseJson(res);
    loadExcursions();
  } catch (err) {
    console.error("Failed to delete excursion", err);
    alert(err.message || "Failed to delete excursion");
  }
}

async function parseJson(response) {
  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    throw new Error("Server returned malformed response");
  }
  if (!response.ok) {
    const message = data && data.error ? data.error : "Request failed";
    throw new Error(message);
  }
  return data;
}
