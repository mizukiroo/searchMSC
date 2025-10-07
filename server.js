// ============================
// 📦 Импорты и настройка Express
// ============================
const express = require("express");
const mariadb = require("mariadb");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

// ============================
// 🔗 Подключение к базе данных
// ============================
const pool = mariadb.createPool({
  host: "localhost",
  user: "root",
  password: "",
  database: "heritage_db",
  connectionLimit: 5
});

pool.getConnection()
  .then(conn => {
    console.log("✅ Подключение к БД установлено");
    conn.release();
  })
  .catch(err => console.error("❌ Ошибка подключения к БД:", err));


// ============================
// 🔍 Поиск объектов
// ============================
app.get("/api/objects", async (req, res) => {
  const q = `%${req.query.q || ""}%`;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT o.id,
             o.name_on_doc AS name,
             d.name AS district,
             c.name AS category,
             s.name AS status,
             a.name AS adm_area
      FROM heritage_objects o
      LEFT JOIN districts d ON o.district_id = d.id
      LEFT JOIN categories c ON o.category_id = c.id
      LEFT JOIN statuses s ON o.status_id = s.id
      LEFT JOIN adm_areas a ON o.adm_area_id = a.id
      WHERE o.name_on_doc LIKE ?
         OR d.name LIKE ?
         OR c.name LIKE ?
         OR s.name LIKE ?
         OR a.name LIKE ?
      LIMIT 100
    `, [q, q, q, q, q]);
    res.json(rows);
  } catch (err) {
    console.error("Ошибка при получении объектов:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// 👤 Вход пользователя
// ============================
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  let conn;
  try {
    conn = await pool.getConnection();
    const [user] = await conn.query(`
      SELECT u.*, r.code AS role_code, r.name AS role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.email = ?`, [email]);

    if (!user) return res.status(401).json({ error: "Пользователь не найден" });
    if (!user.is_active)
      return res.status(403).json({ error: "Аккаунт деактивирован" });

    const passwordMatch = password === user.password;
    if (!passwordMatch)
      return res.status(401).json({ error: "Неверный пароль" });

    delete user.password;
    res.json({ success: true, user });
  } catch (err) {
    console.error("Ошибка входа:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// 🧾 Регистрация
// ============================
app.post("/api/register", async (req, res) => {
  const { email, password, display_name, role_id } = req.body;

  if (!email || !password || !display_name || !role_id) {
    return res.status(400).json({ error: "Все поля обязательны" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const existing = await conn.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: "Такой email уже зарегистрирован" });
    }

    await conn.query(`
      INSERT INTO users (email, password, display_name, role_id, is_active)
      VALUES (?, ?, ?, ?, 1)`, [email, password, display_name, role_id]);

    console.log(`✅ Новый пользователь: ${email}`);
    res.json({ success: true });
  } catch (err) {
    console.error("Ошибка регистрации:", err);
    res.status(500).json({ error: "Ошибка при добавлении пользователя" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// ⭐ Избранное
// ============================
app.post("/api/favorites", async (req, res) => {
  const { user_id, heritage_object_id, excursion_id } = req.body;
  console.log("📌 Избранное:", req.body);

  if (!user_id || (!heritage_object_id && !excursion_id)) {
    return res.status(400).json({ error: "Не хватает данных" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const [exists] = await conn.query(`
      SELECT id FROM favorites
      WHERE user_id = ?
      AND COALESCE(heritage_object_id, 0) = COALESCE(?, 0)
      AND COALESCE(excursion_id, 0) = COALESCE(?, 0)
    `, [user_id, heritage_object_id, excursion_id]);

    if (exists) {
      await conn.query(`
        DELETE FROM favorites
        WHERE user_id = ?
        AND COALESCE(heritage_object_id, 0) = COALESCE(?, 0)
        AND COALESCE(excursion_id, 0) = COALESCE(?, 0)
      `, [user_id, heritage_object_id, excursion_id]);
      console.log("❌ Удалено из избранного");
      res.json({ success: true, action: "removed" });
    } else {
      await conn.query(`
        INSERT INTO favorites (user_id, heritage_object_id, excursion_id, added_at)
        VALUES (?, ?, ?, NOW())
      `, [user_id, heritage_object_id, excursion_id]);
      console.log("⭐ Добавлено в избранное");
      res.json({ success: true, action: "added" });
    }
  } catch (err) {
    console.error("Ошибка favorites:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

app.get("/api/favorites", async (req, res) => {
  const { user_id } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT
        f.id,
        o.name_on_doc AS heritage_name,
        e.title AS excursion_title,
        e.date AS excursion_date,
        e.price AS excursion_price
      FROM favorites f
      LEFT JOIN heritage_objects o ON f.heritage_object_id = o.id
      LEFT JOIN excursions e ON f.excursion_id = e.id
      WHERE f.user_id = ?
      ORDER BY f.added_at DESC
    `, [user_id]);
    res.json(rows);
  } catch (err) {
    console.error("Ошибка получения избранного:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// 📅 Экскурсии и бронирование
// ============================
app.get("/api/excursions", async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT e.id, e.title, e.description, e.date, e.price,
             g.display_name AS guide_name
      FROM excursions e
      LEFT JOIN users g ON e.guide_id = g.id
      ORDER BY e.date ASC
    `);
    res.json(rows);
  } catch (err) {
    console.error("Ошибка /api/excursions:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/bookings", async (req, res) => {
  const { user_id, excursion_id } = req.body;
  console.log("📅 Запись на экскурсию:", req.body);

  if (!user_id || !excursion_id) {
    return res.status(400).json({ error: "Не хватает данных" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const [exists] = await conn.query(
      "SELECT id FROM bookings WHERE user_id = ? AND excursion_id = ?",
      [user_id, excursion_id]
    );

    if (exists) {
      res.json({ success: false, message: "Вы уже записаны на эту экскурсию" });
      return;
    }

    await conn.query(
      "INSERT INTO bookings (user_id, excursion_id, booked_at) VALUES (?, ?, NOW())",
      [user_id, excursion_id]
    );

    console.log("✅ Успешная запись");
    res.json({ success: true });
  } catch (err) {
    console.error("Ошибка бронирования:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

app.get("/api/bookings", async (req, res) => {
  const { user_id } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT b.id, e.title AS excursion_title, e.date, e.price,
             u.display_name AS guide_name
      FROM bookings b
      JOIN excursions e ON b.excursion_id = e.id
      LEFT JOIN users u ON e.guide_id = u.id
      WHERE b.user_id = ?
      ORDER BY e.date ASC
    `, [user_id]);
    res.json(rows);
  } catch (err) {
    console.error("Ошибка получения бронирований:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// 🚀 Запуск сервера
// ============================
const PORT = 5000;
app.listen(PORT, () => {
  console.log(`✅ Сервер запущен на http://localhost:${PORT}`);
});
