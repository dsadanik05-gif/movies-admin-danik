/* ─── STATE ─── */
const state = {
  genres: [],
  movies: [],
  currentPage: 'movies',
};

/* ─── API ─── */
const API = {
  async request(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'include',
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  },

  get: (url) => API.request(url),
  delete: (url) => API.request(url, { method: 'DELETE' }),

  post(url, body) {
    if (body instanceof FormData) {
      return API.request(url, { method: 'POST', body });
    }
    return API.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  put(url, body) {
    if (body instanceof FormData) {
      // Django needs POST with method override for multipart PUTs
      body.append('_method', 'PUT');
      return API.request(url, { method: 'POST', body });
    }
    return API.request(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
};

/* ─── UTILS ─── */
function showAlert(containerId, message, type = 'error') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4000);
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ─── MODAL ─── */
const Modal = {
  open(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
  },
  close() {
    document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  },
};

document.getElementById('modal-close-btn').addEventListener('click', Modal.close);
document.getElementById('modal-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('modal-overlay')) Modal.close();
});

/* ─── TRAILER MODAL ─── */
const TrailerModal = {
  open(url, title) {
    document.getElementById('trailer-title').textContent = title || 'Трейлер';
    const video = document.getElementById('trailer-video');
    video.src = url;
    video.load();
    document.getElementById('trailer-overlay').classList.remove('hidden');
  },
  close() {
    const video = document.getElementById('trailer-video');
    video.pause();
    video.src = '';
    document.getElementById('trailer-overlay').classList.add('hidden');
  },
};

document.getElementById('trailer-close-btn').addEventListener('click', TrailerModal.close);
document.getElementById('trailer-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('trailer-overlay')) TrailerModal.close();
});

/* ─── NAVIGATION ─── */
function showPage(page) {
  state.currentPage = page;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`page-${page}`).classList.add('active');
  document.querySelector(`.nav-item[data-page="${page}"]`).classList.add('active');

  if (page === 'movies') loadMovies();
  if (page === 'genres') loadGenres();
}

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    showPage(item.dataset.page);
  });
});

/* ─── AUTH ─── */
async function checkAuth() {
  const { ok, data } = await API.get('/api/check-auth/');
  if (ok && data.authenticated) {
    showApp(data.username);
  } else {
    showLogin();
  }
}

function showLogin() {
  document.getElementById('login-page').classList.remove('hidden');
  document.getElementById('app').classList.add('hidden');
}

function showApp(username) {
  document.getElementById('login-page').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  document.getElementById('current-user').textContent = username || '';
  loadGenres();
  loadMovies();
}

document.getElementById('login-btn').addEventListener('click', async () => {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  if (!username || !password) {
    showAlert('login-error', 'Заполните все поля');
    return;
  }

  const { ok, data } = await API.post('/api/login/', { username, password });
  if (ok) {
    showApp(data.username);
  } else {
    showAlert('login-error', data.error || 'Ошибка входа');
  }
});

document.getElementById('login-password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('login-btn').click();
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await API.post('/api/logout/', {});
  showLogin();
});

/* ─── GENRES ─── */
async function loadGenres() {
  const tbody = document.getElementById('genres-tbody');
  tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Загрузка...</td></tr>';

  const { ok, data } = await API.get('/api/genres/');
  if (!ok) {
    tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Ошибка загрузки</td></tr>';
    return;
  }
  state.genres = data;
  renderGenresTable(data);
  updateGenreFilter(data);
}

function renderGenresTable(genres) {
  const tbody = document.getElementById('genres-tbody');
  if (!genres.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Жанры не найдены</td></tr>';
    return;
  }
  tbody.innerHTML = genres.map((g, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${escHtml(g.name)}</strong></td>
      <td style="color:var(--text2)">${escHtml(g.description || '—')}</td>
      <td><span class="badge">${g.movies_count}</span></td>
      <td>
        <div class="actions">
          <button class="btn btn-icon" onclick="openEditGenre(${g.id})" title="Редактировать">✏️</button>
          <button class="btn btn-icon btn-danger" onclick="confirmDeleteGenre(${g.id}, '${escHtml(g.name)}')" title="Удалить">🗑</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function updateGenreFilter(genres) {
  const sel = document.getElementById('filter-genre');
  const current = sel.value;
  sel.innerHTML = '<option value="">Все жанры</option>';
  genres.forEach(g => {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.name;
    if (String(g.id) === current) opt.selected = true;
    sel.appendChild(opt);
  });
}

document.getElementById('add-genre-btn').addEventListener('click', () => openGenreForm());

function openGenreForm(genre = null) {
  const title = genre ? 'Редактировать жанр' : 'Новый жанр';
  const html = `
    <div id="genre-form-error" class="alert alert-error hidden"></div>
    <div class="form-group">
      <label>Название *</label>
      <input type="text" id="gf-name" value="${escHtml(genre?.name || '')}" placeholder="Название жанра" />
    </div>
    <div class="form-group">
      <label>Описание</label>
      <textarea id="gf-desc" placeholder="Описание жанра">${escHtml(genre?.description || '')}</textarea>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="Modal.close()">Отмена</button>
      <button class="btn btn-primary" onclick="saveGenre(${genre?.id || 'null'})">
        ${genre ? 'Сохранить' : 'Создать'}
      </button>
    </div>
  `;
  Modal.open(title, html);
  document.getElementById('gf-name').focus();
}

async function openEditGenre(id) {
  const { ok, data } = await API.get(`/api/genres/${id}/`);
  if (ok) openGenreForm(data);
}

async function saveGenre(id) {
  const name = document.getElementById('gf-name').value.trim();
  const description = document.getElementById('gf-desc').value.trim();

  if (!name) {
    showAlert('genre-form-error', 'Название обязательно');
    return;
  }

  const url = id ? `/api/genres/${id}/` : '/api/genres/';
  const method = id ? API.put : API.post;
  const { ok, data } = await method(url, { name, description });

  if (ok) {
    Modal.close();
    loadGenres();
    showAlert('genres-alert', id ? 'Жанр обновлён' : 'Жанр создан', 'success');
  } else {
    showAlert('genre-form-error', data.error || 'Ошибка');
  }
}

function confirmDeleteGenre(id, name) {
  const html = `
    <p class="confirm-text">Удалить жанр <strong>${escHtml(name)}</strong>?<br>
    Это действие нельзя отменить. Удаление запрещено, если к жанру привязаны фильмы.</p>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="Modal.close()">Отмена</button>
      <button class="btn btn-danger" style="background:var(--red);color:#fff;border-color:var(--red)" onclick="deleteGenre(${id})">Удалить</button>
    </div>
  `;
  Modal.open('Подтверждение удаления', html);
}

async function deleteGenre(id) {
  const { ok, data } = await API.delete(`/api/genres/${id}/`);
  Modal.close();
  if (ok) {
    showAlert('genres-alert', 'Жанр удалён', 'success');
    loadGenres();
  } else {
    showAlert('genres-alert', data.error || 'Ошибка удаления');
  }
}

/* ─── MOVIES ─── */
async function loadMovies(params = {}) {
  const tbody = document.getElementById('movies-tbody');
  tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Загрузка...</td></tr>';

  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.genre_id) qs.set('genre_id', params.genre_id);
  if (params.year_from) qs.set('year_from', params.year_from);
  if (params.year_to) qs.set('year_to', params.year_to);

  const { ok, data } = await API.get(`/api/movies/?${qs.toString()}`);
  if (!ok) {
    tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Ошибка загрузки</td></tr>';
    return;
  }
  state.movies = data;
  renderMoviesTable(data);
}

function renderMoviesTable(movies) {
  const tbody = document.getElementById('movies-tbody');
  if (!movies.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="loading-row">Фильмы не найдены</td></tr>';
    return;
  }
  tbody.innerHTML = movies.map(m => {
    const poster = m.poster_url
      ? `<img src="${escHtml(m.poster_url)}" class="poster-thumb" alt="poster" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`
      : '';
    const noImg = `<div class="no-poster" ${m.poster_url ? 'style="display:none"' : ''}>🎬</div>`;
    const trailerBtn = m.trailer_url
      ? `<button class="btn btn-icon btn-video" onclick="TrailerModal.open('${escHtml(m.trailer_url)}', '${escHtml(m.title)}')" title="Смотреть трейлер">▶</button>`
      : '';
    return `
      <tr>
        <td>${poster}${noImg}</td>
        <td><strong>${escHtml(m.title)}</strong></td>
        <td><span class="badge">${escHtml(m.genre_name)}</span></td>
        <td style="color:var(--text2)">${m.release_year}</td>
        <td>
          <div class="actions">
            ${trailerBtn}
            <button class="btn btn-icon" onclick="openEditMovie(${m.id})" title="Редактировать">✏️</button>
            <button class="btn btn-icon btn-danger" onclick="confirmDeleteMovie(${m.id}, '${escHtml(m.title)}')" title="Удалить">🗑</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

/* Filters */
document.getElementById('filter-btn').addEventListener('click', applyFilters);
document.getElementById('reset-filter-btn').addEventListener('click', () => {
  document.getElementById('search-title').value = '';
  document.getElementById('filter-genre').value = '';
  document.getElementById('filter-year-from').value = '';
  document.getElementById('filter-year-to').value = '';
  loadMovies();
});
document.getElementById('search-title').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyFilters();
});

function applyFilters() {
  const search = document.getElementById('search-title').value.trim();
  const genre_id = document.getElementById('filter-genre').value;
  const year_from = document.getElementById('filter-year-from').value;
  const year_to = document.getElementById('filter-year-to').value;

  if (year_from && isNaN(parseInt(year_from))) {
    showAlert('movies-alert', 'Год "от" должен быть числом');
    return;
  }
  if (year_to && isNaN(parseInt(year_to))) {
    showAlert('movies-alert', 'Год "до" должен быть числом');
    return;
  }

  loadMovies({ search, genre_id, year_from, year_to });
}

/* Movie form */
document.getElementById('add-movie-btn').addEventListener('click', () => openMovieForm());

function buildMovieFormHtml(movie = null) {
  const genreOptions = state.genres.map(g =>
    `<option value="${g.id}" ${movie && movie.genre_id === g.id ? 'selected' : ''}>${escHtml(g.name)}</option>`
  ).join('');

  return `
    <div id="movie-form-error" class="alert alert-error hidden"></div>
    <div class="form-group">
      <label>Название *</label>
      <input type="text" id="mf-title" value="${escHtml(movie?.title || '')}" placeholder="Название фильма" />
    </div>
    <div class="form-group">
      <label>Описание</label>
      <textarea id="mf-desc" placeholder="Описание фильма">${escHtml(movie?.description || '')}</textarea>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Год выпуска *</label>
        <input type="number" id="mf-year" value="${movie?.release_year || ''}" placeholder="2024" min="1888" max="2099" />
      </div>
      <div class="form-group">
        <label>Жанр *</label>
        <select id="mf-genre">
          <option value="">— Выберите жанр —</option>
          ${genreOptions}
        </select>
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>Постер ${movie ? '(замена)' : '*'}</label>
        <label class="file-upload-label">
          <input type="file" id="mf-poster" accept="image/*" onchange="updateFileName(this,'mf-poster-name')" />
          <span class="file-icon">🖼</span>
          <span>Выбрать изображение</span>
          <span class="file-name" id="mf-poster-name">${movie?.poster_path ? '(загружен)' : 'не выбран'}</span>
        </label>
      </div>
      <div class="form-group">
        <label>Трейлер ${movie ? '(замена)' : ''}</label>
        <label class="file-upload-label">
          <input type="file" id="mf-trailer" accept="video/*" onchange="updateFileName(this,'mf-trailer-name')" />
          <span class="file-icon">🎬</span>
          <span>Выбрать видеофайл</span>
          <span class="file-name" id="mf-trailer-name">${movie?.trailer_path ? '(загружен)' : 'не выбран'}</span>
        </label>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="Modal.close()">Отмена</button>
      <button class="btn btn-primary" onclick="saveMovie(${movie?.id || 'null'})">
        ${movie ? 'Сохранить' : 'Создать'}
      </button>
    </div>
  `;
}

function updateFileName(input, labelId) {
  const label = document.getElementById(labelId);
  if (label && input.files.length > 0) {
    label.textContent = input.files[0].name;
  }
}

function openMovieForm(movie = null) {
  if (!state.genres.length) {
    showAlert('movies-alert', 'Сначала создайте хотя бы один жанр', 'info');
    return;
  }
  Modal.open(movie ? 'Редактировать фильм' : 'Новый фильм', buildMovieFormHtml(movie));
  document.getElementById('mf-title').focus();
}

async function openEditMovie(id) {
  const { ok, data } = await API.get(`/api/movies/${id}/`);
  if (ok) openMovieForm(data);
}

async function saveMovie(id) {
  const title = document.getElementById('mf-title').value.trim();
  const description = document.getElementById('mf-desc').value.trim();
  const release_year = document.getElementById('mf-year').value.trim();
  const genre_id = document.getElementById('mf-genre').value;
  const posterFile = document.getElementById('mf-poster').files[0];
  const trailerFile = document.getElementById('mf-trailer').files[0];

  if (!title) { showAlert('movie-form-error', 'Название обязательно'); return; }
  if (!release_year || isNaN(parseInt(release_year))) { showAlert('movie-form-error', 'Год выпуска должен быть числом'); return; }
  if (!genre_id) { showAlert('movie-form-error', 'Выберите жанр'); return; }
  if (!id && !posterFile) { showAlert('movie-form-error', 'Выберите постер'); return; }

  const fd = new FormData();
  fd.append('title', title);
  fd.append('description', description);
  fd.append('release_year', release_year);
  fd.append('genre_id', genre_id);
  if (posterFile) fd.append('poster', posterFile);
  if (trailerFile) fd.append('trailer', trailerFile);

  let result;
  if (id) {
    result = await API.put(`/api/movies/${id}/`, fd);
  } else {
    result = await API.post('/api/movies/', fd);
  }

  if (result.ok) {
    Modal.close();
    loadMovies(getCurrentFilters());
    showAlert('movies-alert', id ? 'Фильм обновлён' : 'Фильм создан', 'success');
  } else {
    showAlert('movie-form-error', result.data.error || 'Ошибка сохранения');
  }
}

function getCurrentFilters() {
  return {
    search: document.getElementById('search-title').value.trim(),
    genre_id: document.getElementById('filter-genre').value,
    year_from: document.getElementById('filter-year-from').value,
    year_to: document.getElementById('filter-year-to').value,
  };
}

function confirmDeleteMovie(id, name) {
  const html = `
    <p class="confirm-text">Удалить фильм <strong>${escHtml(name)}</strong>?<br>
    Запись будет удалена из базы данных, а файлы постера и трейлера — с сервера.</p>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="Modal.close()">Отмена</button>
      <button class="btn" style="background:var(--red);color:#fff;border-color:var(--red)" onclick="deleteMovie(${id})">Удалить</button>
    </div>
  `;
  Modal.open('Подтверждение удаления', html);
}

async function deleteMovie(id) {
  const { ok, data } = await API.delete(`/api/movies/${id}/`);
  Modal.close();
  if (ok) {
    showAlert('movies-alert', 'Фильм удалён', 'success');
    loadMovies(getCurrentFilters());
  } else {
    showAlert('movies-alert', data.error || 'Ошибка удаления');
  }
}

/* ─── INIT ─── */
checkAuth();
