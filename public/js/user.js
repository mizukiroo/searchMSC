let user;
let objectsData = [];
let currentPage = 1;
let rowsPerPage = 10;

document.addEventListener("DOMContentLoaded", async () => {
  user = JSON.parse(localStorage.getItem("user"));
  if (!user) {
    alert("Сначала войдите в систему.");
    window.location.href = "/login.html";
    return;
  }

  document.getElementById("userName").textContent = user.display_name;
  document.getElementById("userEmail").textContent = user.email;

  document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("user");
    window.location.href = "/login.html";
  });

  await loadObjects();
  await loadFavorites();
  await loadBookings();

  document.getElementById("btnSearch").addEventListener("click", loadObjects);
  document.getElementById("rowsPerPage").addEventListener("change", () => {
    rowsPerPage = parseInt(document.getElementById("rowsPerPage").value);
    currentPage = 1;
    renderTable();
  });

  document.getElementById("prevPage").addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderTable();
    }
  });

  document.getElementById("nextPage").addEventListener("click", () => {
    const totalPages = Math.ceil(objectsData.length / rowsPerPage);
    if (currentPage < totalPages) {
      currentPage++;
      renderTable();
    }
  });
});

// === Загрузка объектов ===
async function loadObjects() {
  const query = document.getElementById("search").value.trim();
  const res = await fetch(`/api/objects?q=${encodeURIComponent(query)}`);
  const data = await res.json();
  objectsData = data.slice(0, 1000);
  renderTable();
}

// === Таблица объектов ===
function renderTable() {
  const tbody = document.querySelector("#objectsTable tbody");
  tbody.innerHTML = "";

  const start = (currentPage - 1) * rowsPerPage;
  const end = start + rowsPerPage;
  const pageData = objectsData.slice(start, end);

  pageData.forEach((obj) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${obj.name || "Без названия"}</td>
      <td>${obj.district || "—"}</td>
      <td>${obj.category || "—"}</td>
      <td><button class="fav-btn" data-object="${obj.id}" data-type="object">⭐</button></td>
    `;
    tbody.appendChild(tr);
  });

  document.querySelectorAll(".fav-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await toggleFavorite(btn.dataset.object, btn.dataset.type);
      await loadFavorites();
    });
  });

  const totalPages = Math.ceil(objectsData.length / rowsPerPage);
  document.getElementById("pageInfo").textContent = `Страница ${currentPage} из ${totalPages}`;
}

// === Избранное ===
async function loadFavorites() {
  const res = await fetch(`/api/favorites?user_id=${user.id}`);
  const data = await res.json();
  const tbody = document.querySelector("#favoritesTable tbody");
  tbody.innerHTML = "";

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:gray;">Нет избранных объектов</td></tr>`;
    return;
  }

  data.forEach((obj) => {
    const type = obj.heritage_name ? "object" : "excursion";
    const id = obj.heritage_name ? obj.heritage_object_id : obj.excursion_id;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${obj.heritage_name || obj.excursion_title}</td>
      <td>${obj.excursion_date || "—"}</td>
      <td>${obj.excursion_price || "—"}</td>
      <td><button class="remove-fav" data-object="${id}" data-type="${type}">✖</button></td>
    `;
    tbody.appendChild(tr);
  });

  document.querySelectorAll(".remove-fav").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await toggleFavorite(btn.dataset.object, btn.dataset.type);
      await loadFavorites();
    });
  });
}

// === Добавить / удалить из избранного ===
async function toggleFavorite(id, type = "object") {
  const body = {
    user_id: user.id,
    heritage_object_id: type === "object" ? id : null,
    excursion_id: type === "excursion" ? id : null,
  };

  console.log("➡️ toggleFavorite:", body);

  const res = await fetch("/api/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();

  if (data.success) {
    console.log(`✅ ${data.action === "added" ? "Добавлено" : "Удалено"} (${type})`);
  } else {
    alert("Ошибка: " + (data.error || "операция не выполнена"));
  }
}

// === Бронирования ===
async function loadBookings() {
  const res = await fetch(`/api/bookings?user_id=${user.id}`);
  const data = await res.json();
  const tbody = document.querySelector("#bookingsTable tbody");
  tbody.innerHTML = "";

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:gray;">Пока нет записей</td></tr>`;
    return;
  }

  data.forEach((b) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${b.excursion_title}</td>
      <td>${b.date}</td>
      <td>${b.guide_name || "—"}</td>
      <td>${b.price || "—"}</td>
      <td><button class="cancel-booking" data-id="${b.id}">Отменить</button></td>
    `;
    tbody.appendChild(tr);
  });

  document.querySelectorAll(".cancel-booking").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await fetch(`/api/bookings/${btn.dataset.id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        alert("Запись отменена.");
        loadBookings();
      }
    });
  });
}
