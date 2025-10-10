let currentUser = null;
const allowedRoles = new Set(["ADMIN_AGENCY", "ADMIN_SUPER"]);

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
  loadAgencies();
  loadGuides();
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

  const agencyForm = document.getElementById("createAgencyForm");
  if (agencyForm) {
    agencyForm.addEventListener("submit", handleCreateAgency);
  }

  const guideForm = document.getElementById("createGuideForm");
  if (guideForm) {
    guideForm.addEventListener("submit", handleCreateGuide);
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

function formatStatus(user) {
  return user.is_active ? "active" : "inactive";
}

async function loadAgencies() {
  const tbody = document.getElementById("agenciesTableBody");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';
  try {
    const res = await fetch("/api/admin/agency/agencies", { headers: authHeaders() });
    const data = await parseJson(res);
    renderAccountsTable(tbody, data, "agency");
  } catch (err) {
    console.error("Failed to load agencies", err);
    tbody.innerHTML = '<tr><td colspan="7">Error loading agencies</td></tr>';
  }
}

async function loadGuides() {
  const tbody = document.getElementById("guidesTableBody");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';
  try {
    const res = await fetch("/api/admin/agency/guides", { headers: authHeaders() });
    const data = await parseJson(res);
    renderAccountsTable(tbody, data, "guide");
  } catch (err) {
    console.error("Failed to load guides", err);
    tbody.innerHTML = '<tr><td colspan="7">Error loading guides</td></tr>';
  }
}

function renderAccountsTable(tbody, records, type) {
  if (!Array.isArray(records) || records.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7">No ${type}s found</td></tr>`;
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
        <td>${formatStatus(record)}</td>
        <td>${blocked}</td>
        <td>${created}</td>
        <td class="actions">
          <button data-id="${record.id}" data-type="${type}" class="btn-delete">Delete</button>
        </td>
      </tr>`;
    })
    .join("");

  tbody.innerHTML = rows;
  tbody.querySelectorAll("button.btn-delete").forEach(button => {
    button.addEventListener("click", () => handleDeleteAccount(button.dataset.id, button.dataset.type));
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

async function handleCreateAgency(event) {
  event.preventDefault();
  const displayName = document.getElementById("agencyDisplayName").value.trim();
  const email = document.getElementById("agencyEmail").value.trim();
  const password = document.getElementById("agencyPassword").value.trim();
  const existing = document.getElementById("agencyExistingUser").value.trim();

  const payload = {};
  if (existing) {
    payload.user_id = Number(existing);
    if (!Number.isFinite(payload.user_id)) {
      alert("Existing user id must be a number");
      return;
    }
  } else {
    if (!displayName || !email || !password) {
      alert("Provide display name, email and password for new agency");
      return;
    }
    payload.display_name = displayName;
    payload.email = email;
    payload.password = password;
  }

  submitAccount("/api/admin/agency/agencies", payload, () => {
    document.getElementById("createAgencyForm").reset();
    loadAgencies();
  });
}

async function handleCreateGuide(event) {
  event.preventDefault();
  const displayName = document.getElementById("guideDisplayName").value.trim();
  const email = document.getElementById("guideEmail").value.trim();
  const password = document.getElementById("guidePassword").value.trim();
  const existing = document.getElementById("guideExistingUser").value.trim();

  const payload = {};
  if (existing) {
    payload.user_id = Number(existing);
    if (!Number.isFinite(payload.user_id)) {
      alert("Existing user id must be a number");
      return;
    }
  } else {
    if (!displayName || !email || !password) {
      alert("Provide display name, email and password for new guide");
      return;
    }
    payload.display_name = displayName;
    payload.email = email;
    payload.password = password;
  }

  submitAccount("/api/admin/agency/guides", payload, () => {
    document.getElementById("createGuideForm").reset();
    loadGuides();
  });
}

async function submitAccount(url, payload, onSuccess) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload)
    });
    await parseJson(res);
    onSuccess();
  } catch (err) {
    console.error("Failed to submit account", err);
    alert(err.message || "Failed to save account");
  }
}

async function handleDeleteAccount(id, type) {
  if (!confirm(`Delete ${type} #${id}?`)) {
    return;
  }
  const endpoint = type === "guide" ? `/api/admin/agency/guides/${id}` : `/api/admin/agency/agencies/${id}`;
  try {
    const res = await fetch(endpoint, {
      method: "DELETE",
      headers: authHeaders()
    });
    await parseJson(res);
    if (type === "guide") {
      loadGuides();
    } else {
      loadAgencies();
    }
  } catch (err) {
    console.error("Failed to delete account", err);
    alert(err.message || "Failed to delete account");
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
