const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();
app.disable('x-powered-by');
const PORT = Number(process.env.PORT) || 3000;

// Шлях до кореня клієнтського застосунку (index.html, script.js, css/, assets/)
const CLIENT_ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(__dirname, 'data', 'routes.json');

/**
 * Завантаження локального масиву веломаршрутів із JSON-файлу.
 * @returns {Array<Object>}
 */
function loadRoutesData() {
    const raw = fs.readFileSync(DATA_PATH, 'utf-8');
    return JSON.parse(raw);
}

const routes = loadRoutesData();

// Логування вхідних HTTP-запитів у термінал
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
});

// HTTP-заголовки безпеки (Додаткове завдання extra-1: ПР14, ПР15).
// Заголовок Access-Control-Allow-Origin: * прибрано: клієнт (index.html, script.js)
// і API (/api/routes) обслуговуються цим самим сервером на одному origin,
// тому діє стандартна Same-Origin Policy і відкритий wildcard CORS не потрібен.
const CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
});

// --- API-ендпоінти (Варіант 14: Карта веломаршрутів міста) ---

/**
 * GET /api/routes
 * Повертає весь локальний список маршрутів як JSON (Content-Type: application/json).
 * Підтримує опційний query-параметр ?difficulty=Легка|Середня|Важка для фільтрації на сервері.
 */
app.get('/api/routes', (req, res) => {
    const { difficulty } = req.query;

    if (difficulty) {
        const filtered = routes.filter(
            (route) => route.difficulty.toLowerCase() === String(difficulty).toLowerCase()
        );
        return res.status(200).json(filtered);
    }

    res.status(200).json(routes);
});

/**
 * GET /api/routes/:id
 * Повертає один маршрут за його ідентифікатором або HTTP 404 із JSON-повідомленням.
 */
app.get('/api/routes/:id', (req, res) => {
    const requestedId = String(req.params.id);
    const route = routes.find((item) => String(item.id) === requestedId);

    if (!route) {
        return res.status(404).json({
            error: `Маршрут з id "${requestedId}" не знайдено`
        });
    }

    res.status(200).json(route);
});

// Обробка будь-яких невідомих шляхів у межах /api/* з кодом 404 та JSON-відповіддю
app.use('/api', (req, res) => {
    res.status(404).json({
        error: `API-ендпоінт "${req.method} ${req.originalUrl}" не знайдено`
    });
});

// --- Роздача статичних файлів клієнтської частини ---
// Роздаємо лише файли та теки фронтенду, не відкриваючи службові теки (server/, .git/, node_modules/)
app.use('/css', express.static(path.join(CLIENT_ROOT, 'css')));
app.use('/assets', express.static(path.join(CLIENT_ROOT, 'assets')));
app.use('/js', express.static(path.join(CLIENT_ROOT, 'js')));

app.get('/', (req, res) => {
    res.sendFile(path.join(CLIENT_ROOT, 'index.html'));
});

app.get('/index.html', (req, res) => {
    res.sendFile(path.join(CLIENT_ROOT, 'index.html'));
});

app.get('/script.js', (req, res) => {
    res.sendFile(path.join(CLIENT_ROOT, 'script.js'));
});

// Обробка всіх інших неіснуючих шляхів — повертаємо 404 із JSON-повідомленням
app.use((req, res) => {
    res.status(404).json({
        error: `Ресурс "${req.originalUrl}" не знайдено`
    });
});

// Глобальний обробник непередбачених помилок сервера
app.use((err, req, res, next) => {
    console.error('Внутрішня помилка сервера:', err);
    res.status(500).json({
        error: 'Внутрішня помилка сервера'
    });
});

app.listen(PORT, () => {
    console.log(`Сервер веломаршрутів запущено на http://localhost:${PORT}`);
    console.log(`API списку маршрутів: http://localhost:${PORT}/api/routes`);
    console.log(`API деталей маршруту: http://localhost:${PORT}/api/routes/1`);
});
