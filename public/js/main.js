// Р вЂњР В»Р С•Р В±Р В°Р В»РЎРЉР Р…РЎвЂ№Р Вµ Р С—Р ВµРЎР‚Р ВµР СР ВµР Р…Р Р…РЎвЂ№Р Вµ Р Т‘Р В»РЎРЏ Р Т‘Р В°Р Р…Р Р…РЎвЂ№РЎвЂ¦ Р С‘ РЎРѓР С•РЎРѓРЎвЂљР С•РЎРЏР Р…Р С‘РЎРЏ РЎРѓРЎвЂљРЎР‚Р В°Р Р…Р С‘РЎвЂ РЎвЂ№
let objectsData = [];
let currentPage = 1;
let rowsPerPage = 10;

function setupAuthNavigation() {
  const guestNav = document.getElementById("guestNav");
  const userNav = document.getElementById("userNav");
  const nameEl = document.getElementById("navUserName");
  const dashboardLink = document.getElementById("navDashboard");
  const logoutBtn = document.getElementById("navLogout");

  if (!guestNav || !userNav) {
    return;
  }

  let user = null;
  try {
    const stored = localStorage.getItem("user");
    if (stored) {
      user = JSON.parse(stored);
    }
  } catch (err) {
    console.error("Failed to read user from localStorage", err);
    localStorage.removeItem("user");
  }

  if (!user) {
    guestNav.style.display = "inline-flex";
    userNav.style.display = "none";
    return;
  }

  const destinations = {
    USER: "user.html",
    GUIDE: "guide.html",
    AGENCY: "agency.html",
    ADMIN_AGENCY: "/dashboard/admin_agency.html",
    ADMIN_USER: "/dashboard/admin_user.html",
    ADMIN_SUPER: "/dashboard/admin_super.html",
  };

  guestNav.style.display = "none";
  userNav.style.display = "inline-flex";

  if (nameEl) {
    nameEl.textContent = user.display_name || user.email || "";
  }
  if (dashboardLink) {
    dashboardLink.href = (destinations[user.role_code] || "user.html");
  }
  if (logoutBtn) {
    logoutBtn.onclick = () => {
      localStorage.removeItem("user");
      window.location.href = "login.html";
    };
  }
}

// Р С™Р С•Р С–Р Т‘Р В° РЎРѓРЎвЂљРЎР‚Р В°Р Р…Р С‘РЎвЂ Р В° Р В·Р В°Р С–РЎР‚РЎС“Р В·Р С‘Р В»Р В°РЎРѓРЎРЉ
document.addEventListener("DOMContentLoaded", async () => {
  setupAuthNavigation();
  // Р вЂ”Р В°Р С–РЎР‚РЎС“Р В¶Р В°Р ВµР С Р Т‘Р В°Р Р…Р Р…РЎвЂ№Р Вµ Р С—РЎР‚Р С‘ РЎРѓРЎвЂљР В°РЎР‚РЎвЂљР Вµ
  await loadObjects();

  // Р С›Р В±РЎР‚Р В°Р В±Р С•РЎвЂљРЎвЂЎР С‘Р С” Р С”Р Р…Р С•Р С—Р С”Р С‘ "Р СњР В°Р в„–РЎвЂљР С‘"
  document.getElementById("btnSearch").addEventListener("click", loadObjects);

  // Р С›Р В±РЎР‚Р В°Р В±Р С•РЎвЂљРЎвЂЎР С‘Р С” Р С‘Р В·Р СР ВµР Р…Р ВµР Р…Р С‘РЎРЏ Р С”Р С•Р В»Р С‘РЎвЂЎР ВµРЎРѓРЎвЂљР Р†Р В° РЎРѓРЎвЂљРЎР‚Р С•Р С”
  document.getElementById("rowsPerPage").addEventListener("change", () => {
    rowsPerPage = parseInt(document.getElementById("rowsPerPage").value);
    currentPage = 1;
    renderTable();
  });

  // Р С™Р Р…Р С•Р С—Р С”Р С‘ Р С—Р В°Р С–Р С‘Р Р…Р В°РЎвЂ Р С‘Р С‘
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

// Р В¤РЎС“Р Р…Р С”РЎвЂ Р С‘РЎРЏ Р В·Р В°Р С–РЎР‚РЎС“Р В·Р С”Р С‘ Р Т‘Р В°Р Р…Р Р…РЎвЂ№РЎвЂ¦ РЎРѓ РЎРѓР ВµРЎР‚Р Р†Р ВµРЎР‚Р В°
async function loadObjects() {
  const query = document.getElementById("search").value.trim();
  try {
    const res = await fetch(`/api/objects?q=${encodeURIComponent(query)}`);
    const data = await res.json();

    if (data.error) {
      console.error("Р С›РЎв‚¬Р С‘Р В±Р С”Р В°:", data.error);
      alert("Р С›РЎв‚¬Р С‘Р В±Р С”Р В° Р С—РЎР‚Р С‘ Р В·Р В°Р С–РЎР‚РЎС“Р В·Р С”Р Вµ Р Т‘Р В°Р Р…Р Р…РЎвЂ№РЎвЂ¦ РЎРѓ РЎРѓР ВµРЎР‚Р Р†Р ВµРЎР‚Р В°");
      return;
    }

    // Р С•Р С–РЎР‚Р В°Р Р…Р С‘РЎвЂЎР С‘Р Р†Р В°Р ВµР С Р СР В°Р С”РЎРѓР С‘Р СРЎС“Р С 1000 РЎРѓРЎвЂљРЎР‚Р С•Р С” (Р Т‘Р В»РЎРЏ Р С—РЎР‚Р С•Р С‘Р В·Р Р†Р С•Р Т‘Р С‘РЎвЂљР ВµР В»РЎРЉР Р…Р С•РЎРѓРЎвЂљР С‘)
    objectsData = data.slice(0, 1000);
    currentPage = 1;
    renderTable();
  } catch (err) {
    console.error("Р С›РЎв‚¬Р С‘Р В±Р С”Р В° Р С—РЎР‚Р С‘ Р С—Р С•Р В»РЎС“РЎвЂЎР ВµР Р…Р С‘Р С‘ Р Т‘Р В°Р Р…Р Р…РЎвЂ№РЎвЂ¦:", err);
    alert("Р СњР Вµ РЎС“Р Т‘Р В°Р В»Р С•РЎРѓРЎРЉ Р В·Р В°Р С–РЎР‚РЎС“Р В·Р С‘РЎвЂљРЎРЉ Р Т‘Р В°Р Р…Р Р…РЎвЂ№Р Вµ РЎРѓ РЎРѓР ВµРЎР‚Р Р†Р ВµРЎР‚Р В°.");
  }
}

// Р С›РЎвЂљРЎР‚Р С‘РЎРѓР С•Р Р†Р С”Р В° РЎвЂљР В°Р В±Р В»Р С‘РЎвЂ РЎвЂ№
function renderTable() {
  const tbody = document.querySelector("#objectsTable tbody");
  tbody.innerHTML = "";

  if (!objectsData || objectsData.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center; color: gray;">
          Р СњР ВµРЎвЂљ Р Т‘Р В°Р Р…Р Р…РЎвЂ№РЎвЂ¦ Р Т‘Р В»РЎРЏ Р С•РЎвЂљР С•Р В±РЎР‚Р В°Р В¶Р ВµР Р…Р С‘РЎРЏ
        </td>
      </tr>`;
    document.getElementById("pageInfo").textContent = "Р РЋРЎвЂљРЎР‚Р В°Р Р…Р С‘РЎвЂ Р В° 0 Р С‘Р В· 0";
    return;
  }

  const start = (currentPage - 1) * rowsPerPage;
  const end = start + rowsPerPage;
  const pageData = objectsData.slice(start, end);

  // РЎРѓР С•Р В·Р Т‘Р В°РЎвЂР С РЎРѓРЎвЂљРЎР‚Р С•Р С”Р С‘ РЎвЂљР В°Р В±Р В»Р С‘РЎвЂ РЎвЂ№
  pageData.forEach((obj) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${obj.name || obj.name_on_doc || "Р вЂР ВµР В· Р Р…Р В°Р В·Р Р†Р В°Р Р…Р С‘РЎРЏ"}</td>
      <td>${obj.district || "РІР‚вЂќ"}</td>
      <td>${obj.category || "РІР‚вЂќ"}</td>
      <td>${obj.status || "РІР‚вЂќ"}</td>
    `;
    tbody.appendChild(tr);
  });

  // Р С•Р В±Р Р…Р С•Р Р†Р В»РЎРЏР ВµР С Р С‘Р Р…РЎвЂћР С•РЎР‚Р СР В°РЎвЂ Р С‘РЎР‹ Р С• РЎРѓРЎвЂљРЎР‚Р В°Р Р…Р С‘РЎвЂ Р В°РЎвЂ¦
  const totalPages = Math.ceil(objectsData.length / rowsPerPage);
  document.getElementById("pageInfo").textContent = `Р РЋРЎвЂљРЎР‚Р В°Р Р…Р С‘РЎвЂ Р В° ${currentPage} Р С‘Р В· ${totalPages}`;

  // Р С•РЎвЂљР С”Р В»РЎР‹РЎвЂЎР В°Р ВµР С Р С”Р Р…Р С•Р С—Р С”Р С‘, Р ВµРЎРѓР В»Р С‘ Р Т‘Р С•РЎРѓРЎвЂљР С‘Р С–Р Р…РЎС“РЎвЂљРЎвЂ№ Р С–РЎР‚Р В°Р Р…Р С‘РЎвЂ РЎвЂ№
  document.getElementById("prevPage").disabled = currentPage === 1;
  document.getElementById("nextPage").disabled = currentPage === totalPages;
}

