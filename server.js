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
// Константы ролей и утилиты
// ============================
const ROLE_CODES = {
  SUPER_ADMIN: "ADMIN_SUPER",
  AGENCY_ADMIN: "ADMIN_AGENCY",
  USER_ADMIN: "ADMIN_USER",
  AGENCY: "AGENCY",
  GUIDE: "GUIDE",
  USER: "USER"
};

const roleIdCache = new Map();

async function getRoleIdByCode(conn, code) {
  if (roleIdCache.has(code)) {
    return roleIdCache.get(code);
  }

  const [role] = await conn.query("SELECT id FROM roles WHERE code = ?", [code]);
  if (!role) {
    throw new Error(`Роль с кодом ${code} не найдена`);
  }
  const roleId = Number(role.id);
  roleIdCache.set(code, roleId);
  return roleId;
}

function normalizeUserRow(row) {
  if (!row) return null;
  const normalized = {
    id: Number(row.id),
    email: row.email,
    display_name: row.display_name,
    role_code: row.role_code || row.code,
    role_name: row.role_name || row.name,
    is_active: row.is_active !== undefined ? Boolean(row.is_active) : undefined,
    blocked_until: row.blocked_until ? new Date(row.blocked_until) : null,
    created_at: row.created_at ? new Date(row.created_at) : null,
    updated_at: row.updated_at ? new Date(row.updated_at) : null
  };

  if (row.phone) normalized.phone = row.phone;
  if (row.company_name) normalized.company_name = row.company_name;

  return normalized;
}

async function ensureUsersBlockedUntilColumn(conn) {
  try {
    await conn.query("ALTER TABLE users ADD COLUMN blocked_until DATETIME NULL DEFAULT NULL");
    console.log("✅ Добавлен столбец users.blocked_until");
  } catch (err) {
    if (err && err.code === "ER_DUP_FIELDNAME") {
      // Столбец уже существует – это нормально
      return;
    }
    throw err;
  }
}

async function seedRoles(conn) {
  const rolesToEnsure = [
    { code: ROLE_CODES.USER, name: "Пользователь" },
    { code: ROLE_CODES.GUIDE, name: "Гид" },
    { code: ROLE_CODES.AGENCY, name: "Агентство" },
    { code: ROLE_CODES.SUPER_ADMIN, name: "Главный администратор" },
    { code: ROLE_CODES.AGENCY_ADMIN, name: "Администратор агентств и гидов" },
    { code: ROLE_CODES.USER_ADMIN, name: "Администратор пользователей и экскурсий" }
  ];

  for (const role of rolesToEnsure) {
    await conn.query(
      "INSERT INTO roles (code, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)",
      [role.code, role.name]
    );
  }
}

async function initializeSystem() {
  let conn;
  try {
    conn = await pool.getConnection();
    await ensureUsersBlockedUntilColumn(conn).catch(err => {
      if (err) console.error("⚠️ Не удалось гарантировать наличие столбца blocked_until:", err);
    });

    await ensureBookingsAttendedColumn(conn).catch(err => {
      if (err) console.error("Could not ensure bookings.attended column:", err);
    });
    await seedRoles(conn);
  } catch (err) {
    console.error("❌ Ошибка инициализации ролей/схемы:", err);
  } finally {
    if (conn) conn.release();
  }
}

async function fetchUserWithRole(userId) {
  let conn;
  try {
    conn = await pool.getConnection();
    const [user] = await conn.query(
      `SELECT u.*, r.code AS role_code, r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [userId]
    );
    return normalizeUserRow(user);
  } finally {
    if (conn) conn.release();
  }
}

function requireRoles(allowedRoles = []) {
  return async (req, res, next) => {
    const requesterId = req.header("x-user-id");
    if (!requesterId) {
      return res.status(401).json({ error: "Не указан идентификатор администратора в заголовке X-User-Id" });
    }

    let conn;
    try {
      conn = await pool.getConnection();
      const [user] = await conn.query(
        `SELECT u.id, u.is_active, u.blocked_until, r.code AS role_code
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?`,
        [requesterId]
      );

      if (!user) {
        return res.status(401).json({ error: "Администратор не найден" });
      }

      if (!user.is_active) {
        return res.status(403).json({ error: "Учетная запись деактивирована" });
      }

      if (user.blocked_until) {
        const blockedUntil = new Date(user.blocked_until);
        const now = new Date();
        if (blockedUntil > now) {
          return res.status(403).json({
        error: "Access temporarily blocked until " + blockedUntil.toLocaleString("ru-RU")
          });
        }
      }

      if (!allowedRoles.includes(user.role_code)) {
        return res.status(403).json({ error: "Недостаточно прав для выполнения действия" });
      }

      req.authUser = {
        id: Number(user.id),
        role_code: user.role_code
      };

      next();
    } catch (err) {
      console.error("Ошибка проверки ролей администратора:", err);
      res.status(500).json({ error: "Ошибка авторизации администратора" });
    } finally {
      if (conn) conn.release();
    }
  };
}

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
  .then(async conn => {
    console.log("Connection with database established");
    conn.release();
    await initializeSystem();
  })
  .catch(err => console.error("Database connection error:", err));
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

    if (!user) return res.status(401).json({ error: "�?�?�>�?���?�?���'��>�? �?�� �?�����?��?" });
    const blockedUntil = user.blocked_until ? new Date(user.blocked_until) : null;
    if (blockedUntil && blockedUntil > new Date()) {
      return res.status(403).json({
        error: "Access temporarily blocked until " + blockedUntil.toLocaleString("ru-RU")
      });
    }

    if (!user.is_active)
      return res.status(403).json({ error: "�?�����?�?�' �?�����'��?��?�?�?���?" });

    const passwordMatch = password === user.password;
    if (!passwordMatch)
      return res.status(401).json({ error: "�?��?��?�?�<�� �����?�?�>�?" });

    delete user.password;
    user.id = Number(user.id);
    if (user.role_id !== undefined && user.role_id !== null) {
      user.role_id = Number(user.role_id);
    }
    if (blockedUntil) {
      user.blocked_until = blockedUntil.toISOString();
    }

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
  console.log("Создание бронирования:", req.body);

  const userId = Number(user_id);
  const excursionId = Number(excursion_id);

  if (Number.isNaN(userId) || Number.isNaN(excursionId)) {
    return res.status(400).json({ error: "Некорректные параметры" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const [user] = await conn.query(
      `SELECT u.id, u.is_active, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [userId]
    );

    if (!user) {
      return res.status(404).json({ error: "Пользователь не найден" });
    }

    if (!user.is_active) {
      return res.status(403).json({ error: "Учетная запись пользователя заблокирована" });
    }

    if (user.role_code !== ROLE_CODES.USER) {
      return res.status(403).json({ error: "Записываться на экскурсии могут только обычные пользователи" });
    }

    const [exists] = await conn.query(
      "SELECT id FROM bookings WHERE user_id = ? AND excursion_id = ?",
      [userId, excursionId]
    );

    if (exists) {
      return res.json({ success: false, message: "Вы уже записаны на эту экскурсию" });
    }

    await conn.query(
      "INSERT INTO bookings (user_id, excursion_id, booked_at) VALUES (?, ?, NOW())",
      [userId, excursionId]
    );

    console.log("Бронирование успешно создано");
    res.json({ success: true });
  } catch (err) {
    console.error("Ошибка бронирования:", err);
    res.status(500).json({ error: "Не удалось создать бронирование" });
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
      id: Number(row.id),
      guide_id: row.guide_id !== null ? Number(row.guide_id) : null,
      agency_id: row.agency_id !== null ? Number(row.agency_id) : null,
      price: row.price !== null ? Number(row.price) : null,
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

  const agencyId = Number(agency_id);
  if (!title || !date || Number.isNaN(agencyId) || agencyId <= 0) {
    return res.status(400).json({ error: "Не заполнены обязательные поля экскурсии" });
  }

  const guideId = guide_id ? Number(guide_id) : null;
  if (guide_id && Number.isNaN(guideId)) {
    return res.status(400).json({ error: "Некорректный идентификатор гида" });
  }

  const priceValue =
    price === null || price === undefined || price === ""
      ? 0
      : Number(price);
  if (Number.isNaN(priceValue) || priceValue < 0) {
    return res.status(400).json({ error: "Некорректное значение стоимости" });
  }

  const objectIds = Array.isArray(objects)
    ? Array.from(new Set(objects
        .map(objId => Number(objId))
        .filter(objId => !Number.isNaN(objId) && objId > 0)))
    : [];

  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const result = await conn.query(
      `INSERT INTO excursions (title, description, guide_id, agency_id, date, price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [
        title,
        description || null,
        guideId,
        agencyId,
        date,
        priceValue
      ]
    );

    const excursionId = Number(result.insertId);

    if (objectIds.length > 0) {
      for (const objectId of objectIds) {
        await conn.query(
          `INSERT INTO excursion_objects (excursion_id, heritage_object_id)
           VALUES (?, ?)`,
          [excursionId, objectId]
        );
      }
    }

    const [created] = await conn.query(
      `SELECT e.id, e.title, e.date, e.price, u.display_name AS guide_name
       FROM excursions e
       LEFT JOIN users u ON e.guide_id = u.id
       WHERE e.id = ?`,
      [excursionId]
    );

    await conn.commit();
    inTransaction = false;

    console.log("Excursion created, ID:", excursionId);
    res.json({
      success: true,
      excursion_id: excursionId,
      excursion: created
        ? {
            id: Number(created.id),
            title: created.title,
            date: created.date,
            price: created.price !== null ? Number(created.price) : null,
            guide_name: created.guide_name || null
          }
        : null
    });
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to create excursion:", err);
    res.status(500).json({ error: "Не удалось сохранить экскурсию" });
  } finally {
    if (conn) conn.release();
  }
});

app.get("/api/guide/:guide_id/excursions", async (req, res) => {
  const { guide_id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      `SELECT e.id,
              e.title,
              e.description,
              e.date,
              e.price,
              a.display_name AS agency_name,
              COUNT(b.id) AS bookings_count
       FROM excursions e
       JOIN users g ON e.guide_id = g.id
       LEFT JOIN users a ON e.agency_id = a.id
       LEFT JOIN bookings b ON e.id = b.excursion_id
       WHERE e.guide_id = ?
       ORDER BY e.date ASC`,
      [guide_id]
    );

async function ensureBookingsAttendedColumn(conn) {
  try {
    await conn.query("ALTER TABLE bookings ADD COLUMN attended TINYINT(1) NOT NULL DEFAULT 0");
    console.log("Added bookings.attended column");
  } catch (err) {
    if (err && err.code == "ER_DUP_FIELDNAME") {
      return;
    }
    throw err;
  }
}



    const normalized = rows.map(row => ({
      id: Number(row.id),
      title: row.title,
      description: row.description,
      date: row.date,
      price: row.price !== null ? Number(row.price) : null,
      agency_name: row.agency_name,
      bookings_count: Number(row.bookings_count)
    }));

    res.json(normalized);
  } catch (err) {
    console.error("Failed to load guide excursions:", err);
    res.status(500).json({ error: "Unable to load guide excursions" });
  } finally {
    if (conn) conn.release();
  }
});

app.put("/api/guide/excursions/:excursion_id/description", async (req, res) => {
  const { excursion_id } = req.params;
  let { description, title } = req.body || {};

  const updates = [];
  const params = [];

  if (title !== undefined) {
    title = typeof title === "string" ? title.trim() : title;
    if (!title) {
      return res.status(400).json({ error: "Title cannot be empty" });
    }
    updates.push("title = ?");
    params.push(title);
  }

  if (description !== undefined) {
    updates.push("description = ?");
    params.push(description || null);
  }

  if (!updates.length) {
    return res.json({ success: true });
  }

  params.push(excursion_id);

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query(
      `UPDATE excursions SET ${updates.join(", ")} WHERE id = ?`,
      params
    );

    const [updated] = await conn.query(
      `SELECT id, title, description FROM excursions WHERE id = ?`,
      [excursion_id]
    );

    res.json({
      success: true,
      excursion: updated
        ? {
            id: Number(updated.id),
            title: updated.title,
            description: updated.description
          }
        : null
    });
  } catch (err) {
    console.error("Failed to update excursion details:", err);
    res.status(500).json({ error: "Unable to update excursion" });
  } finally {
    if (conn) conn.release();
  }
});
;

app.get("/api/guide/excursions/:excursion_id/participants", async (req, res) => {
  const { excursion_id } = req.params;

  let conn;
  try {
    conn = await pool.getConnection();

    await ensureBookingsAttendedColumn(conn).catch(() => {});

    let rows;
    try {
      rows = await conn.query(
        `SELECT b.id,
                b.booked_at,
                COALESCE(b.attended, 0) AS attended,
                u.id AS user_id,
                u.display_name,
                u.email
         FROM bookings b
         JOIN users u ON b.user_id = u.id
         WHERE b.excursion_id = ?
         ORDER BY b.booked_at DESC`,
        [excursion_id]
      );
    } catch (queryErr) {
      if (queryErr && queryErr.code === "ER_BAD_FIELD_ERROR") {
        rows = await conn.query(
          `SELECT b.id,
                  b.booked_at,
                  NULL AS attended,
                  u.id AS user_id,
                  u.display_name,
                  u.email
           FROM bookings b
           JOIN users u ON b.user_id = u.id
           WHERE b.excursion_id = ?
           ORDER BY b.booked_at DESC`,
          [excursion_id]
        );
      } else {
        throw queryErr;
      }
    }

    const participants = rows.map(row => ({
      id: Number(row.id),
      user_id: Number(row.user_id),
      display_name: row.display_name,
      email: row.email,
      booked_at: row.booked_at,
      attended: row.attended !== undefined && row.attended !== null
        ? Boolean(Number(row.attended))
        : false
    }));

    res.json(participants);
  } catch (err) {
    console.error("Failed to fetch guide participants:", err);
    res.status(500).json({ error: "Unable to load participants" });
  } finally {
    if (conn) conn.release();
  }
});

;

app.put("/api/guide/bookings/:booking_id/attendance", async (req, res) => {
  const { booking_id } = req.params;
  const { attended } = req.body;

  if (typeof attended !== "boolean") {
    return res.status(400).json({ error: "Invalid attendance flag" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    await ensureBookingsAttendedColumn(conn).catch(() => {});

    try {
      await conn.query(
        `UPDATE bookings SET attended = ? WHERE id = ?`,
        [attended ? 1 : 0, booking_id]
      );
    } catch (queryErr) {
      if (queryErr && queryErr.code === "ER_BAD_FIELD_ERROR") {
        return res.status(501).json({ error: "Attendance tracking column is missing in bookings table" });
      }
      throw queryErr;
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to update attendance:", err);
    res.status(500).json({ error: "Unable to update attendance" });
  } finally {
    if (conn) conn.release();
  }
});

;
app.get("/api/agency/excursions/:excursion_id/bookings", async (req, res) => {
  const { excursion_id } = req.params;
  const { agency_id } = req.query;

  const excursionId = Number(excursion_id);
  const agencyId = Number(agency_id);

  if (Number.isNaN(excursionId) || excursionId <= 0 || Number.isNaN(agencyId) || agencyId <= 0) {
    return res.status(400).json({ error: "Некорректные параметры" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const [ownership] = await conn.query(
      `SELECT id FROM excursions WHERE id = ? AND agency_id = ?`,
      [excursionId, agencyId]
    );

    if (!ownership) {
      return res.status(404).json({ error: "Экскурсия не найдена" });
    }

    await ensureBookingsAttendedColumn(conn).catch(() => {});

    let rows;
    try {
      rows = await conn.query(
        `SELECT b.id,
                b.booked_at,
                COALESCE(b.attended, 0) AS attended,
                u.id AS user_id,
                u.display_name,
                u.email
         FROM bookings b
         JOIN users u ON b.user_id = u.id
         WHERE b.excursion_id = ?
         ORDER BY b.booked_at DESC`,
        [excursionId]
      );
    } catch (queryErr) {
      if (queryErr && queryErr.code === "ER_BAD_FIELD_ERROR") {
        rows = await conn.query(
          `SELECT b.id,
                  b.booked_at,
                  NULL AS attended,
                  u.id AS user_id,
                  u.display_name,
                  u.email
           FROM bookings b
           JOIN users u ON b.user_id = u.id
           WHERE b.excursion_id = ?
           ORDER BY b.booked_at DESC`,
          [excursionId]
        );
      } else {
        throw queryErr;
      }
    }

    const participants = rows.map(row => ({
      id: Number(row.id),
      user_id: Number(row.user_id),
      display_name: row.display_name,
      email: row.email,
      booked_at: row.booked_at,
      attended: row.attended !== undefined && row.attended !== null
        ? Boolean(Number(row.attended))
        : false
    }));

    res.json(participants);
  } catch (err) {
    console.error("Failed to load excursion participants:", err);
    res.status(500).json({ error: "Не удалось загрузить участников" });
  } finally {
    if (conn) conn.release();
  }
});

;



app.post("/api/agency/guides", async (req, res) => {
  const { display_name, email, password } = req.body;

  if (!display_name || !email || !password) {
    return res.status(400).json({ error: "Не заполнены обязательные поля" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const existing = await conn.query(
      `SELECT id FROM users WHERE email = ?`,
      [email]
    );

    if (existing.length > 0) {
      return res.status(409).json({ error: "Пользователь с таким email уже существует" });
    }

    const roleId = await getRoleIdByCode(conn, ROLE_CODES.GUIDE);

    const result = await conn.query(
      `INSERT INTO users (display_name, email, password, role_id, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, NOW())`,
      [display_name, email, password, roleId]
    );

    const newId = Number(result.insertId);
    const [created] = await conn.query(
      `SELECT id, display_name, email FROM users WHERE id = ?`,
      [newId]
    );

    res.status(201).json({
      success: true,
      guide: created
        ? {
            id: Number(created.id),
            display_name: created.display_name,
            email: created.email
          }
        : null
    });
  } catch (err) {
    console.error("Failed to create guide:", err);
    res.status(500).json({ error: "Не удалось создать гида" });
  } finally {
    if (conn) conn.release();
  }
});
;

app.delete("/api/agency/guides/:guide_id", async (req, res) => {
  const { guide_id } = req.params;
  const guideId = Number(guide_id);

  if (Number.isNaN(guideId) || guideId <= 0) {
    return res.status(400).json({ error: "Некорректный идентификатор гида" });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    const [guide] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [guideId]
    );

    if (!guide) {
      return res.status(404).json({ error: "Гид не найден" });
    }

    if (guide.role_code !== ROLE_CODES.GUIDE) {
      return res.status(400).json({ error: "Пользователь не является гидом" });
    }

    const userRoleId = await getRoleIdByCode(conn, ROLE_CODES.USER);
    await conn.query(
      `UPDATE users SET role_id = ? WHERE id = ?`,
      [userRoleId, guideId]
    );

    res.json({ success: true });
  } catch (err) {
    console.error("Ошибка изменения роли гида:", err);
    res.status(500).json({ error: "Не удалось изменить роль гида" });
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
        COUNT(*) AS total_excursions,
        COALESCE(SUM(booking_count), 0) AS total_bookings,
        COALESCE(SUM(CASE WHEN booking_count > 0 THEN price ELSE 0 END), 0) AS total_revenue
      FROM (
        SELECT e.id,
               COALESCE(e.price, 0) AS price,
               COUNT(b.id) AS booking_count
        FROM excursions e
        LEFT JOIN bookings b ON e.id = b.excursion_id
        WHERE e.agency_id = ?
        GROUP BY e.id, e.price
      ) t
    `, [agency_id]);

    const totals = stats || { total_excursions: 0, total_bookings: 0, total_revenue: 0 };

    res.json({
      total_excursions: Number(totals.total_excursions || 0),
      total_bookings: Number(totals.total_bookings || 0),
      total_revenue: Number(totals.total_revenue || 0)
    });
  } catch (err) {
    console.error("Failed to load agency stats:", err);
    res.status(500).json({ error: "Не удалось получить статистику" });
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
  const { id } = req.params;
  const { agency_id } = req.body;

  const excursionId = Number(id);
  const agencyId = Number(agency_id);

  if (Number.isNaN(excursionId) || excursionId <= 0 || Number.isNaN(agencyId) || agencyId <= 0) {
    return res.status(400).json({ success: false, error: "Некорректные параметры" });
  }

  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();

    const [ownership] = await conn.query(
      `SELECT id FROM excursions WHERE id = ? AND agency_id = ?`,
      [excursionId, agencyId]
    );

    if (!ownership) {
      return res.status(404).json({ success: false, error: "Экскурсия не найдена" });
    }

    await conn.beginTransaction();
    inTransaction = true;

    await conn.query('DELETE FROM bookings WHERE excursion_id = ?', [excursionId]);
    await conn.query('DELETE FROM excursion_objects WHERE excursion_id = ?', [excursionId]);
    await conn.query('DELETE FROM excursions WHERE id = ?', [excursionId]);

    await conn.commit();
    inTransaction = false;

    res.json({ success: true });
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to delete excursion:", err);
    res.status(500).json({ success: false, error: "Не удалось удалить экскурсию" });
  } finally {
    if (conn) conn.release();
  }
});
;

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
// ============================
// API: Agency admin (agencies & guides)
// ============================
app.get("/api/admin/agency/agencies", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.code = ?
       ORDER BY u.created_at DESC`,
      [ROLE_CODES.AGENCY]
    );
    res.json(rows.map(row => normalizeUserRow(row)));
  } catch (err) {
    console.error("Failed to load agencies for admin:", err);
    res.status(500).json({ error: "Failed to load agencies" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/admin/agency/agencies", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { email, password, display_name, user_id } = req.body;
  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const agencyRoleId = await getRoleIdByCode(conn, ROLE_CODES.AGENCY);
    let targetId;

    if (user_id) {
      const [candidate] = await conn.query(
        `SELECT u.id, r.code AS role_code
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?
         FOR UPDATE`,
        [user_id]
      );

      if (!candidate) {
        await conn.rollback();
        return res.status(404).json({ error: "User not found" });
      }

      if ([ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN].includes(candidate.role_code)) {
        await conn.rollback();
        return res.status(403).json({ error: "Cannot convert another administrator" });
      }

      await conn.query(
        "UPDATE users SET role_id = ?, is_active = 1 WHERE id = ?",
        [agencyRoleId, user_id]
      );

      targetId = Number(user_id);
    } else {
      if (!email || !password || !display_name) {
        await conn.rollback();
        return res.status(400).json({ error: "Email, password and display_name are required" });
      }

      const existing = await conn.query("SELECT id FROM users WHERE email = ?", [email]);
      if (existing.length > 0) {
        await conn.rollback();
        return res.status(409).json({ error: "Email already exists" });
      }

      const result = await conn.query(
        `INSERT INTO users (email, password, display_name, role_id, is_active, created_at)
         VALUES (?, ?, ?, ?, 1, NOW())`,
        [email, password, display_name, agencyRoleId]
      );

      targetId = Number(result.insertId);
    }

    const [created] = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [targetId]
    );

    await conn.commit();
    inTransaction = false;

    res.status(user_id ? 200 : 201).json(normalizeUserRow(created));
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to create/update agency:", err);
    res.status(500).json({ error: "Failed to save agency" });
  } finally {
    if (conn) conn.release();
  }
});

app.delete("/api/admin/agency/agencies/:id", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (!target) {
      return res.status(404).json({ error: "Agency not found" });
    }

    if (target.role_code !== ROLE_CODES.AGENCY) {
      return res.status(403).json({ error: "Only agency accounts can be removed here" });
    }

    try {
      await conn.query("DELETE FROM users WHERE id = ?", [id]);
    } catch (err) {
      if (err && err.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({ error: "Cannot delete agency with related records" });
      }
      throw err;
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to delete agency:", err);
    res.status(500).json({ error: "Failed to delete agency" });
  } finally {
    if (conn) conn.release();
  }
});

app.get("/api/admin/agency/guides", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.code = ?
       ORDER BY u.created_at DESC`,
      [ROLE_CODES.GUIDE]
    );
    res.json(rows.map(row => normalizeUserRow(row)));
  } catch (err) {
    console.error("Failed to load guides for admin:", err);
    res.status(500).json({ error: "Failed to load guides" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/admin/agency/guides", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { email, password, display_name, user_id } = req.body;
  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const guideRoleId = await getRoleIdByCode(conn, ROLE_CODES.GUIDE);
    let targetId;

    if (user_id) {
      const [candidate] = await conn.query(
        `SELECT u.id, r.code AS role_code
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?
         FOR UPDATE`,
        [user_id]
      );

      if (!candidate) {
        await conn.rollback();
        return res.status(404).json({ error: "User not found" });
      }

      if ([ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN].includes(candidate.role_code)) {
        await conn.rollback();
        return res.status(403).json({ error: "Cannot convert another administrator" });
      }

      await conn.query(
        "UPDATE users SET role_id = ?, is_active = 1 WHERE id = ?",
        [guideRoleId, user_id]
      );

      targetId = Number(user_id);
    } else {
      if (!email || !password || !display_name) {
        await conn.rollback();
        return res.status(400).json({ error: "Email, password and display_name are required" });
      }

      const existing = await conn.query("SELECT id FROM users WHERE email = ?", [email]);
      if (existing.length > 0) {
        await conn.rollback();
        return res.status(409).json({ error: "Email already exists" });
      }

      const result = await conn.query(
        `INSERT INTO users (email, password, display_name, role_id, is_active, created_at)
         VALUES (?, ?, ?, ?, 1, NOW())`,
        [email, password, display_name, guideRoleId]
      );

      targetId = Number(result.insertId);
    }

    const [created] = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [targetId]
    );

    await conn.commit();
    inTransaction = false;

    res.status(user_id ? 200 : 201).json(normalizeUserRow(created));
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to create/update guide:", err);
    res.status(500).json({ error: "Failed to save guide" });
  } finally {
    if (conn) conn.release();
  }
});

app.delete("/api/admin/agency/guides/:id", requireRoles([ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (!target) {
      return res.status(404).json({ error: "Guide not found" });
    }

    if (target.role_code !== ROLE_CODES.GUIDE) {
      return res.status(403).json({ error: "Only guide accounts can be removed here" });
    }

    try {
      await conn.query("DELETE FROM users WHERE id = ?", [id]);
    } catch (err) {
      if (err && err.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({ error: "Cannot delete guide with related records" });
      }
      throw err;
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to delete guide:", err);
    res.status(500).json({ error: "Failed to delete guide" });
  } finally {
    if (conn) conn.release();
  }
});

// ============================
// API: User/excursion admin
// ============================
app.get("/api/admin/user/users", requireRoles([ROLE_CODES.USER_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { search } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    const params = [ROLE_CODES.USER];
    let query = `
      SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE r.code = ?
    `;

    if (search) {
      query += ` AND (u.email LIKE ? OR u.display_name LIKE ?)`;
      const like = `%${search}%`;
      params.push(like, like);
    }

    query += " ORDER BY u.created_at DESC";

    const rows = await conn.query(query, params);
    res.json(rows.map(row => normalizeUserRow(row)));
  } catch (err) {
    console.error("Failed to load users for user admin:", err);
    res.status(500).json({ error: "Failed to load users" });
  } finally {
    if (conn) conn.release();
  }
});

app.delete("/api/admin/user/users/:id", requireRoles([ROLE_CODES.USER_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    if (target.role_code !== ROLE_CODES.USER) {
      return res.status(403).json({ error: "Only regular users can be removed here" });
    }

    try {
      await conn.query("DELETE FROM users WHERE id = ?", [id]);
    } catch (err) {
      if (err && err.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({ error: "Cannot delete user with related records" });
      }
      throw err;
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to delete user:", err);
    res.status(500).json({ error: "Failed to delete user" });
  } finally {
    if (conn) conn.release();
  }
});

app.get("/api/admin/user/excursions", requireRoles([ROLE_CODES.USER_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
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
        e.created_at,
        guide.display_name AS guide_name,
        agency.display_name AS agency_name
      FROM excursions e
      LEFT JOIN users guide ON e.guide_id = guide.id
      LEFT JOIN users agency ON e.agency_id = agency.id
      ORDER BY e.created_at DESC
    `);

    const normalized = rows.map(row => ({
      id: Number(row.id),
      title: row.title,
      description: row.description,
      date: row.date,
      price: row.price !== null ? Number(row.price) : null,
      created_at: row.created_at ? new Date(row.created_at) : null,
      guide_name: row.guide_name,
      agency_name: row.agency_name
    }));

    res.json(normalized);
  } catch (err) {
    console.error("Failed to load excursions for user admin:", err);
    res.status(500).json({ error: "Failed to load excursions" });
  } finally {
    if (conn) conn.release();
  }
});

app.delete("/api/admin/user/excursions/:id", requireRoles([ROLE_CODES.USER_ADMIN, ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const [exists] = await conn.query("SELECT id FROM excursions WHERE id = ?", [id]);
    if (!exists) {
      await conn.rollback();
      return res.status(404).json({ error: "Excursion not found" });
    }

    await conn.query("DELETE FROM bookings WHERE excursion_id = ?", [id]);
    await conn.query("DELETE FROM excursion_objects WHERE excursion_id = ?", [id]);
    await conn.query("DELETE FROM excursions WHERE id = ?", [id]);

    await conn.commit();
    inTransaction = false;

    res.json({ success: true });
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to delete excursion:", err);
    res.status(500).json({ error: "Failed to delete excursion" });
  } finally {
    if (conn) conn.release();
  }
});

// ============================
// API: Super admin
// ============================
app.get("/api/admin/super/admins", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(`
      SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE r.code IN (?, ?, ?)
      ORDER BY u.created_at DESC
    `, [ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN]);

    res.json(rows.map(row => normalizeUserRow(row)));
  } catch (err) {
    console.error("Failed to load admins:", err);
    res.status(500).json({ error: "Failed to load admins" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/admin/super/admins", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { email, password, display_name, role_code } = req.body;
  if (!email || !password || !display_name || !role_code) {
    return res.status(400).json({ error: "email, password, display_name and role_code are required" });
  }

  if (![ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN].includes(role_code)) {
    return res.status(400).json({ error: "Invalid admin role" });
  }

  let conn;
  let inTransaction = false;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const existing = await conn.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length > 0) {
      await conn.rollback();
      return res.status(409).json({ error: "Email already exists" });
    }

    const roleId = await getRoleIdByCode(conn, role_code);
    const result = await conn.query(
      `INSERT INTO users (email, password, display_name, role_id, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, NOW())`,
      [email, password, display_name, roleId]
    );

    const newId = Number(result.insertId);
    const [created] = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [newId]
    );

    await conn.commit();
    inTransaction = false;

    res.status(201).json(normalizeUserRow(created));
  } catch (err) {
    if (conn && inTransaction) {
      try { await conn.rollback(); } catch (_) {}
    }
    console.error("Failed to create admin:", err);
    res.status(500).json({ error: "Failed to create admin" });
  } finally {
    if (conn) conn.release();
  }
});

app.put("/api/admin/super/admins/:id/role", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  const { role_code } = req.body;

  if (![ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN].includes(role_code)) {
    return res.status(400).json({ error: "Invalid admin role" });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (!target) {
      return res.status(404).json({ error: "Admin not found" });
    }

    const roleId = await getRoleIdByCode(conn, role_code);
    await conn.query("UPDATE users SET role_id = ? WHERE id = ?", [roleId, id]);

    const [updated] = await conn.query(
      `SELECT u.id, u.email, u.display_name, u.is_active, u.blocked_until, u.created_at, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    res.json(normalizeUserRow(updated));
  } catch (err) {
    console.error("Failed to change admin role:", err);
    res.status(500).json({ error: "Failed to change admin role" });
  } finally {
    if (conn) conn.release();
  }
});

app.delete("/api/admin/super/admins/:id", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;

  if (Number(id) === req.authUser.id) {
    return res.status(400).json({ error: "Cannot delete your own account" });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (!target) {
      return res.status(404).json({ error: "Admin not found" });
    }

    if (![ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN].includes(target.role_code)) {
      return res.status(403).json({ error: "Target user is not an administrator" });
    }

    try {
      await conn.query("DELETE FROM users WHERE id = ?", [id]);
    } catch (err) {
      if (err && err.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({ error: "Cannot delete administrator with related records" });
      }
      throw err;
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to delete admin:", err);
    res.status(500).json({ error: "Failed to delete admin" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/admin/super/admins/:id/block", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;
  const { blocked_until, duration_hours } = req.body;

  if (Number(id) === req.authUser.id) {
    return res.status(400).json({ error: "Cannot block yourself" });
  }

  let until = blocked_until ? new Date(blocked_until) : null;
  if (!until && duration_hours) {
    until = new Date(Date.now() + Number(duration_hours) * 60 * 60 * 1000);
  }

  if (!until || Number.isNaN(until.getTime())) {
    return res.status(400).json({ error: "Provide blocked_until or duration_hours" });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? AND r.code IN (?, ?, ?)`,
      [id, ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN]
    );

    if (!target) {
      return res.status(404).json({ error: "Admin not found" });
    }

    await conn.query(
      "UPDATE users SET blocked_until = ? WHERE id = ?",
      [until, id]
    );

    res.json({ success: true, blocked_until: until.toISOString() });
  } catch (err) {
    console.error("Failed to block admin:", err);
    res.status(500).json({ error: "Failed to block admin" });
  } finally {
    if (conn) conn.release();
  }
});

app.post("/api/admin/super/admins/:id/unblock", requireRoles([ROLE_CODES.SUPER_ADMIN]), async (req, res) => {
  const { id } = req.params;

  let conn;
  try {
    conn = await pool.getConnection();
    const [target] = await conn.query(
      `SELECT u.id FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? AND r.code IN (?, ?, ?)`,
      [id, ROLE_CODES.SUPER_ADMIN, ROLE_CODES.AGENCY_ADMIN, ROLE_CODES.USER_ADMIN]
    );

    if (!target) {
      return res.status(404).json({ error: "Admin not found" });
    }

    await conn.query(
      "UPDATE users SET blocked_until = NULL WHERE id = ?",
      [id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error("Failed to unblock admin:", err);
    res.status(500).json({ error: "Failed to unblock admin" });
  } finally {
    if (conn) conn.release();
  }
});

const PORT = 5000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});






