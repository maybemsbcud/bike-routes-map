# Карта веломаршрутів міста (Варіант 14)

Навчальний вебзастосунок (SPA + локальний Node.js/Express API) для перегляду, фільтрації, візуалізації профілю висоти та додавання міських веломаршрутів.

## Запуск проєкту

```bash
cd server
npm install
npm start
```

Після запуску застосунок доступний за адресою `http://localhost:3000`, а API — за ендпоінтами `GET /api/routes` та `GET /api/routes/:id`.

---

## Аудит безпеки клієнтського застосунку (Практична робота №15)

### 1. Аудит використання `innerHTML` та усунення XSS-вразливостей

Під час аудиту файлу `script.js` було знайдено 8 місць використання `innerHTML`. Для кожного з них визначено джерело даних, рівень ризику та застосовано відповідний захист:

| № | Функція у `script.js` | Джерело даних | Ризик до виправлення | Спосіб виправлення |
|---|---|---|---|---|
| 1 | `createRouteCard(route)` | Введення користувача (`#route-name`), IndexedDB/localStorage, API (`name`, `difficulty`, `city`, `id`) | **Критичний (Stored / DOM XSS)** — рядок `<img src=x onerror="alert('XSS')">` у полі назви маршруту виконувався як HTML при рендері картки | Повністю переписано через `document.createElement()` та `textContent`, `id` кодується через `encodeURIComponent()` |
| 2 | `renderRouteDetail(params)` | Введення користувача та API (`name`, `city`, `difficulty`, `surface`, `elevationGainM`, `description`) | **Критичний (Stored / API XSS)** — ті самі дані підставлялися без екранування на сторінці деталей | Усі динамічні поля екрануються функцією `escapeHtml()`, `difficulty` в `href` кодується через `encodeURIComponent()` |
| 3 | `renderDifficultyFilter(params)` | URL hash (`#/difficulty/:level`) + `errorMessage` | **Високий (Reflected DOM XSS)** — параметр `level` із хешу URL вставлявся напряму в `<h2>` | Значення `level` екранується через `escapeHtml(level)` |
| 4 | `renderNotFound(customMessage)` | Повідомлення про помилку сервера (зокрема відбитий `id` у 404 з `/api/routes/:id`) | **Високий (Reflected DOM XSS)** — `customMessage` вставлялося в `innerHTML` без екранування | Переписано через `document.createElement()`, `textContent` та `replaceChildren()` |
| 5 | `renderHome()` / `renderToolbarAndStatus()` | `errorMessage` (відповідь сервера/помилка мережі) та статична розмітка | **Середній (DOM XSS через `errorMessage`)** | `errorMessage` екранується через `escapeHtml(errorMessage)` |
| 6 | `renderRouteDetail()` (індикатор завантаження) | Статичний текст | Низький (статичний рядок) | Переписано через `document.createElement()` + `textContent` + `replaceChildren()` |
| 7 | `renderRoutesList()` | Порожній рядок (очищення контейнера) | Безпечно | Замінено на `container.replaceChildren()` |
| 8 | `render()` | Порожній рядок (очищення `#app`) | Безпечно | Замінено на `app.replaceChildren()` |

### 2. Аудит `localStorage` та `IndexedDB`

- **`localStorage`**: зберігаються лише ключі `routes_data` (кеш масиву маршрутів у JSON) та `routes_migrated` (прапорець `"true"` про виконану міграцію).
- **`IndexedDB`** (`BikeRoutesDB`, сховище `routes`): зберігаються об'єкти маршрутів із полями `id`, `name`, `lengthKm`, `distanceKm`, `difficulty`, `city`, `surface`, `elevationGainM`, `description`, `isLocal`.
- **Висновок**: у клієнтських сховищах відсутні чутливі дані (паролі, токени автентифікації, персональні дані користувачів, платіжна інформація). Зберігаються виключно публічні та локальні довідкові дані веломаршрутів, що є безпечним для навчального застосунку.

### 3. Перевірка на відсутність захардкоджених секретів

Проведено пошук по всьому репозиторію (`script.js`, `index.html`, `server/server.js`, `server/data/routes.json`). Захардкоджених API-ключів, паролів, токенів або інших секретів немає. Клієнт звертається лише до локального відкритого API `/api/routes`.

### 4. Використання HTTPS при розгортанні

Для фінального розгортання обрано хостинг із автоматичним HTTPS за замовчуванням:
- **GitHub Pages** / **Netlify** / **Vercel** — для статичної клієнтської частини (з автоматичним TLS-сертифікатом Let's Encrypt);
- **Render** / **Railway** — для повного розгортання разом із Node.js/Express-сервером по протоколу `https://`.

Використання HTTPS захищає трафік від перехоплення та підміни (MITM) і забезпечує роботу сучасних Web API (Geolocation, Service Worker тощо), які браузери обмежують у небезпечному контексті `http://` (окрім `localhost`).

---

## Додаткове завдання (`extra-1`)

### 1. Профіль висоти на Canvas із реальних даних `routes.json` (ПР12)

- Кожен маршрут у `server/data/routes.json` розширено масивом точок `elevationProfile` (`{ km, altitude }`), де кінцева дистанція відповідає `distanceKm`, а сумарний набір висот узгоджений із `elevationGainM`.
- У `script.js` прибрано синтетичну формулу `Math.sin` / `Math.cos`: функція `getElevationPoints(route)` читає та валідує `route.elevationProfile`, а `normalizeRoutes()` передає профіль із `/api/routes` та `/api/routes/:id`.
- Функція `startElevationAnimation(route)` плавно анімує реальну криву висот через `requestAnimationFrame`, відображає опорні точки з `routes.json`, поточну висоту рухомого маркера та коректно обробляє маршрути без заданого профілю.

### 2. HTTP-заголовки безпеки та прибирання `Access-Control-Allow-Origin: *` (ПР14, ПР15)

- У `server/server.js` прибрано middleware з `Access-Control-Allow-Origin: *`, оскільки клієнтська частина (`index.html`, `script.js`, `css/`) і API (`/api/routes`) роздаються одним сервером Express на спільному origin (`http://localhost:3000`), тому запити виконуються в межах Same-Origin Policy і wildcard CORS є зайвим та небажаним.
- Додано заголовки безпеки для всіх відповідей сервера:
  - `X-Content-Type-Options: nosniff` — заборона MIME-sniffing;
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'` — сувора CSP без `'unsafe-inline'` і `'unsafe-eval'`;
  - `Referrer-Policy: strict-origin-when-cross-origin` та `X-Frame-Options: DENY`;
  - вимкнено заголовок `X-Powered-By` (`app.disable('x-powered-by')`).
- Для сумісності зі строгою директивою `style-src 'self'` інлайн-стилі елемента `#total-km` винесено з `script.js` у `css/style.css` (`.total-km`).
