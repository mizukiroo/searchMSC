let currentUser;
let objectsData = [];
let currentPage = 1;
let rowsPerPage = 12;
let currentFavoritesType = 'objects';
let favoritesData = [];

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = JSON.parse(localStorage.getItem("user"));
    if (!currentUser) {
        alert("Сначала войдите в систему.");
        window.location.href = "/login.html";
        return;
    }

    // Загружаем избранное сразу
    await refreshFavorites();

    initializeUserInfo();
    await initializeFilters();
    await loadObjects();
    await updateStats();

    // Инициализация табов
    document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            switchTab(btn.dataset.tab);
        });
    });

    // Инициализация табов избранного
    document.querySelectorAll(".fav-tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".fav-tab-btn").forEach(b => b.classList.remove("active"));
            document.querySelectorAll(".fav-content").forEach(c => c.classList.remove("active"));

            btn.classList.add("active");
            document.getElementById(`favorites${btn.dataset.type.charAt(0).toUpperCase() + btn.dataset.type.slice(1)}`).classList.add("active");

            currentFavoritesType = btn.dataset.type;
            if (currentFavoritesType === 'objects') {
                loadFavoritesObjects();
            } else {
                loadFavoritesExcursions();
            }
        });
    });

    // Поиск и фильтры
    document.getElementById("searchBtn").addEventListener("click", loadObjects);
    document.getElementById("searchInput").addEventListener("keypress", (e) => {
        if (e.key === 'Enter') loadObjects();
    });
    document.getElementById("clearFilters").addEventListener("click", clearFilters);

    document.getElementById("categoryFilter").addEventListener("change", loadObjects);
    document.getElementById("districtFilter").addEventListener("change", loadObjects);

    document.getElementById("bookingsFilter").addEventListener("change", loadBookings);

    // Пагинация
    document.getElementById("prevPage").addEventListener("click", () => {
        if (currentPage > 1) {
            currentPage--;
            renderObjectsGrid();
        }
    });

    document.getElementById("nextPage").addEventListener("click", () => {
        const totalPages = Math.ceil(objectsData.length / rowsPerPage);
        if (currentPage < totalPages) {
            currentPage++;
            renderObjectsGrid();
        }
    });

    // Профиль
    document.getElementById("profileForm").addEventListener("submit", updateProfile);

    // Выход
    document.getElementById("logout").addEventListener("click", () => {
        localStorage.removeItem("user");
        window.location.href = "/login.html";
    });
});

function initializeUserInfo() {
    document.getElementById("userName").textContent = currentUser.display_name;
    document.getElementById("userEmail").textContent = currentUser.email;
    document.getElementById("profileName").value = currentUser.display_name;
    document.getElementById("profileEmail").value = currentUser.email;
}

async function initializeFilters() {
    // Загрузка категорий и районов для фильтров
    try {
        const res = await fetch("/api/objects?q=");
        const data = await res.json();

        const categories = [...new Set(data.map(obj => obj.category).filter(Boolean))];
        const districts = [...new Set(data.map(obj => obj.district).filter(Boolean))];

        const categorySelect = document.getElementById("categoryFilter");
        const districtSelect = document.getElementById("districtFilter");

        categories.forEach(category => {
            const option = document.createElement("option");
            option.value = category;
            option.textContent = category;
            categorySelect.appendChild(option);
        });

        districts.forEach(district => {
            const option = document.createElement("option");
            option.value = district;
            option.textContent = district;
            districtSelect.appendChild(option);
        });
    } catch (error) {
        console.error("Ошибка загрузки фильтров:", error);
    }
}

function switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(content => content.classList.remove("active"));

    document.querySelector(`[data-tab="${tabName}"]`).classList.add("active");
    document.getElementById(`${tabName}Tab`).classList.add("active");

    // Загружаем данные при переключении на вкладку
    switch(tabName) {
        case 'favorites':
            loadFavoritesObjects();
            break;
        case 'bookings':
            loadBookings();
            break;
        case 'profile':
            updateStats();
            break;
    }
}

async function loadObjects() {
    const query = document.getElementById("searchInput").value.trim();
    const category = document.getElementById("categoryFilter").value;
    const district = document.getElementById("districtFilter").value;

    try {
        const res = await fetch(`/api/objects?q=${encodeURIComponent(query)}`);
        let data = await res.json();

        // Применяем фильтры
        if (category) {
            data = data.filter(obj => obj.category === category);
        }
        if (district) {
            data = data.filter(obj => obj.district === district);
        }

        objectsData = data.slice(0, 1000);
        currentPage = 1;
        renderObjectsGrid();
    } catch (error) {
        console.error("Ошибка загрузки объектов:", error);
        alert("Не удалось загрузить объекты");
    }
}

function renderObjectsGrid() {
    const grid = document.getElementById("objectsGrid");
    grid.innerHTML = "";

    if (!objectsData.length) {
        grid.innerHTML = `
            <div class="no-results">
                <p>😔 Объекты не найдены</p>
                <p>Попробуйте изменить параметры поиска</p>
            </div>
        `;
        return;
    }

    const start = (currentPage - 1) * rowsPerPage;
    const end = start + rowsPerPage;
    const pageData = objectsData.slice(start, end);

    pageData.forEach(obj => {
        const card = document.createElement("div");
        card.className = "object-card";
        card.innerHTML = `
            <div class="object-card-header">
                <h3>${obj.name || "Без названия"}</h3>
                <button class="favorite-btn ${isObjectInFavorites(obj.id) ? 'favorited' : ''}"
                        onclick="toggleFavorite(${obj.id}, 'object')">
                    ${isObjectInFavorites(obj.id) ? '★' : '☆'}
                </button>
            </div>
            <div class="object-card-body">
                <p><strong>Район:</strong> ${obj.district || "—"}</p>
                <p><strong>Категория:</strong> ${obj.category || "—"}</p>
                <p><strong>Статус:</strong> ${obj.status || "—"}</p>
            </div>
        `;
        grid.appendChild(card);
    });

    // Обновляем информацию о страницах
    const totalPages = Math.ceil(objectsData.length / rowsPerPage);
    document.getElementById("pageInfo").textContent = `Страница ${currentPage} из ${totalPages}`;
    document.getElementById("resultsCount").textContent = `Найдено объектов: ${objectsData.length}`;

    document.getElementById("prevPage").disabled = currentPage === 1;
    document.getElementById("nextPage").disabled = currentPage === totalPages;
}

async function loadFavoritesObjects() {
    const grid = document.getElementById("favoritesObjectsGrid");
    const favoriteObjects = favoritesData.filter(fav => fav.heritage_object_id);

    if (!favoriteObjects.length) {
        grid.innerHTML = `
            <div class="no-results">
                <p>⭐ Пока нет избранных объектов</p>
                <p>Добавляйте объекты звездочкой при поиске</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = "";
    favoriteObjects.forEach(fav => {
        const card = document.createElement("div");
        card.className = "object-card";
        card.innerHTML = `
            <div class="object-card-header">
                <h3>${fav.heritage_name || "Объект"}</h3>
                <button class="favorite-btn favorited"
                        onclick="toggleFavorite(${fav.heritage_object_id}, 'object')">
                    ★
                </button>
            </div>
            <div class="object-card-body">
                <p><strong>ID:</strong> ${fav.heritage_object_id}</p>
                <p><strong>Добавлено:</strong> ${new Date(fav.added_at).toLocaleDateString()}</p>
            </div>
        `;
        grid.appendChild(card);
    });
}

async function loadFavoritesExcursions() {
    const tbody = document.getElementById("favoritesExcursionsTable");
    const favoriteExcursions = favoritesData.filter(fav => fav.excursion_id);

    if (!favoriteExcursions.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="no-results">
                    <p>⭐ Пока нет избранных экскурсий</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = "";
    favoriteExcursions.forEach(fav => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${fav.excursion_title || "Экскурсия"}</td>
            <td>${fav.excursion_date ? new Date(fav.excursion_date).toLocaleDateString() : "—"}</td>
            <td>${fav.excursion_price ? fav.excursion_price + '₽' : "Бесплатно"}</td>
            <td>
                <button class="btn-small" onclick="bookExcursion(${fav.excursion_id})">Записаться</button>
                <button class="btn-small btn-danger" onclick="toggleFavorite(${fav.excursion_id}, 'excursion')">Удалить</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function loadBookings() {
    const filter = document.getElementById("bookingsFilter").value;
    const res = await fetch(`/api/bookings?user_id=${currentUser.id}`);
    const data = await res.json();
    const container = document.getElementById("bookingsList");

    let filteredData = data;
    const now = new Date();

    if (filter === 'upcoming') {
        filteredData = data.filter(booking => new Date(booking.date) > now);
    } else if (filter === 'past') {
        filteredData = data.filter(booking => new Date(booking.date) <= now);
    }

    if (!filteredData.length) {
        container.innerHTML = `
            <div class="no-results">
                <p>📅 Пока нет записей на экскурсии</p>
                <p>Записывайтесь на интересные экскурсии!</p>
            </div>
        `;
        return;
    }

    container.innerHTML = "";
    filteredData.forEach(booking => {
        const bookingEl = document.createElement("div");
        bookingEl.className = "booking-card";
        const isPast = new Date(booking.date) <= now;

        bookingEl.innerHTML = `
            <div class="booking-header">
                <h3>${booking.excursion_title}</h3>
                <span class="booking-status ${isPast ? 'past' : 'upcoming'}">
                    ${isPast ? 'Завершена' : 'Предстоящая'}
                </span>
            </div>
            <div class="booking-details">
                <p><strong>Дата:</strong> ${new Date(booking.date).toLocaleDateString()}</p>
                <p><strong>Гид:</strong> ${booking.guide_name || "—"}</p>
                <p><strong>Цена:</strong> ${booking.price ? booking.price + '₽' : "Бесплатно"}</p>
                <p><strong>Запись создана:</strong> ${new Date(booking.booked_at).toLocaleDateString()}</p>
            </div>
            ${!isPast ? `
            <div class="booking-actions">
                <button class="btn-small btn-danger" onclick="cancelBooking(${booking.id})">Отменить запись</button>
            </div>
            ` : ''}
        `;
        container.appendChild(bookingEl);
    });
}

async function toggleFavorite(id, type) {
    const body = {
        user_id: currentUser.id,
        heritage_object_id: type === 'object' ? id : null,
        excursion_id: type === 'excursion' ? id : null,
    };

    const res = await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const data = await res.json();
    if (data.success) {
        await refreshFavorites();
        await updateStats();
        if (type === 'object') {
            renderObjectsGrid();
        }
        if (document.getElementById("favoritesTab").classList.contains("active")) {
            if (currentFavoritesType === 'objects') {
                loadFavoritesObjects();
            } else {
                loadFavoritesExcursions();
            }
        }
    }
}

async function bookExcursion(excursionId) {
    const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            user_id: currentUser.id,
            excursion_id: excursionId
        })
    });

    const data = await res.json();
    if (data.success) {
        alert("✅ Вы успешно записались на экскурсию!");
        await loadBookings();
        await updateStats();
    } else {
        alert("❌ " + (data.message || "Не удалось записаться"));
    }
}

async function cancelBooking(bookingId) {
    if (!confirm("Вы уверены, что хотите отменить запись?")) return;

    const res = await fetch(`/api/bookings/${bookingId}`, { method: "DELETE" });
    const data = await res.json();

    if (data.success) {
        alert("Запись отменена");
        await loadBookings();
        await updateStats();
    }
}

async function updateProfile(e) {
    if (e) e.preventDefault();

    const displayName = document.getElementById("profileName").value;
    const password = document.getElementById("profilePassword").value;

    currentUser.display_name = displayName;
    localStorage.setItem("user", JSON.stringify(currentUser));
    document.getElementById("userName").textContent = displayName;

    if (password) {
        document.getElementById("profilePassword").value = "";
    }

    alert("✅ Профиль обновлен!");
}

async function updateStats() {
    const [favoritesRes, bookingsRes] = await Promise.all([
        fetch(`/api/favorites?user_id=${currentUser.id}`),
        fetch(`/api/bookings?user_id=${currentUser.id}`)
    ]);

    const favorites = await favoritesRes.json();
    const bookings = await bookingsRes.json();

    document.getElementById("favoritesCount").textContent = favorites.length;
    document.getElementById("bookingsCount").textContent = bookings.length;
    document.getElementById("totalFavorites").textContent = favorites.length;
    document.getElementById("totalBookings").textContent = bookings.length;

    const pastBookings = bookings.filter(b => new Date(b.date) <= new Date());
    document.getElementById("visitedExcursions").textContent = pastBookings.length;
}

function isObjectInFavorites(objectId) {
    return favoritesData.some(fav => fav.heritage_object_id == objectId);
}

function clearFilters() {
    document.getElementById("searchInput").value = "";
    document.getElementById("categoryFilter").value = "";
    document.getElementById("districtFilter").value = "";
    loadObjects();
}

async function refreshFavorites() {
    try {
        const res = await fetch(`/api/favorites?user_id=${currentUser.id}`);
        favoritesData = await res.json();
    } catch (error) {
        console.error("Ошибка загрузки избранного:", error);
    }
}