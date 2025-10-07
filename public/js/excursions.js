async function loadExcursions() {
  const res = await fetch("/api/excursions");
  const data = await res.json();

  const tbody = document.querySelector("#excursionsTable tbody");
  tbody.innerHTML = "";
  data.forEach(e => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${e.title}</td>
      <td>${e.description || "—"}</td>
      <td>${e.guide_name || "—"}</td>
      <td>${e.agency_name || "—"}</td>
      <td>${e.date || "—"}</td>
      <td>${e.price ? e.price + "₽" : "—"}</td>
      <td><button onclick="book(${e.id})">Записаться</button></td>
    `;
    tbody.appendChild(tr);
  });
}

async function book(id) {
  const email = prompt("Введите ваш email для подтверждения:");
  const res = await fetch("/api/book", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: 1, excursion_id: id, email })
  });
  const result = await res.json();
  alert(result.message === "booked" ? "Вы записаны!" : "Ошибка");
}

document.addEventListener("DOMContentLoaded", loadExcursions);
