document.getElementById("btnRegister").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();
  const display_name = document.getElementById("display_name").value.trim();
  const role_id = document.getElementById("role").value;

  const result = document.getElementById("result");
  const goLogin = document.getElementById("goLogin");

  if (!email || !password || !display_name) {
    result.textContent = "Пожалуйста, заполните все поля!";
    result.style.color = "red";
    return;
  }

  const res = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, display_name, role_id }),
  });

  const data = await res.json();

  if (data.error) {
    result.textContent = data.error;
    result.style.color = "red";
  } else {
    // переходим на страницу успеха
    window.location.href = "/success.html";
  }


});

document.getElementById("goLogin").addEventListener("click", () => {
  window.location.href = "/login.html";
});
