document.getElementById("btnLogin").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();

  const result = document.getElementById("result");

  if (!email || !password) {
    result.textContent = "РџРѕР¶Р°Р»СѓР№СЃС‚Р°, Р·Р°РїРѕР»РЅРёС‚Рµ РІСЃРµ РїРѕР»СЏ!";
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

    // СЃРѕС…СЂР°РЅСЏРµРј РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
    localStorage.setItem("user", JSON.stringify(data.user));

    // РїРµСЂРµРЅР°РїСЂР°РІР»СЏРµРј РїРѕ СЂРѕР»Рё
    switch (data.user.role_code) {
      case "USER":
        window.location.href = "user.html";
        break;
      case "GUIDE":
        window.location.href = "guide.html";
        break;
      case "AGENCY":
        window.location.href = "agency.html";
        break;
      case "ADMIN_AGENCY":
        window.location.href = "/dashboard/admin_agency.html";
        break;
      case "ADMIN_USER":
        window.location.href = "/dashboard/admin_user.html";
        break;
      case "ADMIN_SUPER":
        window.location.href = "/dashboard/admin_super.html";
        break;
      default:
        result.textContent = "РќРµРёР·РІРµСЃС‚РЅР°СЏ СЂРѕР»СЊ. РћР±СЂР°С‚РёС‚РµСЃСЊ Рє Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂСѓ.";
        result.style.color = "red";
    }
  } catch (err) {
    console.error("РћС€РёР±РєР°:", err);
    result.textContent = "РћС€РёР±РєР° РїРѕРґРєР»СЋС‡РµРЅРёСЏ Рє СЃРµСЂРІРµСЂСѓ.";
    result.style.color = "red";
  }
});

