// Глобальные переменные для данных и состояния страницы
let objectsData = [];
let currentPage = 1;
let rowsPerPage = 10;

// Когда страница загрузилась
document.addEventListener("DOMContentLoaded", async () => {
  // Загружаем данные при старте
  await loadObjects();

  // Обработчик кнопки "Найти"
  document.getElementById("btnSearch").addEventListener("click", loadObjects);

  // Обработчик изменения количества строк
  document.getElementById("rowsPerPage").addEventListener("change", () => {
    rowsPerPage = parseInt(document.getElementById("rowsPerPage").value);
    currentPage = 1;
    renderTable();
  });

  // Кнопки пагинации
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

// Функция загрузки данных с сервера
async function loadObjects() {
  const query = document.getElementById("search").value.trim();
  try {
    const res = await fetch(`/api/objects?q=${encodeURIComponent(query)}`);
    const data = await res.json();

    if (data.error) {
      console.error("Ошибка:", data.error);
      alert("Ошибка при загрузке данных с сервера");
      return;
    }

    // ограничиваем максимум 1000 строк (для производительности)
    objectsData = data.slice(0, 1000);
    currentPage = 1;
    renderTable();
  } catch (err) {
    console.error("Ошибка при получении данных:", err);
    alert("Не удалось загрузить данные с сервера.");
  }
}

// Отрисовка таблицы
function renderTable() {
  const tbody = document.querySelector("#objectsTable tbody");
  tbody.innerHTML = "";

  if (!objectsData || objectsData.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center; color: gray;">
          Нет данных для отображения
        </td>
      </tr>`;
    document.getElementById("pageInfo").textContent = "Страница 0 из 0";
    return;
  }

  const start = (currentPage - 1) * rowsPerPage;
  const end = start + rowsPerPage;
  const pageData = objectsData.slice(start, end);

  // создаём строки таблицы
  pageData.forEach((obj) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${obj.name || obj.name_on_doc || "Без названия"}</td>
      <td>${obj.district || "—"}</td>
      <td>${obj.category || "—"}</td>
      <td>${obj.status || "—"}</td>
    `;
    tbody.appendChild(tr);
  });

  // обновляем информацию о страницах
  const totalPages = Math.ceil(objectsData.length / rowsPerPage);
  document.getElementById("pageInfo").textContent = `Страница ${currentPage} из ${totalPages}`;

  // отключаем кнопки, если достигнуты границы
  document.getElementById("prevPage").disabled = currentPage === 1;
  document.getElementById("nextPage").disabled = currentPage === totalPages;
}
