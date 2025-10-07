document.getElementById("btnLogin").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();

  const result = document.getElementById("result");

  if (!email || !password) {
    result.textContent = "Пожалуйста, заполните все поля!";
    result.style.color = "red";
    return;
  }

  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json();

    if (data.error) {
      result.textContent = data.error;
      result.style.color = "red";
      return;
    }

    // сохраняем пользователя
    localStorage.setItem("user", JSON.stringify(data.user));

    // перенаправляем по роли
    switch (data.user.role_code) {
      case "USER":
        window.location.href = "/dashboard/user.html";
        break;
      case "GUIDE":
        window.location.href = "/dashboard/guide.html";
        break;
      case "AGENCY":
        window.location.href = "/dashboard/agency.html";
        break;
      case "ADMIN_SUPER":
        window.location.href = "/dashboard/admin_super.html";
        break;
      case "ADMIN_CONTENT":
        window.location.href = "/dashboard/admin_content.html";
        break;
      case "ADMIN_TOUR":
        window.location.href = "/dashboard/admin_tour.html";
        break;
      default:
        result.textContent = "Неизвестная роль. Обратитесь к администратору.";
        result.style.color = "red";
    }
  } catch (err) {
    console.error("Ошибка:", err);
    result.textContent = "Ошибка подключения к серверу.";
    result.style.color = "red";
  }
});
