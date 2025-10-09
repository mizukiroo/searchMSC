let currentUser;
let objectsData = [];
let excursionsData = [];
let filteredExcursions = [];
let currentPage = 1;
let rowsPerPage = 12;
let currentFavoritesType = 'objects';
let favoritesData = [];

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = JSON.parse(localStorage.getItem("user"));
    if (!currentUser) {
        alert("Сначала войдите в систему.");
        window.location.href = "login.html";
        return;
    }

    await refreshFavorites();
    initializeUserInfo();
    await initializeFilters();
    await loadObjects();
    await loadAllExcursions(); // Загружаем все экскурсии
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
            const contentId = `favorites${btn.dataset.type.charAt(0).toUpperCase() + btn.dataset.type.slice(1)}`;
            document.getElementById(contentId).classList.add("active");

            currentFavoritesType = btn.dataset.type;
            if (currentFavoritesType === 'objects') {
                loadFavoritesObjects();
            } else {
                loadFavoritesExcursions();
            }
        });
    });

    // Поиск и фильтры объектов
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
        window.location.href = "login.html";
    });
});

function initializeUserInfo() {
    document.getElementById("userName").textContent = currentUser.display_name;
    document.getElementById("userEmail").textContent = currentUser.email;
    document.getElementById("profileName").value = currentUser.display_name;
    document.getElementById("profileEmail").value = currentUser.email;
}

async function initializeFilters() {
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

// Загрузка всех экскурсий
async function loadAllExcursions() {
    try {
        const res = await fetch("/api/excursions");
        excursionsData = await res.json();
        filteredExcursions = [...excursionsData];
        renderExcursionsGrid();
    } catch (error) {
        console.error("Ошибка загрузки экскурсий:", error);
        document.getElementById("excursionsGrid").innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-exclamation-triangle fa-2x"></i></p>
                <p>Ошибка загрузки экскурсий</p>
                <button class="btn-primary" onclick="loadAllExcursions()">
                    <i class="fas fa-redo"></i> Попробовать снова
                </button>
            </div>
        `;
    }
}

// Фильтрация экскурсий
function applyExcursionFilters() {
    const dateFilter = document.getElementById("excursionDateFilter").value;
    const priceFilter = document.getElementById("excursionPriceFilter").value;
    const searchFilter = document.getElementById("excursionSearch").value.toLowerCase();

    filteredExcursions = excursionsData.filter(excursion => {
        // Фильтр по дате
        const excursionDate = new Date(excursion.date);
        const now = new Date();

        if (dateFilter === 'today') {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            if (excursionDate < today || excursionDate >= tomorrow) return false;
        } else if (dateFilter === 'week') {
            const weekLater = new Date(now);
            weekLater.setDate(weekLater.getDate() + 7);
            if (excursionDate > weekLater) return false;
        } else if (dateFilter === 'month') {
            const monthLater = new Date(now);
            monthLater.setMonth(monthLater.getMonth() + 1);
            if (excursionDate > monthLater) return false;
        } else if (dateFilter === 'future') {
            if (excursionDate <= now) return false;
        }

        // Фильтр по цене
        if (priceFilter === 'free') {
            if (excursion.price && excursion.price > 0) return false;
        } else if (priceFilter === 'paid') {
            if (!excursion.price || excursion.price === 0) return false;
        } else if (priceFilter === '0-1000') {
            if (!excursion.price || excursion.price > 1000) return false;
        } else if (priceFilter === '1000-3000') {
            if (!excursion.price || excursion.price < 1000 || excursion.price > 3000) return false;
        }

        // Фильтр по поиску
        if (searchFilter) {
            const searchText = `${excursion.title} ${excursion.guide_name || ''} ${excursion.description || ''}`.toLowerCase();
            if (!searchText.includes(searchFilter)) return false;
        }

        return true;
    });

    renderExcursionsGrid();
}

function resetExcursionFilters() {
    document.getElementById("excursionDateFilter").value = 'all';
    document.getElementById("excursionPriceFilter").value = 'all';
    document.getElementById("excursionSearch").value = '';
    filteredExcursions = [...excursionsData];
    renderExcursionsGrid();
}

// Отображение экскурсий
function renderExcursionsGrid() {
    const grid = document.getElementById("excursionsGrid");

    if (!filteredExcursions.length) {
        grid.innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-map-marked-alt fa-2x"></i></p>
                <p>Экскурсии не найдены</p>
                <p>Попробуйте изменить параметры фильтрации</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = filteredExcursions.map(excursion => {
        const isFavorite = favoritesData.some(fav => fav.excursion_id == excursion.id);
        const isBooked = false; // Можно добавить проверку если нужно

        return `
            <div class="excursion-card" data-id="${excursion.id}">
                <div class="excursion-card-header">
                    <h3>${excursion.title}</h3>
                    <div class="excursion-meta">
                        <span class="excursion-date">
                            <i class="far fa-calendar"></i>
                            ${new Date(excursion.date).toLocaleDateString('ru-RU', {
                                day: 'numeric',
                                month: 'long',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                            })}
                        </span>
                        <span class="excursion-price ${excursion.price ? 'paid' : 'free'}">
                            ${excursion.price ? excursion.price + '₽' : 'Бесплатно'}
                        </span>
                    </div>
                </div>

                <div class="excursion-card-body">
                    <p class="excursion-description">${excursion.description || 'Описание отсутствует'}</p>

                    <div class="excursion-info">
                        <div class="info-item">
                            <i class="fas fa-user"></i>
                            <span>Гид: ${excursion.guide_name || 'Не указан'}</span>
                        </div>
                        <div class="info-item">
                            <i class="fas fa-building"></i>
                            <span>Агентство: ${excursion.agency_name || 'Не указано'}</span>
                        </div>
                    </div>
                </div>

                <div class="excursion-card-actions">
                    <button class="btn-primary" onclick="bookExcursion(${excursion.id})" ${isBooked ? 'disabled' : ''}>
                        <i class="fas fa-calendar-plus"></i>
                        ${isBooked ? 'Вы записаны' : 'Записаться'}
                    </button>
                    <button class="btn-secondary ${isFavorite ? 'favorited' : ''}" onclick="toggleFavorite(${excursion.id}, 'excursion')">
                        <i class="fas ${isFavorite ? 'fa-star' : 'fa-star'}"></i>
                        ${isFavorite ? 'В избранном' : 'В избранное'}
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(content => content.classList.remove("active"));

    document.querySelector(`[data-tab="${tabName}"]`).classList.add("active");
    document.getElementById(`${tabName}Tab`).classList.add("active");

    switch(tabName) {
        case 'excursions':
            renderExcursionsGrid();
            break;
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

// Остальные функции остаются такими же как в предыдущей версии...
// [loadObjects, renderObjectsGrid, loadFavoritesObjects, loadFavoritesExcursions,
//  loadBookings, toggleFavorite, bookExcursion, cancelBooking, updateProfile,
//  updateStats, isObjectInFavorites, clearFilters, refreshFavorites]

async function loadObjects() {
    const query = document.getElementById("searchInput").value.trim();
    const category = document.getElementById("categoryFilter").value;
    const district = document.getElementById("districtFilter").value;

    try {
        const res = await fetch(`/api/objects?q=${encodeURIComponent(query)}`);
        let data = await res.json();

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
                    <i class="fas ${isObjectInFavorites(obj.id) ? 'fa-star' : 'fa-star'}"></i>
                </button>
            </div>
            <div class="object-card-body">
                <p><strong>Район:</strong> ${obj.district || "—"}</p>
                <p><strong>Категория:</strong> ${obj.category || "—"}</p>
                <p><strong>Статус:</strong> ${obj.status || "—"}</p>
                <p><strong>Административный округ:</strong> ${obj.adm_area || "—"}</p>
            </div>
        `;
        grid.appendChild(card);
    });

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
                <p><i class="fas fa-star fa-2x"></i></p>
                <p>Пока нет избранных объектов</p>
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
                    <i class="fas fa-star"></i>
                </button>
            </div>
            <div class="object-card-body">
                <p><strong>Добавлено:</strong> ${new Date(fav.added_at).toLocaleDateString('ru-RU')}</p>
            </div>
        `;
        grid.appendChild(card);
    });
}

async function loadFavoritesExcursions() {
    const container = document.getElementById("favoritesExcursions");
    const favoriteExcursions = favoritesData.filter(fav => fav.excursion_id);

    if (!favoriteExcursions.length) {
        container.innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-map-marked-alt fa-2x"></i></p>
                <p>Пока нет избранных экскурсий</p>
                <p>Добавляйте экскурсии в избранное</p>
            </div>
        `;
        return;
    }

    container.innerHTML = '<div class="excursions-grid" id="favoritesExcursionsGrid"></div>';
    const grid = document.getElementById("favoritesExcursionsGrid");

    favoriteExcursions.forEach(fav => {
        const excursion = excursionsData.find(e => e.id == fav.excursion_id);
        if (!excursion) return;

        const card = document.createElement("div");
        card.className = "excursion-card";
        card.innerHTML = `
            <div class="excursion-card-header">
                <h3>${excursion.title}</h3>
                <span class="excursion-date">${new Date(excursion.date).toLocaleDateString('ru-RU')}</span>
            </div>
            <div class="excursion-card-body">
                <p><strong>Гид:</strong> ${excursion.guide_name || "Не назначен"}</p>
                <p><strong>Цена:</strong> ${excursion.price ? excursion.price + '₽' : "Бесплатно"}</p>
                <p class="excursion-description">${excursion.description || "Описание отсутствует"}</p>
            </div>
            <div class="excursion-card-actions">
                <button class="btn-primary" onclick="bookExcursion(${excursion.id})">
                    <i class="fas fa-calendar-plus"></i> Записаться
                </button>
                <button class="btn-secondary" onclick="toggleFavorite(${excursion.id}, 'excursion')">
                    <i class="fas fa-trash"></i> Удалить
                </button>
            </div>
        `;
        grid.appendChild(card);
    });
}

async function loadBookings() {
    try {
        const res = await fetch(`/api/bookings?user_id=${currentUser.id}`);
        const data = await res.json();
        const filter = document.getElementById("bookingsFilter").value;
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
                    <p><i class="fas fa-calendar-alt fa-2x"></i></p>
                    <p>Пока нет записей на экскурсии</p>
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
                    <p><strong>Дата:</strong> ${new Date(booking.date).toLocaleDateString('ru-RU', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    })}</p>
                    <p><strong>Гид:</strong> ${booking.guide_name || "—"}</p>
                    <p><strong>Цена:</strong> ${booking.price ? booking.price + '₽' : "Бесплатно"}</p>
                    <p><strong>Запись создана:</strong> ${new Date(booking.booked_at).toLocaleDateString('ru-RU')}</p>
                </div>
                ${!isPast ? `
                <div class="booking-actions">
                    <button class="btn-danger" onclick="cancelBooking(${booking.id})">
                        <i class="fas fa-times"></i> Отменить запись
                    </button>
                </div>
                ` : ''}
            `;
            container.appendChild(bookingEl);
        });
    } catch (error) {
        console.error("Ошибка загрузки записей:", error);
    }
}

async function toggleFavorite(id, type) {
    try {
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
            } else {
                renderExcursionsGrid();
            }

            if (document.getElementById("favoritesTab").classList.contains("active")) {
                if (currentFavoritesType === 'objects') {
                    loadFavoritesObjects();
                } else {
                    loadFavoritesExcursions();
                }
            }
        }
    } catch (error) {
        console.error("Ошибка избранного:", error);
        alert("Ошибка при обновлении избранного");
    }
}

async function bookExcursion(excursionId) {
    if (!confirm("Записаться на эту экскурсию?")) return;

    try {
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
            renderExcursionsGrid(); // Обновляем кнопки
        } else {
            alert("❌ " + (data.message || "Не удалось записаться"));
        }
    } catch (error) {
        console.error("Ошибка записи:", error);
        alert("❌ Ошибка соединения с сервером");
    }
}

async function cancelBooking(bookingId) {
    if (!confirm("Вы уверены, что хотите отменить запись?")) return;

    try {
        const res = await fetch(`/api/bookings/${bookingId}`, { method: "DELETE" });
        const data = await res.json();

        if (data.success) {
            alert("✅ Запись отменена");
            await loadBookings();
            await updateStats();
        } else {
            alert("❌ " + (data.error || "Не удалось отменить запись"));
        }
    } catch (error) {
        console.error("Ошибка отмены записи:", error);
        alert("❌ Ошибка соединения с сервером");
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
    try {
        const res = await fetch(`/api/user/${currentUser.id}/stats`);
        const stats = await res.json();

        document.getElementById("favoritesCount").textContent = stats.total_favorites;
        document.getElementById("bookingsCount").textContent = stats.total_bookings;
        document.getElementById("totalFavorites").textContent = stats.total_favorites;
        document.getElementById("totalBookings").textContent = stats.total_bookings;
        document.getElementById("visitedExcursions").textContent = stats.visited_excursions;
    } catch (error) {
        console.error("Ошибка загрузки статистики:", error);
        // Резервный вариант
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