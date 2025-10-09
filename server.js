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
// server.js - глобальная обработка BigInt
BigInt.prototype.toJSON = function() {
    return Number(this);
};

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
// ⭐ Избранное - ПРОСТАЯ РАБОЧАЯ ВЕРСИЯ
// ============================
app.post("/api/favorites", async (req, res) => {
  const { user_id, heritage_object_id, excursion_id } = req.body;
  console.log("📌 Избранное - полученные данные:", req.body);

  let conn;
  try {
    conn = await pool.getConnection();

    // Простая проверка существования
    const [exists] = await conn.query(
      `SELECT id FROM favorites WHERE user_id = ? AND
       (heritage_object_id = ? OR excursion_id = ?)`,
      [user_id, heritage_object_id || 0, excursion_id || 0]
    );

    if (exists) {
      // Удаляем
      await conn.query(
        `DELETE FROM favorites WHERE user_id = ? AND
         (heritage_object_id = ? OR excursion_id = ?)`,
        [user_id, heritage_object_id || 0, excursion_id || 0]
      );
      console.log("❌ Удалено из избранного");
      res.json({ success: true, action: "removed" });
    } else {
      // Добавляем
      await conn.query(
        `INSERT INTO favorites (user_id, heritage_object_id, excursion_id, added_at)
         VALUES (?, ?, ?, NOW())`,
        [user_id, heritage_object_id, excursion_id]
      );
      console.log("⭐ Добавлено в избранное");
      res.json({ success: true, action: "added" });
    }
  } catch (err) {
    console.error("❌ Ошибка favorites:", err);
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
        f.heritage_object_id,
        f.excursion_id,
        o.name_on_doc AS heritage_name,
        e.title AS excursion_title,
        e.date AS excursion_date,
        e.price AS excursion_price,
        f.added_at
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
      SELECT
        e.id,
        e.title,
        e.description,
        e.date,
        e.price,
        u.display_name AS guide_name,
        a.display_name AS agency_name,
        COUNT(DISTINCT eo.heritage_object_id) as objects_count,
        COUNT(DISTINCT b.id) as bookings_count
      FROM excursions e
      LEFT JOIN users u ON e.guide_id = u.id
      LEFT JOIN users a ON e.agency_id = a.id
      LEFT JOIN excursion_objects eo ON e.id = eo.excursion_id
      LEFT JOIN bookings b ON e.id = b.excursion_id
      WHERE e.date >= CURDATE()
      GROUP BY e.id, u.display_name, a.display_name
      ORDER BY e.date ASC
    `);

    // Преобразуем BigInt в Number
    const convertedRows = rows.map(row => ({
      ...row,
      id: Number(row.id),
      price: row.price ? Number(row.price) : null,
      objects_count: Number(row.objects_count),
      bookings_count: Number(row.bookings_count)
    }));

    res.json(convertedRows);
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

// Получение пользователей по роли
app.get("/api/users", async (req, res) => {
  const { role } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    let query = `
      SELECT u.id, u.email, u.display_name, r.code as role_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.is_active = 1
    `;

    if (role) {
      query += ` AND r.code = ?`;
    }

    const rows = await conn.query(query, role ? [role] : []);
    res.json(rows);
  } catch (err) {
    console.error("Ошибка получения пользователей:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});


// ============================
// 🏢 КАБИНЕТ АГЕНТСТВА
// ============================

// Получение экскурсий агентства
app.get("/api/agency/:agency_id/excursions", async (req, res) => {
  const { agency_id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT e.*,
             u.display_name as guide_name,
             COUNT(DISTINCT b.id) as bookings_count,
             COUNT(DISTINCT eo.heritage_object_id) as objects_count
      FROM excursions e
      LEFT JOIN users u ON e.guide_id = u.id
      LEFT JOIN bookings b ON e.id = b.excursion_id
      LEFT JOIN excursion_objects eo ON e.id = eo.excursion_id
      WHERE e.agency_id = ?
      GROUP BY e.id
      ORDER BY e.date ASC
    `, [agency_id]);

    // Преобразуем BigInt в Number
    const convertedRows = rows.map(row => ({
      ...row,
      bookings_count: Number(row.bookings_count),
      objects_count: Number(row.objects_count)
    }));

    res.json(convertedRows);
  } catch (err) {
    console.error("Ошибка получения экскурсий агентства:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// Создание экскурсии агентством
app.post("/api/agency/excursions", async (req, res) => {
  const { title, description, guide_id, agency_id, date, price, objects } = req.body;
  console.log("🏢 Создание экскурсии:", req.body);

  let conn;
  try {
    conn = await pool.getConnection();

    // Создаем экскурсию
    const result = await conn.query(`
      INSERT INTO excursions (title, description, guide_id, agency_id, date, price, created_at)
      VALUES (?, ?, ?, ?, ?, ?, NOW())
    `, [title, description, guide_id, agency_id, date, price || 0]);

    const excursionId = result.insertId;

    // Добавляем объекты в экскурсию
    if (objects && objects.length > 0) {
      for (const objectId of objects) {
        await conn.query(`
          INSERT INTO excursion_objects (excursion_id, heritage_object_id)
          VALUES (?, ?)
        `, [excursionId, objectId]);
      }
    }

    console.log("✅ Экскурсия создана, ID:", excursionId);
    res.json({ success: true, excursion_id: excursionId });
  } catch (err) {
    console.error("Ошибка создания экскурсии:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// Статистика агентства
app.get("/api/agency/:agency_id/stats", async (req, res) => {
  const { agency_id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const [stats] = await conn.query(`
      SELECT
        COUNT(DISTINCT e.id) as total_excursions,
        COUNT(DISTINCT b.id) as total_bookings,
        COALESCE(SUM(e.price), 0) as total_revenue
      FROM excursions e
      LEFT JOIN bookings b ON e.id = b.excursion_id
      WHERE e.agency_id = ?
    `, [agency_id]);

    // Преобразуем BigInt в Number
    const convertedStats = {
      total_excursions: Number(stats.total_excursions),
      total_bookings: Number(stats.total_bookings),
      total_revenue: Number(stats.total_revenue)
    };

    res.json(convertedStats);
  } catch (err) {
    console.error("Ошибка получения статистики агентства:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});
// Получение пользователей по роли
app.get("/api/users", async (req, res) => {
  const { role } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();

    let query = `
      SELECT u.id, u.email, u.display_name, r.code as role_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.is_active = 1
    `;
    let params = [];

    if (role) {
      query += ` AND r.code = ?`;
      params.push(role);
    }

    const rows = await conn.query(query, params);

    // Преобразуем BigInt в Number
    const convertedRows = rows.map(row => ({
      ...row,
      id: Number(row.id)
    }));

    res.json(convertedRows);
  } catch (err) {
    console.error("Ошибка получения пользователей:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});
// server.js - эндпоинт удаления экскурсии
// ============================
// 🗑️ Удаление экскурсии агентством
// ============================
app.delete("/api/agency/excursions/:id", async (req, res) => {
    let conn;
    try {
        const excursionId = req.params.id;
        const { agency_id } = req.body;

        if (!agency_id) {
            return res.status(400).json({
                success: false,
                error: "Не указан ID агентства"
            });
        }

        conn = await pool.getConnection();

        // Проверяем, принадлежит ли экскурсия агентству
        const checkResult = await conn.query(
            'SELECT * FROM excursions WHERE id = ? AND agency_id = ?',
            [excursionId, agency_id]
        );

        if (checkResult.length === 0) {
            return res.status(404).json({
                success: false,
                error: "Экскурсия не найдена или у вас нет прав для её удаления"
            });
        }

        // Удаляем в транзакции
        await conn.query('START TRANSACTION');

        // Удаляем связанные записи (бронирования и объекты)
        await conn.query('DELETE FROM bookings WHERE excursion_id = ?', [excursionId]);
        await conn.query('DELETE FROM excursion_objects WHERE excursion_id = ?', [excursionId]);

        // Удаляем саму экскурсию
        await conn.query('DELETE FROM excursions WHERE id = ?', [excursionId]);

        await conn.query('COMMIT');

        res.json({
            success: true,
            message: "Экскурсия успешно удалена"
        });

    } catch (error) {
        // Откатываем транзакцию в случае ошибки
        if (conn) await conn.query('ROLLBACK').catch(() => {});

        console.error("Ошибка удаления экскурсии:", error);
        res.status(500).json({
            success: false,
            error: "Ошибка базы данных при удалении экскурсии",
            details: error.message
        });
    } finally {
        if (conn) conn.release();
    }
});

// ============================
// ❌ Отмена бронирования
// ============================
app.delete("/api/bookings/:id", async (req, res) => {
  const bookingId = req.params.id;
  let conn;
  try {
    conn = await pool.getConnection();

    await conn.query("DELETE FROM bookings WHERE id = ?", [bookingId]);

    res.json({ success: true, message: "Бронирование отменено" });
  } catch (err) {
    console.error("Ошибка отмены бронирования:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// ============================
// 📊 Статистика пользователя
// ============================
app.get("/api/user/:user_id/stats", async (req, res) => {
  const { user_id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();

    const [stats] = await conn.query(`
      SELECT
        COUNT(DISTINCT f.id) as total_favorites,
        COUNT(DISTINCT b.id) as total_bookings,
        COUNT(DISTINCT CASE WHEN e.date < NOW() THEN b.id END) as visited_excursions
      FROM users u
      LEFT JOIN favorites f ON u.id = f.user_id
      LEFT JOIN bookings b ON u.id = b.user_id
      LEFT JOIN excursions e ON b.excursion_id = e.id
      WHERE u.id = ?
    `, [user_id]);

    const convertedStats = {
      total_favorites: Number(stats.total_favorites),
      total_bookings: Number(stats.total_bookings),
      visited_excursions: Number(stats.visited_excursions)
    };

    res.json(convertedStats);
  } catch (err) {
    console.error("Ошибка получения статистики пользователя:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});
// ============================
// 👥 УПРАВЛЕНИЕ РОЛЯМИ ПОЛЬЗОВАТЕЛЕЙ
// ============================

// Получение всех пользователей с фильтрацией
app.get("/api/admin/users", async (req, res) => {
  const { search, role, status, page = 1, limit = 10 } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();

    let query = `
      SELECT u.id, u.email, u.display_name, u.is_active, u.created_at,
             r.id as role_id, r.code as role_code, r.name as role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE 1=1
    `;
    let params = [];
    let countParams = [];

    // Фильтр по поиску
    if (search) {
      query += ` AND (u.email LIKE ? OR u.display_name LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
      countParams.push(`%${search}%`, `%${search}%`);
    }

    // Фильтр по роли
    if (role) {
      query += ` AND r.code = ?`;
      params.push(role);
      countParams.push(role);
    }

    // Фильтр по статусу
    if (status === 'active') {
      query += ` AND u.is_active = 1`;
    } else if (status === 'inactive') {
      query += ` AND u.is_active = 0`;
    }

    // Получаем общее количество
    const countQuery = `SELECT COUNT(*) as total FROM users u JOIN roles r ON u.role_id = r.id WHERE 1=1${search ? ' AND (u.email LIKE ? OR u.display_name LIKE ?)' : ''}${role ? ' AND r.code = ?' : ''}${status === 'active' ? ' AND u.is_active = 1' : status === 'inactive' ? ' AND u.is_active = 0' : ''}`;

    const [countResult] = await conn.query(countQuery, countParams);
    const total = countResult.total;

    // Добавляем пагинацию
    const offset = (page - 1) * limit;
    query += ` ORDER BY u.created_at DESC LIMIT ? OFFSET ?`;
    params.push(parseInt(limit), offset);

    const rows = await conn.query(query, params);

    // Преобразуем BigInt
    const convertedRows = rows.map(row => ({
      ...row,
      id: Number(row.id),
      role_id: Number(row.role_id)
    }));

    res.json({
      users: convertedRows,
      total: Number(total),
      page: Number(page),
      totalPages: Math.ceil(total / limit)
    });
  } catch (err) {
    console.error("Ошибка получения пользователей:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// Изменение роли пользователя
app.put("/api/admin/users/:user_id/role", async (req, res) => {
  const { user_id } = req.params;
  const { role_code } = req.body;

  console.log(`🔄 Изменение роли пользователя ${user_id} на ${role_code}`);

  let conn;
  try {
    conn = await pool.getConnection();

    // Получаем ID роли по коду
    const [role] = await conn.query(
      "SELECT id FROM roles WHERE code = ?",
      [role_code]
    );

    if (!role) {
      return res.status(400).json({ error: "Роль не найдена" });
    }

    // Обновляем роль пользователя
    await conn.query(
      "UPDATE users SET role_id = ? WHERE id = ?",
      [role.id, user_id]
    );

    console.log(`✅ Роль пользователя ${user_id} изменена на ${role_code}`);
    res.json({ success: true, message: "Роль пользователя изменена" });
  } catch (err) {
    console.error("Ошибка изменения роли:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// Блокировка/разблокировка пользователя
app.put("/api/admin/users/:user_id/status", async (req, res) => {
  const { user_id } = req.params;
  const { is_active } = req.body;

  let conn;
  try {
    conn = await pool.getConnection();

    await conn.query(
      "UPDATE users SET is_active = ? WHERE id = ?",
      [is_active, user_id]
    );

    const action = is_active ? "разблокирован" : "заблокирован";
    console.log(`✅ Пользователь ${user_id} ${action}`);
    res.json({ success: true, message: `Пользователь ${action}` });
  } catch (err) {
    console.error("Ошибка изменения статуса:", err);
    res.status(500).json({ error: "Ошибка базы данных" });
  } finally {
    if (conn) conn.release();
  }
});

// Статистика пользователей
app.get("/api/admin/users/stats", async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();

    const [stats] = await conn.query(`
      SELECT
        COUNT(*) as total_users,
        COUNT(CASE WHEN r.code = 'GUIDE' THEN 1 END) as total_guides,
        COUNT(CASE WHEN r.code = 'AGENCY' THEN 1 END) as total_agencies,
        COUNT(CASE WHEN u.is_active = 1 THEN 1 END) as active_users
      FROM users u
      JOIN roles r ON u.role_id = r.id
    `);

    const convertedStats = {
      total_users: Number(stats.total_users),
      total_guides: Number(stats.total_guides),
      total_agencies: Number(stats.total_agencies),
      active_users: Number(stats.active_users)
    };

    res.json(convertedStats);
  } catch (err) {
    console.error("Ошибка получения статистики пользователей:", err);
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
