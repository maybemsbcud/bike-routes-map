// Локальний API-ендпоінт Node.js-сервера (Практична робота №14)
const API_URL = '/api/routes';
const AVERAGE_SPEED_KMH = 15;

let routesData = [];
let isLoading = false;
let errorMessage = '';
let elevationAnimId = null;

function saveToLocalStorage(items) {
    try {
        localStorage.setItem('routes_data', JSON.stringify(items));
    } catch (error) {
        console.error('Помилка запису в localStorage:', error);
    }
}

function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem('routes_data');
        return raw ? JSON.parse(raw) : [];
    } catch (error) {
        console.error('Помилка зчитування з localStorage:', error);
        return [];
    }
}

const DB_NAME = 'BikeRoutesDB';
const DB_VERSION = 1;
const STORE_NAME = 'routes';

function openDB() {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('IndexedDB не підтримується браузером або недоступна'));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function putItem(item) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function getAllItems() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
    });
}

async function deleteItem(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function clearAllItems() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function migrateLocalStorageToIndexedDB() {
    const isMigrated = localStorage.getItem('routes_migrated');
    if (isMigrated === 'true') {
        return;
    }

    const localData = loadFromLocalStorage();
    if (localData && localData.length > 0) {
        for (const item of localData) {
            await putItem(item);
        }
    }
    localStorage.setItem('routes_migrated', 'true');
}

/**
 * Повертає реальні точки профілю висоти маршруту з даних routes.json (route.elevationProfile).
 * Синтетична генерація через sin/cos більше не використовується.
 */
function getElevationPoints(route) {
    if (!route || !Array.isArray(route.elevationProfile)) return [];

    return route.elevationProfile
        .map((point) => ({
            km: Number(point.km),
            altitude: Number(point.altitude)
        }))
        .filter((point) => Number.isFinite(point.km) && Number.isFinite(point.altitude))
        .sort((a, b) => a.km - b.km);
}

function stopElevationAnimation() {
    if (elevationAnimId) {
        cancelAnimationFrame(elevationAnimId);
        elevationAnimId = null;
    }
}

function startElevationAnimation(route) {
    stopElevationAnimation();

    const canvas = document.querySelector('#elevation-chart');
    if (!canvas || !route) return;

    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const points = getElevationPoints(route);

    if (points.length < 2) {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#666';
        ctx.font = '14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Дані профілю висоти для цього маршруту відсутні', width / 2, height / 2);
        ctx.textAlign = 'start';
        return;
    }

    const padding = { top: 30, right: 36, bottom: 40, left: 55 };

    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const minAlt = Math.min(...points.map(p => p.altitude)) - 10;
    const maxAlt = Math.max(...points.map(p => p.altitude)) + 15;
    const altRange = Math.max(maxAlt - minAlt, 1);
    const maxKm = points[points.length - 1].km || 1;

    const toCanvasCoords = (km, alt) => {
        const x = padding.left + (km / maxKm) * chartW;
        const y = padding.top + chartH - ((alt - minAlt) / altRange) * chartH;
        return { x, y };
    };

    let progress = 0;
    const durationFrames = 60;

    const renderFrame = () => {
        progress = Math.min(progress + (1 / durationFrames), 1);

        ctx.clearRect(0, 0, width, height);

        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 1;
        ctx.fillStyle = '#666';
        ctx.font = '12px system-ui, sans-serif';

        const gridLines = 4;
        for (let i = 0; i <= gridLines; i++) {
            const y = padding.top + (chartH / gridLines) * i;
            const altVal = Math.round(maxAlt - (altRange / gridLines) * i);
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
            ctx.fillText(`${altVal} м`, 8, y + 4);
        }

        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top + chartH);
        ctx.lineTo(width - padding.right, padding.top + chartH);
        ctx.strokeStyle = '#9e9e9e';
        ctx.stroke();

        // Підписи осі X за реальними кілометровими відмітками з routes.json
        for (let i = 0; i < points.length; i += 2) {
            const p = points[i];
            const { x } = toCanvasCoords(p.km, p.altitude);
            ctx.fillText(`${p.km} км`, x - 12, height - 15);
        }
        if ((points.length - 1) % 2 !== 0) {
            const last = points[points.length - 1];
            const { x } = toCanvasCoords(last.km, last.altitude);
            ctx.fillText(`${last.km} км`, x - 18, height - 15);
        }

        const currentDistance = maxKm * progress;
        const visiblePoints = [];
        const revealedDataPoints = [];

        for (let i = 0; i < points.length; i++) {
            if (points[i].km <= currentDistance) {
                const coords = toCanvasCoords(points[i].km, points[i].altitude);
                visiblePoints.push({ ...coords, km: points[i].km, altitude: points[i].altitude });
                revealedDataPoints.push(coords);
            } else {
                if (i === 0) break;
                const prev = points[i - 1];
                const curr = points[i];
                const span = curr.km - prev.km;
                const t = span > 0 ? (currentDistance - prev.km) / span : 0;
                const interAlt = prev.altitude + t * (curr.altitude - prev.altitude);
                const coords = toCanvasCoords(currentDistance, interAlt);
                visiblePoints.push({ ...coords, km: currentDistance, altitude: Math.round(interAlt) });
                break;
            }
        }

        if (visiblePoints.length > 1) {
            const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartH);
            gradient.addColorStop(0, 'rgba(46, 125, 50, 0.35)');
            gradient.addColorStop(1, 'rgba(46, 125, 50, 0.02)');

            ctx.beginPath();
            ctx.moveTo(visiblePoints[0].x, padding.top + chartH);
            for (const pt of visiblePoints) {
                ctx.lineTo(pt.x, pt.y);
            }
            ctx.lineTo(visiblePoints[visiblePoints.length - 1].x, padding.top + chartH);
            ctx.closePath();
            ctx.fillStyle = gradient;
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(visiblePoints[0].x, visiblePoints[0].y);
            for (let i = 1; i < visiblePoints.length; i++) {
                ctx.lineTo(visiblePoints[i].x, visiblePoints[i].y);
            }
            ctx.strokeStyle = '#1b5e20';
            ctx.lineWidth = 3;
            ctx.stroke();

            // Маркери опорних точок із routes.json
            ctx.fillStyle = '#1b5e20';
            for (const pt of revealedDataPoints) {
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
                ctx.fill();
            }

            // Рухомий індикатор поточної точки анімації
            const leadPoint = visiblePoints[visiblePoints.length - 1];
            ctx.beginPath();
            ctx.arc(leadPoint.x, leadPoint.y, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#b35000';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Підпис поточної висоти біля індикатора
            const label = `${leadPoint.altitude} м`;
            const labelX = Math.min(Math.max(leadPoint.x - 16, padding.left), width - padding.right - 36);
            const labelY = Math.max(leadPoint.y - 12, 16);
            ctx.fillStyle = '#b35000';
            ctx.font = 'bold 12px system-ui, sans-serif';
            ctx.fillText(label, labelX, labelY);
        }

        if (progress < 1) {
            elevationAnimId = requestAnimationFrame(renderFrame);
        } else {
            elevationAnimId = null;
        }
    };

    elevationAnimId = requestAnimationFrame(renderFrame);
}

/**
 * Екранування спеціальних HTML-символів для безпечної підстановки
 * даних користувача, параметрів URL чи відповідей API у HTML-шаблони.
 */
function escapeHtml(str) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };
    return String(str ?? '').replace(/[&<>"']/g, (ch) => map[ch]);
}

function getDifficultyClass(difficulty) {
    if (difficulty === 'Легка') return 'easy';
    if (difficulty === 'Середня') return 'medium';
    if (difficulty === 'Важка') return 'hard';
    return '';
}

function calculateTotalKm(items) {
    return Number(items.reduce((sum, r) => sum + Number(r.distanceKm ?? r.lengthKm), 0).toFixed(1));
}

function createRouteCard(route) {
    const distanceKm = Number(route.distanceKm ?? route.lengthKm);
    const estimatedTimeHours = (distanceKm / AVERAGE_SPEED_KMH).toFixed(1);
    const diffClass = getDifficultyClass(route.difficulty);

    const card = document.createElement('article');
    card.className = `card ${diffClass}`.trim();
    card.dataset.km = distanceKm;

    // БЕЗПЕЧНО: створення DOM-елементів через createElement + textContent
    // унеможливлює виконання HTML/JS із поля route.name та інших даних маршруту
    const header = document.createElement('div');
    header.className = 'card-header';

    const title = document.createElement('h3');
    title.textContent = route.name;

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-delete';
    deleteBtn.title = 'Видалити маршрут';
    deleteBtn.textContent = '✕';
    deleteBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        removeRoute(route.id);
    });

    header.append(title, deleteBtn);

    const summary = document.createElement('p');
    summary.textContent = `${distanceKm} км, ${route.difficulty}${route.city ? ' • ' + route.city : ''}`;

    const meta = document.createElement('div');
    meta.className = 'route-meta';

    const timeSpan = document.createElement('span');
    timeSpan.textContent = `Приблизний час у дорозі: ~${estimatedTimeHours} год (15 км/год)`;

    const detailLink = document.createElement('a');
    detailLink.href = `#/routes/${encodeURIComponent(route.id)}`;
    detailLink.setAttribute('data-link', '');
    detailLink.className = 'route-status';
    detailLink.textContent = 'Детальніше →';

    meta.append(timeSpan, detailLink);
    card.append(header, summary, meta);

    card.addEventListener('click', (event) => {
        if (event.target.closest('button') || event.target.closest('a[data-link]')) return;
        navigate(`/routes/${route.id}`);
    });

    return card;
}

function renderRoutesList(items, container) {
    container.replaceChildren();
    if (!items || items.length === 0) {
        const emptyMsg = document.createElement('p');
        emptyMsg.textContent = 'Маршрутів за обраним критерієм не знайдено.';
        container.appendChild(emptyMsg);
        return;
    }

    for (const route of items) {
        container.appendChild(createRouteCard(route));
    }
}

// Нормалізація маршрутів, отриманих від локального API (/api/routes)
function normalizeRoutes(items) {
    if (!Array.isArray(items)) return [];
    return items.map((item) => {
        const km = Number(item.distanceKm ?? item.lengthKm) || 0;
        return {
            id: item.id,
            name: item.name,
            lengthKm: km,
            distanceKm: km,
            difficulty: item.difficulty,
            city: item.city || 'Київ',
            surface: item.surface || '',
            elevationGainM: item.elevationGainM ?? null,
            description: item.description || '',
            elevationProfile: Array.isArray(item.elevationProfile)
                ? item.elevationProfile
                    .map((p) => ({ km: Number(p.km), altitude: Number(p.altitude) }))
                    .filter((p) => Number.isFinite(p.km) && Number.isFinite(p.altitude))
                    .sort((a, b) => a.km - b.km)
                : []
        };
    });
}

// Завантаження списку маршрутів із локального сервера за патерном async/await + response.ok
async function fetchRoutesFromServer() {
    const response = await fetch(API_URL);
    if (!response.ok) {
        let serverError = `Помилка сервера: код ${response.status}`;
        try {
            const errBody = await response.json();
            if (errBody && errBody.error) {
                serverError = `${errBody.error} (код ${response.status})`;
            }
        } catch (_) {
            // Ігноруємо помилку розбору тіла, якщо відповідь не JSON
        }
        throw new Error(serverError);
    }
    const data = await response.json();
    return normalizeRoutes(data);
}

// Завантаження деталей одного маршруту з локального сервера GET /api/routes/:id
async function fetchRouteById(id) {
    const response = await fetch(`${API_URL}/${encodeURIComponent(id)}`);
    if (!response.ok) {
        let serverError = `Помилка сервера: код ${response.status}`;
        try {
            const errBody = await response.json();
            if (errBody && errBody.error) {
                serverError = errBody.error;
            }
        } catch (_) {
            // Ігноруємо помилку розбору тіла
        }
        const error = new Error(serverError);
        error.status = response.status;
        throw error;
    }
    const item = await response.json();
    return normalizeRoutes([item])[0];
}

async function initData() {
    isLoading = true;
    errorMessage = '';

    try {
        await migrateLocalStorageToIndexedDB();
        const existingDbRoutes = await getAllItems();
        const localCustomRoutes = existingDbRoutes.filter((r) => r.isLocal);

        const serverRoutes = await fetchRoutesFromServer();
        const combinedRoutes = [...serverRoutes, ...localCustomRoutes];

        await clearAllItems();
        for (const r of combinedRoutes) {
            await putItem(r);
        }
        saveToLocalStorage(combinedRoutes);

        routesData = combinedRoutes;
    } catch (error) {
        errorMessage = 'Не вдалося завантажити дані з локального сервера: ' + error.message;
        console.error(error);
        try {
            const cachedDb = await getAllItems();
            routesData = cachedDb.length > 0 ? cachedDb : loadFromLocalStorage();
        } catch (_) {
            routesData = loadFromLocalStorage();
        }
    } finally {
        isLoading = false;
    }
}

async function loadData() {
    isLoading = true;
    errorMessage = '';
    render();

    try {
        const freshRoutes = await fetchRoutesFromServer();

        await clearAllItems();
        for (const r of freshRoutes) {
            await putItem(r);
        }
        saveToLocalStorage(freshRoutes);

        routesData = await getAllItems();
    } catch (error) {
        errorMessage = 'Не вдалося оновити дані. ' + error.message;
        console.error(error);
    } finally {
        isLoading = false;
        render();
    }
}

async function removeRoute(id) {
    try {
        await deleteItem(id);
        routesData = await getAllItems();
        saveToLocalStorage(routesData);
        render();
    } catch (error) {
        errorMessage = 'Не вдалося видалити маршрут: ' + error.message;
        render();
    }
}

function validateKm(event) {
    const kmValue = Number(event.target.value);
    if (kmValue > 300) {
        event.target.setCustomValidity('Довжина маршруту не може перевищувати 300 км');
    } else {
        event.target.setCustomValidity('');
    }
}

function renderFilterLinks(activeLevel) {
    const levels = [
        { label: 'Всі', href: '#/', value: 'Всі' },
        { label: 'Легка', href: '#/difficulty/Легка', value: 'Легка' },
        { label: 'Середня', href: '#/difficulty/Середня', value: 'Середня' },
        { label: 'Важка', href: '#/difficulty/Важка', value: 'Важка' }
    ];

    return levels.map(item => {
        const activeClass = item.value === activeLevel ? 'active-filter' : '';
        return `<a href="${item.href}" data-link class="filter-link ${activeClass}">${item.label}</a>`;
    }).join('');
}

function renderToolbarAndStatus(activeLevel) {
    return `
        <div class="routes-toolbar">
            <div class="filter-wrapper">
                <span>Фільтр за складністю:</span>
                <div class="filter-links">
                    ${renderFilterLinks(activeLevel)}
                </div>
            </div>
            <button type="button" id="btn-refresh" class="btn-refresh" ${isLoading ? 'disabled' : ''}>
                Оновити маршрути
            </button>
        </div>

        ${isLoading ? '<div id="loading-indicator" class="loading-indicator">Завантаження маршрутів...</div>' : ''}
        ${errorMessage ? `<div id="error-message" class="error-message">${escapeHtml(errorMessage)}</div>` : ''}
    `;
}

function attachToolbarEvents(container) {
    const refreshBtn = container.querySelector('#btn-refresh');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', loadData);
    }
}

function attachHomeEvents(container) {
    attachToolbarEvents(container);

    const kmInput = container.querySelector('#route-km');
    if (kmInput) {
        kmInput.addEventListener('input', validateKm);
    }

    const form = container.querySelector('#route-form');
    if (form) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const nameInput = form.querySelector('#route-name');
            const lengthInput = form.querySelector('#route-km');
            const diffSelect = form.querySelector('#route-difficulty');

            const nextId = routesData.length > 0
                ? Math.max(...routesData.map(r => Number(r.id) || 0)) + 1
                : 1;

            const km = Number(lengthInput.value);
            const newRouteItem = {
                id: nextId,
                name: nameInput.value.trim(),
                lengthKm: km,
                distanceKm: km,
                difficulty: diffSelect.value,
                city: 'Київ',
                isLocal: true
            };

            try {
                await putItem(newRouteItem);
                routesData = await getAllItems();
                saveToLocalStorage(routesData);
                render();
            } catch (error) {
                errorMessage = 'Не вдалося зберегти новий маршрут: ' + error.message;
                render();
            }
        });
    }
}

function renderHome() {
    const app = document.querySelector('#app');
    app.innerHTML = `
        <section id="map">
            <h2>Карта</h2>
            <img src="assets/img/map-placeholder.jpg" alt="Карта веломаршрутів міста">
        </section>

        <section id="routes">
            <h2>Маршрути</h2>

            ${renderToolbarAndStatus('Всі')}

            <p id="total-km" class="total-km">
                Загальна довжина: ${calculateTotalKm(routesData)} км
            </p>

            <div id="routes-list" class="cards"></div>
        </section>

        <section id="add-route">
            <h2>Додати новий маршрут</h2>
            <form id="route-form">
                <div class="form-group">
                    <label for="route-name">Назва маршруту:</label>
                    <input type="text" id="route-name" name="name" required placeholder="наприклад, Оболонська набережна">
                </div>

                <div class="form-group">
                    <label for="route-km">Довжина (км):</label>
                    <input type="number" id="route-km" name="lengthKm" min="0.1" step="any" required placeholder="наприклад, 12.5">
                </div>

                <div class="form-group">
                    <label for="route-difficulty">Складність:</label>
                    <select id="route-difficulty" name="difficulty" required>
                        <option value="" disabled selected>Оберіть складність</option>
                        <option value="Легка">Легка</option>
                        <option value="Середня">Середня</option>
                        <option value="Важка">Важка</option>
                    </select>
                </div>

                <button type="submit" class="btn-submit">Додати маршрут</button>
            </form>
        </section>
    `;

    const listContainer = app.querySelector('#routes-list');
    renderRoutesList(routesData, listContainer);
    attachHomeEvents(app);
}

async function renderRouteDetail(params) {
    const app = document.querySelector('#app');
    const requestedHash = window.location.hash;
    const rawId = params.id;
    const localRoute = routesData.find(item => String(item.id) === String(rawId));

    let route = null;

    if (localRoute && localRoute.isLocal) {
        route = localRoute;
    } else {
        const loadingEl = document.createElement('div');
        loadingEl.className = 'loading-indicator';
        loadingEl.textContent = 'Завантаження деталей маршруту...';
        app.replaceChildren(loadingEl);
        try {
            route = await fetchRouteById(rawId);
        } catch (error) {
            if (window.location.hash !== requestedHash) return;
            if (error.status === 404) {
                renderNotFound(error.message);
                return;
            }
            if (localRoute) {
                route = localRoute;
            } else {
                renderNotFound(error.message);
                return;
            }
        }
    }

    if (window.location.hash !== requestedHash) return;

    if (!route) {
        renderNotFound();
        return;
    }

    const distanceKm = Number(route.distanceKm ?? route.lengthKm);
    const estimatedTime = (distanceKm / AVERAGE_SPEED_KMH).toFixed(1);
    const elevationPoints = getElevationPoints(route);
    const hasElevationData = elevationPoints.length >= 2;
    const elevationSummary = hasElevationData
        ? `Точок профілю з routes.json: ${elevationPoints.length} • Мін. висота: ${Math.min(...elevationPoints.map(p => p.altitude))} м • Макс. висота: ${Math.max(...elevationPoints.map(p => p.altitude))} м`
        : 'Для локально створеного маршруту профіль висоти не заданий.';

    // БЕЗПЕЧНО: усі динамічні поля маршруту екрануються через escapeHtml перед підстановкою в HTML
    app.innerHTML = `
        <aside class="route-detail-view">
            <p><a href="#/" data-link class="back-link">← Повернутися до списку маршрутів</a></p>
            <h2>Деталі обраного маршруту</h2>
            <div>
                <p><strong>Маршрут:</strong> ${escapeHtml(route.name)}</p>
                <p><strong>Місто:</strong> ${escapeHtml(route.city)}</p>
                <p><strong>Довжина (distanceKm):</strong> ${escapeHtml(distanceKm)} км | <strong>Складність:</strong> <a href="#/difficulty/${encodeURIComponent(route.difficulty)}" data-link class="route-status">${escapeHtml(route.difficulty)}</a></p>
                ${route.surface ? `<p><strong>Покриття:</strong> ${escapeHtml(route.surface)}</p>` : ''}
                ${route.elevationGainM != null ? `<p><strong>Набір висоти:</strong> ${escapeHtml(route.elevationGainM)} м</p>` : ''}
                <p><strong>Приблизний час у дорозі (15 км/год):</strong> ~${escapeHtml(estimatedTime)} год</p>
                ${route.description ? `<p><strong>Опис:</strong> ${escapeHtml(route.description)}</p>` : ''}

                <div class="elevation-profile">
                    <h3>Профіль висоти маршруту</h3>
                    <p class="elevation-meta">${escapeHtml(elevationSummary)}</p>
                    <div class="canvas-wrapper">
                        <canvas id="elevation-chart" width="560" height="220"></canvas>
                    </div>
                    <div class="chart-controls">
                        <button type="button" id="btn-replay" class="btn-refresh" ${hasElevationData ? '' : 'disabled'}>Перезапустити анімацію</button>
                    </div>
                </div>
            </div>
        </aside>
    `;

    const replayBtn = app.querySelector('#btn-replay');
    if (replayBtn) {
        replayBtn.addEventListener('click', () => startElevationAnimation(route));
    }

    startElevationAnimation(route);
}

function renderDifficultyFilter(params) {
    const app = document.querySelector('#app');
    const level = params.level;
    const filtered = routesData.filter(route => route.difficulty === level);

    app.innerHTML = `
        <section id="routes">
            <p><a href="#/" data-link class="back-link">← Усі маршрути</a></p>
            <h2>Маршрути за складністю: ${escapeHtml(level)}</h2>

            ${renderToolbarAndStatus(level)}

            <p id="total-km" class="total-km">
                Загальна довжина: ${calculateTotalKm(filtered)} км
            </p>

            <div id="routes-list" class="cards"></div>
        </section>
    `;

    const listContainer = app.querySelector('#routes-list');
    renderRoutesList(filtered, listContainer);
    attachToolbarEvents(app);
}

function renderNotFound(customMessage) {
    const app = document.querySelector('#app');
    const section = document.createElement('section');
    section.className = 'not-found';

    const heading = document.createElement('h2');
    heading.textContent = '404 — Сторінку не знайдено';

    const message = document.createElement('p');
    message.textContent = customMessage || 'Запитаний маршрут або сторінка не існує.';

    const backWrapper = document.createElement('p');
    const backLink = document.createElement('a');
    backLink.href = '#/';
    backLink.setAttribute('data-link', '');
    backLink.className = 'btn-refresh';
    backLink.textContent = 'Повернутися на головну';
    backWrapper.appendChild(backLink);

    section.append(heading, message, backWrapper);
    app.replaceChildren(section);
}

// Таблиця маршрутів клієнтського роутера: зіставлення шляху з відповідною view-функцією
const routes = [
    { path: '/', view: renderHome },
    { path: '/routes/:id', view: renderRouteDetail },
    { path: '/difficulty/:level', view: renderDifficultyFilter }
];

function matchRoute(path) {
    const pathParts = path.split('/').filter(Boolean);
    for (const route of routes) {
        const routeParts = route.path.split('/').filter(Boolean);
        if (routeParts.length !== pathParts.length) continue;
        const params = {};
        const isMatch = routeParts.every((part, i) => {
            if (part.startsWith(':')) {
                params[part.slice(1)] = decodeURIComponent(pathParts[i]);
                return true;
            }
            return part === pathParts[i];
        });
        if (isMatch) return { view: route.view, params };
    }
    return null;
}

function navigate(path) {
    const cleanPath = path.startsWith('#') ? path.slice(1) : path;
    const normalizedPath = cleanPath.startsWith('/') ? cleanPath : '/' + cleanPath;
    if (window.location.hash === '#' + normalizedPath) {
        render();
    } else {
        window.location.hash = normalizedPath;
    }
}

function render() {
    const app = document.querySelector('#app');
    if (!app) return;

    stopElevationAnimation();
    app.replaceChildren();

    const rawPath = window.location.hash.slice(1) || '/';
    const path = rawPath.startsWith('/') ? rawPath : '/' + rawPath;

    const match = matchRoute(path);
    if (!match) {
        renderNotFound();
        return;
    }

    match.view(match.params);
}

document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-link]');
    if (!link) return;
    event.preventDefault();
    const targetSection = link.dataset.scroll;
    navigate(link.getAttribute('href'));
    if (targetSection) {
        setTimeout(() => {
            const sectionEl = document.getElementById(targetSection);
            if (sectionEl) {
                sectionEl.scrollIntoView({ behavior: 'smooth' });
            }
        }, 0);
    }
});

window.addEventListener('hashchange', render);

window.addEventListener('DOMContentLoaded', async () => {
    await initData();
    render();
});