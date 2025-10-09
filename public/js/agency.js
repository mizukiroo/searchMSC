let currentUser;
let excursionsData = [];
let guidesData = [];
let objectsData = [];
let usersData = [];
let usersCurrentPage = 1;
let usersLimit = 10;
let usersTotalPages = 1;
let allUsers = [];
let selectedUser = null;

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
    document.getElementById("excursionsFilter").addEventListener("change", loadExcursions);

    // Форма создания экскурсии
    document.getElementById("createExcursionForm").addEventListener("submit", createExcursion);

    // Поиск объектов
    document.getElementById("searchObjects").addEventListener("input", filterObjects);

    // Обработчики для вкладки пользователей
    document.getElementById('usersSearch').addEventListener('input', debounce(loadUsers, 300));
    document.getElementById('usersRoleFilter').addEventListener('change', loadUsers);
    document.getElementById('usersStatusFilter').addEventListener('change', loadUsers);
    document.getElementById('usersPrevPage').addEventListener('click', () => changeUsersPage(-1));
    document.getElementById('usersNextPage').addEventListener('click', () => changeUsersPage(1));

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
        if (allUsers.length === 0) {
            loadAllUsers();
        }
    } else if (tabName === 'users') {
        loadUsers();
    }
}

// ===== ЭКСКУРСИИ =====
async function loadExcursions() {
    try {
        const res = await fetch(`/api/agency/${currentUser.id}/excursions`);
        excursionsData = await res.json();
        renderExcursionsGrid();
    } catch (error) {
        console.error("Ошибка загрузки экскурсий:", error);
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

// ===== ГИДЫ =====
async function loadGuides() {
    try {
        const res = await fetch("/api/users?role=GUIDE");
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

function loadGuidesList() {
    const container = document.getElementById("guidesList");

    if (!guidesData.length) {
        container.innerHTML = `
            <div class="no-results">
                <p><i class="fas fa-users fa-2x"></i></p>
                <p>У вас пока нет гидов</p>
                <p>Добавьте первого гида для работы с экскурсиями</p>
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
                <h4>${guide.display_name}</h4>
                <p>${guide.email}</p>
                <p class="guide-stats">Назначен гидом</p>
            </div>
            <div class="guide-actions">
                <button class="btn-small btn-danger" onclick="removeGuideRole(${guide.id}, '${guide.display_name}')">
                    <i class="fas fa-user-minus"></i> Убрать роль гида
                </button>
            </div>
        `;
        container.appendChild(card);
    });
}

// ===== ВЫПАДАЮЩИЙ СПИСОК ПОЛЬЗОВАТЕЛЕЙ =====
async function loadAllUsers() {
    try {
        const res = await fetch('/api/admin/users?limit=1000');
        const data = await res.json();
        allUsers = data.users || [];
        populateUserSelect();
    } catch (error) {
        console.error('Ошибка загрузки пользователей:', error);
    }
}

function populateUserSelect() {
    const select = document.getElementById('userSelect');
    select.innerHTML = '<option value="">-- Выберите пользователя --</option>';

    allUsers.forEach(user => {
        const option = document.createElement("option");
        option.value = user.id;
        option.textContent = `${user.display_name} (${user.email}) - ${getRoleName(user.role_code)}`;
        option.dataset.user = JSON.stringify(user);
        select.appendChild(option);
    });
}

function onUserSelectChange() {
    const select = document.getElementById('userSelect');
    const selectedOption = select.options[select.selectedIndex];

    if (selectedOption.value === "") {
        selectedUser = null;
        hideSelectedUserInfo();
        return;
    }

    selectedUser = JSON.parse(selectedOption.dataset.user);
    showSelectedUserInfo(selectedUser);

    // Автоматически выбираем подходящее действие
    const actionSelect = document.getElementById('guideAction');
    if (selectedUser.role_code === 'GUIDE') {
        actionSelect.value = 'remove';
    } else {
        actionSelect.value = 'add';
    }
}

function showSelectedUserInfo(user) {
    const container = document.getElementById('selectedUserInfo');
    const nameSpan = document.getElementById('selectedUserName');
    const emailSpan = document.getElementById('selectedUserEmail');
    const roleSpan = document.getElementById('selectedUserRole');

    nameSpan.textContent = user.display_name;
    emailSpan.textContent = user.email;
    roleSpan.textContent = getRoleName(user.role_code);

    container.style.display = 'block';
}

function hideSelectedUserInfo() {
    document.getElementById('selectedUserInfo').style.display = 'none';
}

async function performGuideAction() {
    if (!selectedUser) {
        alert('❌ Пожалуйста, выберите пользователя');
        return;
    }

    const action = document.getElementById('guideAction').value;
    const newRole = action === 'add' ? 'GUIDE' : 'USER';
    const actionText = action === 'add' ? 'назначить гидом' : 'убрать роль гида';

    if (!confirm(`Вы уверены, что хотите ${actionText} пользователя "${selectedUser.display_name}"?`)) {
        return;
    }

    try {
        const res = await fetch(`/api/admin/users/${selectedUser.id}/role`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role_code: newRole })
        });

        const data = await res.json();

        if (data.success) {
            alert(`✅ Пользователь "${selectedUser.display_name}" успешно ${action === 'add' ? 'назначен гидом' : 'лишен роли гида'}!`);

            // Сбрасываем форму
            document.getElementById('userSelect').value = '';
            selectedUser = null;
            hideSelectedUserInfo();

            // Обновляем данные
            await loadAllUsers();
            await loadGuides();
            await loadUsers();
        } else {
            alert('❌ Ошибка: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка выполнения действия:', error);
        alert('❌ Ошибка выполнения действия');
    }
}

function getRoleName(roleCode) {
    const roles = {
        'USER': 'Пользователь',
        'GUIDE': 'Гид',
        'AGENCY': 'Агентство'
    };
    return roles[roleCode] || roleCode;
}

async function removeGuideRole(userId, userName) {
    if (!confirm(`Вы уверены, что хотите убрать роль гида у пользователя "${userName}"?`)) {
        return;
    }

    try {
        const res = await fetch(`/api/admin/users/${userId}/role`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role_code: 'USER' })
        });

        const data = await res.json();

        if (data.success) {
            alert(`✅ Роль гида у пользователя "${userName}" успешно убрана!`);
            await loadGuides();
            await loadUsers();
        } else {
            alert('❌ Ошибка: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка снятия роли гида:', error);
        alert('❌ Ошибка снятия роли гида');
    }
}

// ===== ОБЪЕКТЫ =====
async function loadObjects() {
    try {
        const res = await fetch("/api/objects?q=");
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

// ===== СОЗДАНИЕ ЭКСКУРСИИ =====
async function createExcursion(e) {
    e.preventDefault();

    const formData = new FormData(e.target);
    const selectedObjects = Array.from(document.querySelectorAll('input[name="excursionObjects"]:checked'))
        .map(cb => cb.value);

    const excursionData = {
        title: document.getElementById("excursionTitle").value,
        description: document.getElementById("excursionDescription").value,
        guide_id: document.getElementById("excursionGuide").value,
        agency_id: currentUser.id,
        date: document.getElementById("excursionDate").value,
        price: document.getElementById("excursionPrice").value || 0,
        objects: selectedObjects
    };

    try {
        const res = await fetch("/api/agency/excursions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(excursionData)
        });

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
        alert("❌ Ошибка соединения с сервером");
    }
}

// ===== УПРАВЛЕНИЕ ПОЛЬЗОВАТЕЛЯМИ =====
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

async function loadUsers() {
    try {
        const search = document.getElementById('usersSearch').value;
        const role = document.getElementById('usersRoleFilter').value;
        const status = document.getElementById('usersStatusFilter').value;

        const params = new URLSearchParams({
            search: search,
            role: role,
            status: status,
            page: usersCurrentPage,
            limit: usersLimit
        });

        const res = await fetch(`/api/admin/users?${params}`);
        if (!res.ok) throw new Error('Ошибка загрузки пользователей');

        const data = await res.json();
        usersData = data.users;
        usersTotalPages = data.totalPages;

        renderUsersTable();
        updateUsersPagination();
        await loadUsersStats();
    } catch (error) {
        console.error('Ошибка загрузки пользователей:', error);
        document.getElementById('usersTableBody').innerHTML = `
            <tr>
                <td colspan="7" class="no-data">❌ Ошибка загрузки пользователей</td>
            </tr>
        `;
    }
}

function renderUsersTable() {
    const tbody = document.getElementById('usersTableBody');

    if (!usersData.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="no-data">Пользователи не найдены</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = '';
    usersData.forEach(user => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${user.id}</td>
            <td>${user.display_name}</td>
            <td>${user.email}</td>
            <td>
                <select class="role-select" data-user-id="${user.id}" onchange="changeUserRole(${user.id}, this.value)">
                    <option value="USER" ${user.role_code === 'USER' ? 'selected' : ''}>Пользователь</option>
                    <option value="GUIDE" ${user.role_code === 'GUIDE' ? 'selected' : ''}>Гид</option>
                    <option value="AGENCY" ${user.role_code === 'AGENCY' ? 'selected' : ''}>Агентство</option>
                </select>
            </td>
            <td>
                <span class="status-badge ${user.is_active ? 'active' : 'inactive'}">
                    ${user.is_active ? 'Активен' : 'Заблокирован'}
                </span>
            </td>
            <td>${new Date(user.created_at).toLocaleDateString('ru-RU')}</td>
            <td>
                <div class="user-actions">
                    <button class="btn-small ${user.is_active ? 'btn-danger' : 'btn-success'}"
                            onclick="toggleUserStatus(${user.id}, ${!user.is_active})">
                        ${user.is_active ? 'Заблокировать' : 'Разблокировать'}
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function changeUserRole(userId, newRole) {
    if (!confirm(`Вы уверены, что хотите изменить роль пользователя на "${newRole}"?`)) {
        await loadUsers();
        return;
    }

    try {
        const res = await fetch(`/api/admin/users/${userId}/role`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role_code: newRole })
        });

        const data = await res.json();

        if (data.success) {
            alert('✅ Роль пользователя успешно изменена!');
            await loadUsers();
            await loadGuides();
        } else {
            alert('❌ Ошибка: ' + data.error);
            await loadUsers();
        }
    } catch (error) {
        console.error('Ошибка изменения роли:', error);
        alert('❌ Ошибка изменения роли');
        await loadUsers();
    }
}

async function toggleUserStatus(userId, newStatus) {
    const action = newStatus ? 'разблокировать' : 'заблокировать';

    if (!confirm(`Вы уверены, что хотите ${action} этого пользователя?`)) {
        return;
    }

    try {
        const res = await fetch(`/api/admin/users/${userId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: newStatus })
        });

        const data = await res.json();

        if (data.success) {
            alert(`✅ Пользователь успешно ${newStatus ? 'разблокирован' : 'заблокирован'}!`);
            await loadUsers();
        } else {
            alert('❌ Ошибка: ' + data.error);
        }
    } catch (error) {
        console.error('Ошибка изменения статуса:', error);
        alert('❌ Ошибка изменения статуса');
    }
}

async function loadUsersStats() {
    try {
        const res = await fetch('/api/admin/users/stats');
        const stats = await res.json();

        document.getElementById('totalUsers').textContent = stats.total_users;
        document.getElementById('totalGuides').textContent = stats.total_guides;
        document.getElementById('totalAgencies').textContent = stats.total_agencies;
        document.getElementById('activeUsers').textContent = stats.active_users;
    } catch (error) {
        console.error('Ошибка загрузки статистики пользователей:', error);
    }
}

function changeUsersPage(direction) {
    const newPage = usersCurrentPage + direction;

    if (newPage >= 1 && newPage <= usersTotalPages) {
        usersCurrentPage = newPage;
        loadUsers();
    }
}

function updateUsersPagination() {
    document.getElementById('usersPageInfo').textContent = `Страница ${usersCurrentPage} из ${usersTotalPages}`;
    document.getElementById('usersPrevPage').disabled = usersCurrentPage === 1;
    document.getElementById('usersNextPage').disabled = usersCurrentPage === usersTotalPages;
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====
async function updateStats() {
    try {
        const res = await fetch(`/api/agency/${currentUser.id}/stats`);
        const stats = await res.json();

        document.getElementById("totalExcursions").textContent = stats.total_excursions || 0;
        document.getElementById("totalBookings").textContent = stats.total_bookings || 0;
        document.getElementById("totalRevenue").textContent = (stats.total_revenue || 0) + '₽';
    } catch (error) {
        console.error("Ошибка загрузки статистики:", error);
    }
}

// Заглушки для дополнительных функций
function editExcursion(id) {
    alert("Редактирование экскурсии #" + id + " в разработке");
}

function deleteExcursion(id) {
    if (confirm("Вы уверены, что хотите удалить эту экскурсию?")) {
        alert("Удаление экскурсии #" + id + " в разработке");
    }
}