let currentUser;

document.addEventListener("DOMContentLoaded", async () => {
    currentUser = JSON.parse(localStorage.getItem("user"));
    if (!currentUser || currentUser.role_code !== "GUIDE") {
        window.location.href = "/login.html";
        return;
    }

    document.getElementById("welcome").textContent = `Добро пожаловать, ${currentUser.display_name}!`;
    
    document.getElementById("logout").addEventListener("click", () => {
        localStorage.removeItem("user");
        window.location.href = "/login.html";
    });

    // Инициализация табов
    document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
            document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
            
            btn.classList.add("active");
            document.getElementById(btn.dataset.tab + "Tab").classList.add("active");
            
            if (btn.dataset.tab === "bookings") {
                loadBookings();
            }
        });
    });

    await loadStats();
    await loadExcursions();
    await loadExcursionFilter();
});

async function loadStats() {
    const res = await fetch(`/api/guide/${currentUser.id}/stats`);
    const data = await res.json();
    
    document.getElementById("stats").innerHTML = `
        <div class="stat-card">
            <h3>${data.total_excursions || 0}</h3>
            <p>Всего экскурсий</p>
        </div>
        <div class="stat-card">
            <h3>${data.total_bookings || 0}</h3>
            <p>Всего записей</p>
        </div>
        <div class="stat-card">
            <h3>${data.attended_count || 0}</h3>
            <p>Посетило</p>
        </div>
    `;
}

async function loadExcursions() {
    const res = await fetch(`/api/guide/${currentUser.id}/excursions`);
    const data = await res.json();
    const tbody = document.querySelector("#excursionsTable tbody");
    tbody.innerHTML = "";

    data.forEach(excursion => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${excursion.title}</td>
            <td>${new Date(excursion.date).toLocaleDateString()}</td>
            <td>${excursion.price ? excursion.price + '₽' : 'Бесплатно'}</td>
            <td>${excursion.bookings_count || 0}</td>
            <td>${excursion.objects || '—'}</td>
            <td>
                <button onclick="viewParticipants(${excursion.id})" class="btn-small">Участники</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function loadExcursionFilter() {
    const res = await fetch(`/api/guide/${currentUser.id}/excursions`);
    const data = await res.json();
    const select = document.getElementById("excursionFilter");
    
    data.forEach(excursion => {
        const option = document.createElement("option");
        option.value = excursion.id;
        option.textContent = excursion.title;
        select.appendChild(option);
    });

    select.addEventListener("change", loadBookings);
}

async function loadBookings() {
    const excursionId = document.getElementById("excursionFilter").value;
    const res = await fetch(`/api/guide/${currentUser.id}/bookings${excursionId ? `?excursion_id=${excursionId}` : ''}`);
    const data = await res.json();
    const tbody = document.querySelector("#bookingsTable tbody");
    tbody.innerHTML = "";

    data.forEach(booking => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${booking.display_name}</td>
            <td>${booking.email}</td>
            <td>${booking.excursion_title}</td>
            <td>${new Date(booking.booked_at).toLocaleDateString()}</td>
            <td>
                <label class="attendance-toggle">
                    <input type="checkbox" ${booking.attended ? 'checked' : ''} 
                           onchange="toggleAttendance(${booking.id}, this.checked)">
                    <span class="toggle-slider"></span>
                </label>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function toggleAttendance(bookingId, attended) {
    const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: bookingId, attended })
    });
    
    if (res.ok) {
        console.log(`✅ Посещение ${attended ? 'отмечено' : 'снято'}`);
    }
}

function viewParticipants(excursionId) {
    document.querySelector('[data-tab="bookings"]').click();
    document.getElementById("excursionFilter").value = excursionId;
    loadBookings();
}