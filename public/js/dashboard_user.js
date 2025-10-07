const user = JSON.parse(localStorage.getItem("user"));
if (!user) window.location.href = "/login.html";

document.getElementById("welcome").textContent = `Добро пожаловать, ${user.display_name}!`;

document.getElementById("logout").addEventListener("click", () => {
  localStorage.removeItem("user");
  window.location.href = "/login.html";
});

// Загрузка избранного
async function loadFavorites() {
  const res = await fetch(`/api/favorites?user_id=${user.id}`);
  const data = await res.json();
  const tbody = document.querySelector("#favoritesTable tbody");
  tbody.innerHTML = "";
  data.forEach(f => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${f.name}</td>
      <td>${f.excursion_id ? "Экскурсия" : "Объект"}</td>
      <td>${new Date(f.added_at).toLocaleDateString()}</td>
    `;
    tbody.appendChild(tr);
  });
}
loadFavorites();
