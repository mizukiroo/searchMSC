let currentUser = null;
let allExcursions = [];

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    checkAuth();
    loadExcursions();
    
    // Обработчики форм
    document.getElementById('loginForm').addEventListener('submit', login);
    document.getElementById('registerForm').addEventListener('submit', register);
});

// Проверка авторизации
function checkAuth() {
    const user = JSON.parse(localStorage.getItem('user'));
    if (user) {
        currentUser = user;
        showUserMenu();
    } else {
        showAuthButtons();
    }
}

// Показать кнопки авторизации
function showAuthButtons() {
    document.getElementById('authButtons').style.display = 'flex';
    document.getElementById('userMenu').style.display = 'none';
}

// Показать меню пользователя
function showUserMenu() {
    document.getElementById('authButtons').style.display = 'none';
    document.getElementById('userMenu').style.display = 'flex';
    document.getElementById('userName').textContent = currentUser.display_name;
}

// Загрузка экскурсий
async function loadExcursions() {
    showLoading(true);
    
    try {
        const res = await fetch('/api/excursions');
        if (!res.ok) throw new Error('Ошибка загрузки экскурсий');
        
        allExcursions = await res.json();
        renderExcursions(allExcursions);
    } catch (error) {
        console.error('Ошибка:', error);
        showError('Не удалось загрузить экскурсии');
    } finally {
        showLoading(false);
    }
}

// Отображение экскурсий
function renderExcursions(excursions) {
    const grid = document.getElementById('excursionsGrid');

    if (!excursions.length) {
        document.getElementById('noResults').style.display = 'block';
        grid.innerHTML = '';
        return;
    }

    document.getElementById('noResults').style.display = 'none';

    grid.innerHTML = excursions.map(excursion => {
        const canBook = currentUser && currentUser.role_code === 'USER';
        const isLoggedIn = Boolean(currentUser);

        let actionsHtml;
        if (canBook) {
            actionsHtml = `
                <button class="btn" onclick="bookExcursion(${excursion.id})">
                    <i class="fas fa-calendar-plus"></i> Записаться
                </button>
                <button class="btn btn-outline" onclick="addToFavorites(null, ${excursion.id})">
                    <i class="far fa-heart"></i> В избранное
                </button>
            `;
        } else if (isLoggedIn) {
            actionsHtml = `
                <p class="muted">Запись доступна только пользователям.</p>
            `;
        } else {
            actionsHtml = `
                <button class="btn" onclick="openLoginModal()">
                    <i class="fas fa-sign-in-alt"></i> Войти, чтобы записаться
                </button>
            `;
        }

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
                        ${excursion.price ? excursion.price + ' ₽' : 'Бесплатно'}
                    </span>
                </div>
            </div>
            <div class="excursion-card-body">
                <p class="excursion-description">${excursion.description || 'Описание появится позже'}</p>
                <div class="excursion-info">
                    <div class="info-item">
                        <i class="fas fa-user"></i>
                        <span>Гид: ${excursion.guide_name || 'Не указан'}</span>
                    </div>
                    <div class="info-item">
                        <i class="fas fa-clock"></i>
                        <span>Продолжительность: ~2 часа</span>
                    </div>
                </div>
            </div>
            <div class="excursion-card-actions">
                ${actionsHtml}
            </div>
        </div>
        `;
    }).join('');
}


// Запись на экскурсию
async function bookExcursion(excursionId) {
    if (!currentUser) {
        openLoginModal();
        return;
    }

    if (currentUser.role_code !== 'USER') {
        alert('Записываться могут только обычные пользователи');
        return;
    }

    try {
        const res = await fetch('/api/bookings', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                user_id: currentUser.id,
                excursion_id: excursionId
            })
        });

        const result = await res.json();

        if (result.success) {
            alert('✅ Вы успешно записались на экскурсию!');
            // Обновляем кнопку
            updateBookButton(excursionId, true);
        } else {
            alert('❌ ' + (result.message || 'Не удалось записаться на экскурсию'));
        }
    } catch (error) {
        console.error('Ошибка записи:', error);
        alert('❌ Ошибка соединения с сервером');
    }
}

// Обновление кнопки записи
function updateBookButton(excursionId, booked) {
    const button = document.querySelector(`[data-id="${excursionId}"] .btn`);
    if (button) {
        if (booked) {
            button.innerHTML = '<i class="fas fa-check"></i> Вы записаны';
            button.disabled = true;
            button.classList.add('btn-success');
        }
    }
}

// Добавление в избранное
async function addToFavorites(objectId, excursionId) {
    if (!currentUser) {
        openLoginModal();
        return;
    }

    try {
        const res = await fetch('/api/favorites', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                user_id: currentUser.id,
                heritage_object_id: objectId,
                excursion_id: excursionId
            })
        });

        const result = await res.json();

        if (result.success) {
            if (result.action === 'added') {
                alert('⭐ Экскурсия добавлена в избранное');
            } else {
                alert('❌ Экскурсия удалена из избранного');
            }
        }
    } catch (error) {
        console.error('Ошибка избранного:', error);
        alert('❌ Ошибка соединения с сервером');
    }
}

// Применение фильтров
function applyFilters() {
    const dateFilter = document.getElementById('dateFilter').value;
    const priceFilter = document.getElementById('priceFilter').value;
    const searchFilter = document.getElementById('searchFilter').value.toLowerCase();

    let filtered = [...allExcursions];

    // Фильтр по дате
    const now = new Date();
    if (dateFilter === 'today') {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        filtered = filtered.filter(ex => {
            const exDate = new Date(ex.date);
            return exDate >= today && exDate < tomorrow;
        });
    } else if (dateFilter === 'week') {
        const weekLater = new Date(now);
        weekLater.setDate(weekLater.getDate() + 7);
        filtered = filtered.filter(ex => new Date(ex.date) <= weekLater);
    } else if (dateFilter === 'month') {
        const monthLater = new Date(now);
        monthLater.setMonth(monthLater.getMonth() + 1);
        filtered = filtered.filter(ex => new Date(ex.date) <= monthLater);
    } else if (dateFilter === 'future') {
        filtered = filtered.filter(ex => new Date(ex.date) > now);
    }

    // Фильтр по цене
    if (priceFilter === 'free') {
        filtered = filtered.filter(ex => !ex.price || ex.price === 0);
    } else if (priceFilter === 'paid') {
        filtered = filtered.filter(ex => ex.price && ex.price > 0);
    } else if (priceFilter === '0-1000') {
        filtered = filtered.filter(ex => ex.price && ex.price <= 1000);
    } else if (priceFilter === '1000-3000') {
        filtered = filtered.filter(ex => ex.price && ex.price > 1000 && ex.price <= 3000);
    } else if (priceFilter === '3000+') {
        filtered = filtered.filter(ex => ex.price && ex.price > 3000);
    }

    // Фильтр по поиску
    if (searchFilter) {
        filtered = filtered.filter(ex => 
            ex.title.toLowerCase().includes(searchFilter) ||
            (ex.guide_name && ex.guide_name.toLowerCase().includes(searchFilter)) ||
            (ex.description && ex.description.toLowerCase().includes(searchFilter))
        );
    }

    renderExcursions(filtered);
}

// Сброс фильтров
function resetFilters() {
    document.getElementById('dateFilter').value = 'all';
    document.getElementById('priceFilter').value = 'all';
    document.getElementById('searchFilter').value = '';
    renderExcursions(allExcursions);
}

// Управление модальными окнами
function openLoginModal() {
    document.getElementById('loginModal').style.display = 'flex';
}

function closeLoginModal() {
    document.getElementById('loginModal').style.display = 'none';
}

function openRegisterModal() {
    document.getElementById('registerModal').style.display = 'flex';
}

function closeRegisterModal() {
    document.getElementById('registerModal').style.display = 'none';
}

// Вход
async function login(e) {
    e.preventDefault();
    
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;

    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email, password })
        });

        const result = await res.json();

        if (result.success) {
            currentUser = result.user;
            localStorage.setItem('user', JSON.stringify(result.user));
            showUserMenu();
            closeLoginModal();
            loadExcursions(); // Перезагружаем для обновления кнопок
            alert('✅ Вход выполнен успешно!');
        } else {
            alert('❌ ' + result.error);
        }
    } catch (error) {
        console.error('Ошибка входа:', error);
        alert('❌ Ошибка соединения с сервером');
    }
}

// Регистрация
async function register(e) {
    e.preventDefault();
    
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    const display_name = document.getElementById('regDisplayName').value;

    try {
        const res = await fetch('/api/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                email, 
                password, 
                display_name,
                role_id: 3 // USER role
            })
        });

        const result = await res.json();

        if (result.success) {
            closeRegisterModal();
            alert('✅ Регистрация успешна! Теперь вы можете войти в систему.');
        } else {
            alert('❌ ' + result.error);
        }
    } catch (error) {
        console.error('Ошибка регистрации:', error);
        alert('❌ Ошибка соединения с сервером');
    }
}

// Выход
function logout() {
    currentUser = null;
    localStorage.removeItem('user');
    showAuthButtons();
    loadExcursions(); // Перезагружаем для обновления кнопок
    alert('👋 Вы вышли из системы');
}

// Показать/скрыть загрузку
function showLoading(show) {
    document.getElementById('loadingMessage').style.display = show ? 'block' : 'none';
    if (show) {
        document.getElementById('excursionsGrid').innerHTML = '';
        document.getElementById('noResults').style.display = 'none';
    }
}

// Показать ошибку
function showError(message) {
    document.getElementById('excursionsGrid').innerHTML = `
        <div class="error-message">
            <i class="fas fa-exclamation-triangle fa-2x"></i>
            <p>${message}</p>
            <button class="btn" onclick="loadExcursions()">
                <i class="fas fa-redo"></i> Попробовать снова
            </button>
        </div>
    `;
}