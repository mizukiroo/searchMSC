async function loadStats() {
  const res = await fetch("/api/guide/2/stats"); // пример: guide_id = 2
  const data = await res.json();
  document.querySelector("#stats").innerHTML = `
    <p>Проведено экскурсий: <b>${data.total_excursions}</b></p>
    <p>Средний рейтинг: <b>${data.avg_rating?.toFixed(1) || "—"}</b></p>
  `;
}
document.addEventListener("DOMContentLoaded", loadStats);
