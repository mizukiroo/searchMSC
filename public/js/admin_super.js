let currentUser = null;
const ADMIN_ROLES = [
  { code: "ADMIN_SUPER", label: "Main admin" },
  { code: "ADMIN_AGENCY", label: "Agency admin" },
  { code: "ADMIN_USER", label: "User & excursion admin" }
];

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

  if (currentUser.role_code !== "ADMIN_SUPER") {
    redirectToLogin();
    return;
  }

  const info = document.getElementById("adminInfo");
  if (info) {
    info.textContent = `${currentUser.display_name} · ${currentUser.email}`;
  }

  setupHandlers();
  loadAdmins();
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

  const createForm = document.getElementById("createAdminForm");
  if (createForm) {
    createForm.addEventListener("submit", handleCreateAdmin);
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

async function loadAdmins() {
  const tbody = document.getElementById("adminsTableBody");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="8">Loading...</td></tr>';
  try {
    const res = await fetch("/api/admin/super/admins", { headers: authHeaders() });
    const data = await parseJson(res);
    renderAdmins(tbody, data);
  } catch (err) {
    console.error("Failed to load admins", err);
    tbody.innerHTML = '<tr><td colspan="8">Error loading administrators</td></tr>';
  }
}

function renderAdmins(tbody, records) {
  if (!Array.isArray(records) || records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8">No administrators found</td></tr>';
    return;
  }

  const rows = records
    .map(record => {
      const blocked = record.blocked_until ? formatDate(record.blocked_until) : "—";
      const created = record.created_at ? formatDate(record.created_at) : "—";
      const roleOptions = ADMIN_ROLES.map(role => {
        const selected = role.code === record.role_code ? "selected" : "";
        return `<option value="${role.code}" ${selected}>${role.label}</option>`;
      }).join("");

      const disabledSelf = Number(record.id) === Number(currentUser.id);

      return `<tr>
        <td>${record.id}</td>
        <td>${escapeHtml(record.display_name || "")}</td>
        <td>${escapeHtml(record.email || "")}</td>
        <td>
          <select data-id="${record.id}" class="role-select"${disabledSelf ? " disabled" : ""}>
            ${roleOptions}
          </select>
          ${disabledSelf ? "" : `<button data-id="${record.id}" class="btn-apply-role">Apply</button>`}
        </td>
        <td>${record.is_active ? "active" : "inactive"}</td>
        <td>${blocked}</td>
        <td>${created}</td>
        <td class="actions">
          ${disabledSelf ? "" : `
            <button data-id="${record.id}" class="btn-block">Block</button>
            <button data-id="${record.id}" class="btn-unblock">Unblock</button>
            <button data-id="${record.id}" class="btn-delete">Delete</button>
          `}
        </td>
      </tr>`;
    })
    .join("");

  tbody.innerHTML = rows;

  tbody.querySelectorAll("button.btn-apply-role").forEach(button => {
    button.addEventListener("click", () => handleChangeRole(button.dataset.id));
  });
  tbody.querySelectorAll("button.btn-block").forEach(button => {
    button.addEventListener("click", () => handleBlockAdmin(button.dataset.id));
  });
  tbody.querySelectorAll("button.btn-unblock").forEach(button => {
    button.addEventListener("click", () => handleUnblockAdmin(button.dataset.id));
  });
  tbody.querySelectorAll("button.btn-delete").forEach(button => {
    button.addEventListener("click", () => handleDeleteAdmin(button.dataset.id));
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

async function handleCreateAdmin(event) {
  event.preventDefault();
  const displayName = document.getElementById("adminDisplayName").value.trim();
  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value.trim();
  const role = document.getElementById("adminRole").value;

  if (!displayName || !email || !password) {
    alert("All fields are required");
    return;
  }

  try {
    const res = await fetch("/api/admin/super/admins", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        display_name: displayName,
        email,
        password,
        role_code: role
      })
    });
    await parseJson(res);
    event.target.reset();
    loadAdmins();
  } catch (err) {
    console.error("Failed to create admin", err);
    alert(err.message || "Failed to create admin");
  }
}

async function handleChangeRole(id) {
  const select = document.querySelector(`select.role-select[data-id="${id}"]`);
  if (!select) return;
  const roleCode = select.value;

  try {
    const res = await fetch(`/api/admin/super/admins/${id}/role`, {
      method: "PUT",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ role_code: roleCode })
    });
    await parseJson(res);
    loadAdmins();
  } catch (err) {
    console.error("Failed to change role", err);
    alert(err.message || "Failed to change role");
  }
}

async function handleBlockAdmin(id) {
  const hoursInput = prompt("Block for how many hours? (leave empty to provide ISO datetime)", "24");
  if (hoursInput === null) {
    return;
  }

  const payload = {};
  const trimmed = hoursInput.trim();
  if (trimmed) {
    const duration = Number(trimmed);
    if (!Number.isFinite(duration) || duration <= 0) {
      alert("Duration must be a positive number");
      return;
    }
    payload.duration_hours = duration;
  } else {
    const iso = prompt("Enter ISO datetime (e.g. 2025-01-01T10:00:00)", "");
    if (!iso) {
      return;
    }
    payload.blocked_until = iso;
  }

  try {
    const res = await fetch(`/api/admin/super/admins/${id}/block`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload)
    });
    await parseJson(res);
    loadAdmins();
  } catch (err) {
    console.error("Failed to block admin", err);
    alert(err.message || "Failed to block admin");
  }
}

async function handleUnblockAdmin(id) {
  try {
    const res = await fetch(`/api/admin/super/admins/${id}/unblock`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" })
    });
    await parseJson(res);
    loadAdmins();
  } catch (err) {
    console.error("Failed to unblock admin", err);
    alert(err.message || "Failed to unblock admin");
  }
}

async function handleDeleteAdmin(id) {
  if (!confirm(`Delete administrator #${id}?`)) {
    return;
  }
  try {
    const res = await fetch(`/api/admin/super/admins/${id}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    await parseJson(res);
    loadAdmins();
  } catch (err) {
    console.error("Failed to delete admin", err);
    alert(err.message || "Failed to delete admin");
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
