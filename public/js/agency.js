// agency.js
let currentUser;
let excursionsData = [];
let guidesData = [];
let objectsData = [];

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = JSON.parse(localStorage.getItem("user"));
    if (!currentUser || currentUser.role_code !== "AGENCY") {
        window.location.href = "/login.html";
        return;
    }

    initializeAgencyInfo();
    await loadAgencyData();

    // Инициализация табов
    document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            switchTab(btn.dataset.tab);
        });
    });

    // Фильтр экскурсий
    document.getElementById("excursionsFilter").addEventListener("change", renderExcursionsGrid);

    // Форма создания экскурсии
    document.getElementById("createExcursionForm").addEventListener("submit", createExcursion);

    // Поиск объектов
    document.getElementById("searchObjects").addEventListener("input", filterObjects);

    // Кнопка добавления гида
    document.getElementById("addGuideBtn").addEventListener("click", addGuide);

    // Выход
    document.getElementById("logout").addEventListener("click", () => {
        localStorage.removeItem("user");
        window.location.href = "/login.html";
    });
});

function initializeAgencyInfo() {
    document.getElementById("agencyName").textContent = currentUser.display_name;
    document.getElementById("agencyEmail").textContent = currentUser.email;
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

    document.querySelector(`[data-tab="${tabName}"]`).classList.add("active");
    document.getElementById(`${tabName}Tab`).classList.add("active");

    if (tabName === 'guides') {
        loadGuidesList();
    }
}

async function loadExcursions() {
    try {
        console.log("Загрузка экскурсий для агентства:", currentUser.id);

        const res = await fetch(`/api/agency/${currentUser.id}/excursions`);

        if (!res.ok) {
            throw new Error(`HTTP error! status: ${res.status}`);
        }

        excursionsData = await res.json();
        console.log("Загружено экскурсий:", excursionsData.length);

        renderExcursionsGrid();
    } catch (error) {
        console.error("Ошибка загрузки экскурсий:", error);

        document.getElementById("excursionsGrid").innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-exclamation-triangle fa-2x"></i></p>
                <p>Ошибка загрузки экскурсий</p>
                <p>${error.message}</p>
                <button class="btn-small" onclick="loadExcursions()">
                    <i class="fas fa-redo"></i> Попробовать снова
                </button>
            </div>
        `;
    }
}

function renderExcursionsGrid() {
    const grid = document.getElementById("excursionsGrid");
    const filter = document.getElementById("excursionsFilter").value;

    let filteredData = excursionsData;
    const now = new Date();

    if (filter === 'upcoming') {
        filteredData = excursionsData.filter(ex => new Date(ex.date) > now);
    } else if (filter === 'past') {
        filteredData = excursionsData.filter(ex => new Date(ex.date) <= now);
    }

    if (!filteredData.length) {
        grid.innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-map-marked-alt fa-2x"></i></p>
                <p>Пока нет экскурсий</p>
                <p>Создайте свою первую экскурсию!</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = "";
    filteredData.forEach(excursion => {
        const card = document.createElement("div");
        card.className = "excursion-card";
        card.innerHTML = `
            <div class="excursion-card-header">
                <h3>${excursion.title}</h3>
                <span class="excursion-date">${new Date(excursion.date).toLocaleDateString('ru-RU')}</span>
            </div>
            <div class="excursion-card-body">
                <p><strong>Гид:</strong> ${excursion.guide_name || "Не назначен"}</p>
                <p><strong>Записалось:</strong> ${excursion.bookings_count || 0} человек</p>
                <p><strong>Цена:</strong> ${excursion.price ? excursion.price + '₽' : "Бесплатно"}</p>
                <p><strong>Объектов:</strong> ${excursion.objects_count || 0}</p>
            </div>
            <div class="excursion-card-actions">
                <button class="btn-small" onclick="editExcursion(${excursion.id})">
                    <i class="fas fa-edit"></i> Редактировать
                </button>
                <button class="btn-small btn-danger" onclick="deleteExcursion(${excursion.id})">
                    <i class="fas fa-trash"></i> Удалить
                </button>
            </div>
        `;
        grid.appendChild(card);
    });
}

async function loadGuides() {
    try {
        const res = await fetch("/api/users?role=GUIDE");
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        guidesData = await res.json();
        populateGuidesSelect();
    } catch (error) {
        console.error("Ошибка загрузки гидов:", error);
    }
}

function populateGuidesSelect() {
    const select = document.getElementById("excursionGuide");
    select.innerHTML = '<option value="">Выберите гида</option>';

    guidesData.forEach(guide => {
        const option = document.createElement("option");
        option.value = guide.id;
        option.textContent = guide.display_name;
        select.appendChild(option);
    });
}

async function loadObjects() {
    try {
        const res = await fetch("/api/objects?q=");
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        objectsData = await res.json();
        renderObjectsList();
    } catch (error) {
        console.error("Ошибка загрузки объектов:", error);
    }
}

function renderObjectsList() {
    const container = document.getElementById("objectsList");
    container.innerHTML = "";

    objectsData.slice(0, 50).forEach(obj => {
        const label = document.createElement("label");
        label.className = "object-checkbox";
        label.innerHTML = `
            <input type="checkbox" name="excursionObjects" value="${obj.id}">
            <span class="checkbox-label">
                <strong>${obj.name || "Без названия"}</strong>
                <span class="object-details">${obj.district || ""} ${obj.category || ""}</span>
            </span>
        `;
        container.appendChild(label);
    });
}

function filterObjects() {
    const searchTerm = document.getElementById("searchObjects").value.toLowerCase();
    const checkboxes = document.querySelectorAll('.object-checkbox');

    checkboxes.forEach(checkbox => {
        const text = checkbox.textContent.toLowerCase();
        checkbox.style.display = text.includes(searchTerm) ? 'block' : 'none';
    });
}

async function createExcursion(e) {
    e.preventDefault();

    // Валидация
    const title = document.getElementById("excursionTitle").value;
    const date = document.getElementById("excursionDate").value;
    const guideId = document.getElementById("excursionGuide").value;

    if (!title.trim()) {
        alert("❌ Введите название экскурсии");
        return;
    }

    if (!date) {
        alert("❌ Выберите дату экскурсии");
        return;
    }

    if (!guideId) {
        alert("❌ Выберите гида для экскурсии");
        return;
    }

    const selectedObjects = Array.from(document.querySelectorAll('input[name="excursionObjects"]:checked'))
        .map(cb => cb.value);

    const excursionData = {
        title: title,
        description: document.getElementById("excursionDescription").value,
        guide_id: guideId,
        agency_id: currentUser.id,
        date: date,
        price: document.getElementById("excursionPrice").value || 0,
        objects: selectedObjects
    };

    try {
        console.log("Отправка данных экскурсии:", excursionData);

        const res = await fetch("/api/agency/excursions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(excursionData)
        });

        if (!res.ok) {
            throw new Error(`HTTP error! status: ${res.status}`);
        }

        const result = await res.json();

        if (result.success) {
            alert("✅ Экскурсия успешно создана!");
            e.target.reset();
            await loadExcursions();
            await updateStats();
            switchTab('excursions');
        } else {
            alert("❌ Ошибка: " + (result.error || "Не удалось создать экскурсию"));
        }
    } catch (error) {
        console.error("Ошибка создания экскурсии:", error);
        alert("❌ Ошибка соединения с сервером: " + error.message);
    }
}

async function updateStats() {
    try {
        const res = await fetch(`/api/agency/${currentUser.id}/stats`);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const stats = await res.json();

        document.getElementById("totalExcursions").textContent = stats.total_excursions || 0;
        document.getElementById("totalBookings").textContent = stats.total_bookings || 0;
        document.getElementById("totalRevenue").textContent = (stats.total_revenue || 0) + '₽';
    } catch (error) {
        console.error("Ошибка загрузки статистики:", error);
    }
}

// Заглушки для дополнительных функций
function loadGuidesList() {
    document.getElementById("guidesList").innerHTML = `
        <div class="no-results">
            <p><i class="fas fa-users fa-2x"></i></p>
            <p>Функционал управления гидами в разработке</p>
        </div>
    `;
}

function addGuide() {
    alert("Функционал добавления гидов в разработке");
}

function editExcursion(id) {
    alert("Редактирование экскурсии #" + id + " в разработке");
}

async function deleteExcursion(id) {
    if (!confirm("Вы уверены, что хотите удалить эту экскурсию? Все записи на эту экскурсию также будут удалены.")) {
        return;
    }

    try {
        const res = await fetch(`/api/agency/excursions/${id}`, {
            method: "DELETE",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                agency_id: currentUser.id
            })
        });

        const result = await res.json();

        if (result.success) {
            alert("✅ Экскурсия успешно удалена!");
            await loadExcursions(); // Обновляем список
            await updateStats(); // Обновляем статистику
        } else {
            alert("❌ Ошибка: " + result.error);
        }

    } catch (error) {
        console.error("Ошибка удаления экскурсии:", error);
        alert("❌ Ошибка соединения с сервером при удалении экскурсии");
    }
}