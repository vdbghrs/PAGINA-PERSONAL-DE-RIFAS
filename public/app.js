const $ = (s, root = document) => root.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 2 }).format(Number(n) || 0);
const formatDate = value => { if (!value) return ''; const date = new Date(`${value}T12:00:00`); return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(date); };
const pad = (n, count = 100) => String(n).padStart(String(Math.max(count - 1, 10)).length, '0');
const waLink = phone => { const digits = String(phone || '').replace(/\D/g, ''); return digits.length >= 6 ? `https://wa.me/${digits.length === 9 ? `51${digits}` : digits}` : ''; };
let state = { raffles: [], csrf: '' }, toastTimer;
const symbols = ['🎁', '📱', '🎧', '⌚', '🎮', '🚲', '✨'];
function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3600); }
async function request(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.csrf && options.method && options.method !== 'GET') headers['X-CSRF-Token'] = state.csrf;
  const response = await fetch(url, { ...options, headers }); let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || 'Ocurrió un error.');
  return data;
}
function openModal(html) { $('#modal-content').innerHTML = html; $('#modal').classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeModal() { $('#modal').classList.add('hidden'); document.body.style.overflow = ''; }
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target === $('#modal')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

async function loadPublic() {
  const data = await request('/api/state'); state.raffles = data.raffles;
  renderRaffles();
}
function renderRaffles() {
  const grid = $('#raffle-grid'), active = state.raffles.filter(r => r.status === 'active');
  grid.innerHTML = active.map((r, i) => {
    const sold = r.tickets.filter(t => t.status !== 'available').length, pct = Math.round(sold / r.count * 100), progressStep = Math.min(100, Math.ceil(pct / 10) * 10);
    return `<article class="raffle-card"><div class="raffle-image tone-${i % 4}"><span class="raffle-flag">✦ &nbsp; RIFA ACTIVA</span><span class="prize-glyph">${symbols[i % symbols.length]}</span></div><div class="raffle-body"><div class="raffle-kicker">${r.drawDate ? `SORTEO · ${esc(formatDate(r.drawDate))}` : 'SORTEO POR ANUNCIAR'}</div><h3>${esc(r.name)}</h3><div class="raffle-prize">Premio: ${esc(r.prize)}</div>${r.description ? `<p class="raffle-prize">${esc(r.description)}</p>` : ''}<div class="progress-meta"><span>${sold} de ${r.count} números apartados</span><span>${pct}%</span></div><div class="progress"><i class="progress-${progressStep}"></i></div><div class="raffle-foot"><span class="price">${money(r.price)}<small>por número</small></span><button class="button button-dark" data-choose="${esc(r.id)}">Elegir número <span>↗</span></button></div></div></article>`;
  }).join('') || '<div class="empty-card">Aún no hay rifas activas. Vuelve pronto para descubrir la próxima oportunidad. ✳</div>';
  grid.querySelectorAll('[data-choose]').forEach(b => b.addEventListener('click', () => openPicker(b.dataset.choose)));
  const winners = state.raffles.filter(r => r.winner).sort((a, b) => String(b.winner.drawnAt).localeCompare(String(a.winner.drawnAt)));
  $('#past-winners').innerHTML = winners.length ? `<div class="winners-heading"><div class="eyebrow"><span class="eyebrow-line"></span> RESULTADOS CONFIRMADOS</div><h3>Historias con <em>suerte.</em></h3></div><div class="winners-grid">${winners.map(r => `<article class="winner-card"><div class="winner-medal">✳</div><div><div class="raffle-kicker">RESULTADO · ${esc(formatDate(r.winner.drawnAt.slice(0, 10)))}</div><h4>Número ganador ${pad(r.winner.number, r.count)}</h4><p>${esc(r.name)} · sorteo confirmado</p></div><span class="winner-check">✓</span></article>`).join('')}</div>` : '';
}
function openPicker(id) {
  const r = state.raffles.find(x => x.id === id); if (!r) return;
  const buttons = r.tickets.map(t => `<button class="ticket ${t.status}" data-number="${t.number}" ${t.status !== 'available' ? 'disabled' : ''}>${pad(t.number, r.count)}</button>`).join('');
  openModal(`<div class="eyebrow"><span class="eyebrow-line"></span> UNA OPORTUNIDAD PARA TI</div><h2 id="modal-title">${esc(r.name)}</h2><p class="sub">${esc(r.prize)} · ${money(r.price)} por número. Escoge hasta 20 números disponibles.</p><div class="legend"><span><i></i> Disponible</span><span><i class="lg-selected"></i> Tu selección</span><span><i class="lg-taken"></i> Apartado o vendido</span></div><div class="picker-tools"><input id="ticket-search" type="search" inputmode="numeric" placeholder="Buscar número" aria-label="Buscar número"><button type="button" class="button-quiet" id="lucky-pick">Elegir al azar ✦</button></div><div class="ticket-picker">${buttons}</div><div class="form-message hidden" id="selected-count"></div><form id="reserve-form"><div class="form-grid"><div class="field"><label for="buyer-name">Tu nombre</label><input id="buyer-name" name="name" maxlength="80" required autocomplete="name" placeholder="Nombre y apellido"></div><div class="field"><label for="buyer-phone">WhatsApp o teléfono</label><input id="buyer-phone" name="phone" maxlength="32" required autocomplete="tel" placeholder="Tu número de contacto"></div></div><label class="privacy-consent"><input type="checkbox" required><span>Autorizo el uso de estos datos únicamente para gestionar mi reserva y contactarme sobre esta rifa.</span></label><div class="form-message hidden" id="reserve-message"></div><div class="modal-actions"><button type="button" class="button-quiet" id="cancel-pick">Cancelar</button><button class="button button-dark" type="submit">Solicitar reserva <span>↗</span></button></div></form>`);
  const selected = new Set(); const count = $('#selected-count');
  const toggle = btn => { const n = Number(btn.dataset.number); if (selected.has(n)) { selected.delete(n); btn.classList.remove('selected'); } else if (selected.size < 20) { selected.add(n); btn.classList.add('selected'); } else toast('Puedes elegir hasta 20 números por solicitud.'); count.textContent = selected.size ? `${selected.size} número(s): ${[...selected].sort((a, b) => a - b).map(x => pad(x, r.count)).join(', ')} · total ${money(selected.size * r.price)}` : ''; count.classList.toggle('hidden', !selected.size); };
  $('.ticket-picker').addEventListener('click', e => { const btn = e.target.closest('[data-number]'); if (!btn || btn.disabled) return; toggle(btn); });
  $('#ticket-search').addEventListener('input', e => { const q = e.target.value.replace(/\D/g, ''); document.querySelectorAll('.ticket-picker [data-number]').forEach(b => b.classList.toggle('hidden', q !== '' && !b.textContent.includes(q))); });
  $('#lucky-pick').addEventListener('click', () => { const free = [...document.querySelectorAll('.ticket-picker [data-number]:not([disabled]):not(.selected)')]; if (!free.length) return toast('No quedan números disponibles.'); const btn = free[Math.floor(Math.random() * free.length)]; toggle(btn); btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  $('#cancel-pick').addEventListener('click', closeModal);
  $('#reserve-form').addEventListener('submit', async e => { e.preventDefault(); if (!selected.size) return toast('Primero elige al menos un número.'); const message = $('#reserve-message'); try { const body = Object.fromEntries(new FormData(e.currentTarget)); const result = await request('/api/reservations', { method: 'POST', body: JSON.stringify({ ...body, raffleId: r.id, selections: [...selected] }) }); message.textContent = result.message; message.className = 'form-message'; selected.clear(); setTimeout(async () => { closeModal(); await loadPublic(); }, 2500); } catch (err) { message.textContent = err.message; message.className = 'form-message error'; } });
}

function showAccess(setup) {
  openModal(`<div class="eyebrow"><span class="eyebrow-line"></span> ÁREA PRIVADA</div><h2 id="modal-title">${setup ? 'Crea tu acceso.' : 'Qué bueno verte.'}</h2><p class="sub">${setup ? 'Configura la cuenta personal de administrador. Usa una contraseña única de 12 caracteres o más.' : 'Inicia sesión para administrar tus rifas y participantes.'}</p><form id="access-form"><div class="field"><label for="login-user">Usuario</label><input id="login-user" name="username" required minlength="3" maxlength="40" autocomplete="username" placeholder="Tu usuario"></div><div class="field"><label for="login-pass">${setup ? 'Contraseña nueva (mínimo 12 caracteres)' : 'Contraseña'}</label><input id="login-pass" name="password" type="password" required minlength="${setup ? '12' : '1'}" maxlength="200" autocomplete="${setup ? 'new-password' : 'current-password'}" placeholder="••••••••••••"></div><div id="access-message" class="form-message hidden"></div><div class="modal-actions"><button class="button-quiet" type="button" id="access-cancel">Cancelar</button><button class="button button-dark" type="submit">${setup ? 'Crear cuenta' : 'Entrar'} <span>↗</span></button></div></form>`);
  $('#access-cancel').addEventListener('click', closeModal);
  $('#access-form').addEventListener('submit', async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(e.currentTarget)); const msg = $('#access-message'); try { const data = await request(setup ? '/api/setup' : '/api/login', { method: 'POST', body: JSON.stringify(b) }); state.csrf = data.csrf; closeModal(); location.hash = 'admin'; await loadAdmin(); } catch (err) { msg.textContent = err.message; msg.className = 'form-message error'; } });
}
async function startAdmin() {
  try { const data = await request('/api/admin'); state.csrf = data.csrf; renderAdmin(data); }
  catch { const publicState = await request('/api/state'); showAccess(publicState.setupRequired); }
}
function adminShell(content) {
  document.body.classList.add('admin-mode');
  $('main').innerHTML = `<div class="wrap admin-wrap"><div class="admin-head"><div><div class="eyebrow"><span class="eyebrow-line"></span> TU ESPACIO DE ADMINISTRACIÓN</div><h1>Panel de control</h1><p id="welcome-user"></p></div><div class="admin-actions"><button class="button button-dark" id="new-raffle">+ Crear rifa</button><button class="button-quiet" id="backup">Descargar respaldo</button><button class="button-quiet" id="public-view">Ver página pública ↗</button><button class="button-quiet" id="logout">Cerrar sesión</button></div></div><div id="admin-content">${content}</div></div>`;
  $('#new-raffle').onclick = createRaffleForm; $('#public-view').onclick = () => { location.hash = ''; location.reload(); };
  $('#backup').onclick = async () => {
    try {
      const response = await fetch('/api/admin/backup');
      if (!response.ok) throw new Error('No se pudo descargar el respaldo. Vuelve a iniciar sesión.');
      const blob = await response.blob(), anchor = document.createElement('a'), objectUrl = URL.createObjectURL(blob);
      anchor.href = objectUrl; anchor.download = `rifas-respaldo-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(objectUrl); toast('Respaldo descargado. Guárdalo en un lugar seguro.');
    } catch (e) { toast(e.message); }
  };
  $('#logout').onclick = async () => { try { await request('/api/admin/logout', { method: 'POST', body: '{}' }); } finally { state.csrf = ''; location.hash = ''; location.reload(); } };
}
function renderAdmin(data) {
  const raffles = data.raffles, count = raffles.length, sold = raffles.reduce((a, r) => a + r.tickets.filter(t => t.status === 'sold').length, 0), reserved = raffles.reduce((a, r) => a + r.tickets.filter(t => t.status === 'reserved').length, 0), potential = raffles.reduce((a, r) => a + r.tickets.filter(t => t.status === 'sold').length * r.price, 0);
  const reservations = raffles.flatMap(r => {
    const groups = new Map();
    r.tickets.filter(t => t.status === 'reserved' && t.reservationId).forEach(t => {
      if (!groups.has(t.reservationId)) groups.set(t.reservationId, { id: t.reservationId, raffle: r, customer: t.customer, phone: t.phone, at: t.reservedAt, tickets: [] });
      groups.get(t.reservationId).tickets.push(t.number);
    });
    return [...groups.values()];
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const reservationCard = `<section class="admin-card"><div class="admin-section-title"><div><h2>Reservas por confirmar</h2><p>Solicitudes recibidas desde la página pública.</p></div><span class="status-pill">${reservations.length} pendientes</span></div>${reservations.length ? `<div class="table-scroll"><table class="admin-table"><thead><tr><th>PARTICIPANTE</th><th>RIFA</th><th>NÚMEROS</th><th>TOTAL</th><th>CONTACTO</th><th>ACCIONES</th></tr></thead><tbody>${reservations.map(x => `<tr><td><strong>${esc(x.customer)}</strong><small class="table-sub">${x.at ? new Date(x.at).toLocaleString('es-PE') : 'Reciente'}</small></td><td>${esc(x.raffle.name)}</td><td>${x.tickets.map(n => pad(n, x.raffle.count)).join(', ')}</td><td>${money(x.tickets.length * x.raffle.price)}</td><td><a class="contact-link" href="tel:${esc(x.phone)}">${esc(x.phone)}</a>${waLink(x.phone) ? `<small class="table-sub"><a class="contact-link" href="${esc(waLink(x.phone))}" target="_blank" rel="noopener noreferrer">Escribir por WhatsApp ↗</a></small>` : ''}</td><td class="row-actions"><button class="row-confirm" data-res-action="${esc(x.raffle.id)}|${esc(x.id)}" data-result="sold">Confirmar pago</button><button data-res-action="${esc(x.raffle.id)}|${esc(x.id)}" data-result="available">Liberar</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-reservations"><span>✳</span><p>No tienes reservas pendientes.</p><small>Cuando alguien solicite números, aparecerá aquí para que confirmes el pago.</small></div>'}</section>`;
  const content = `<div class="stats"><div class="stat"><span>RIFAS CREADAS</span><strong>${count}</strong></div><div class="stat"><span>NÚMEROS VENDIDOS</span><strong>${sold}</strong></div><div class="stat"><span>POR CONFIRMAR</span><strong>${reserved}</strong></div><div class="stat"><span>RECAUDACIÓN REGISTRADA</span><strong class="stat-currency">${money(potential)}</strong></div></div>${reservationCard}${raffles.map(r => `<section class="admin-card"><div class="admin-head"><div><h2>${esc(r.name)}</h2><p>Premio: ${esc(r.prize)} · ${money(r.price)} por número · Sorteo: ${esc(formatDate(r.drawDate) || 'sin fecha')}</p></div><div class="admin-actions"><span class="status-pill ${r.status === 'closed' ? 'closed' : ''}">${r.status === 'active' ? 'Activa' : 'Cerrada'}</span>${r.status === 'closed' && !r.winner ? `<button class="draw-button" data-draw="${esc(r.id)}">Realizar sorteo</button>` : ''}<button data-toggle="${esc(r.id)}" data-status="${r.status === 'active' ? 'closed' : 'active'}" ${r.winner ? 'disabled title="Esta rifa ya fue sorteada"' : ''}>${r.status === 'active' ? 'Cerrar rifa' : 'Reabrir rifa'}</button>${r.winner || r.tickets.every(t => t.status === 'available') ? `<button data-delete="${esc(r.id)}">Eliminar</button>` : ''}</div></div>${r.winner ? `<div class="admin-winner"><span>GANADOR</span><strong>${esc(r.winner.name)}</strong><span>Número ${pad(r.winner.number, r.count)} · ${esc(formatDate(r.winner.drawnAt.slice(0, 10)))}</span></div>` : ''}<div class="ticket-admin-grid">${r.tickets.map(t => `<button class="ticket-admin ${t.status}" title="${esc(t.status === 'available' ? 'Disponible' : `${t.customer || 'Sin nombre'} · ${t.phone || 'sin teléfono'} · ${t.status === 'reserved' ? 'Por confirmar' : 'Vendido'}`)}" data-ticket="${esc(r.id)}:${t.number}" ${r.winner ? 'disabled' : ''}>${pad(t.number, r.count)}</button>`).join('')}</div><p class="notice">Selecciona un número para actualizarlo manualmente. Confirma siempre el pago antes de marcarlo como vendido.</p></section>`).join('') || '<div class="admin-card"><p>Aún no creaste rifas. Pulsa <b>Crear rifa</b> para publicar la primera.</p></div>'}`;
  adminShell(content); $('#welcome-user').textContent = `Sesión de ${data.username} · la página pública está en modo local.`;
  document.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => { try { await request(`/api/admin/raffles/${b.dataset.toggle}`, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.status }) }); await loadAdmin(); } catch (e) { toast(e.message); } });
  document.querySelectorAll('[data-delete]').forEach(b => b.onclick = async () => {
    const raffle = raffles.find(r => r.id === b.dataset.delete);
    if (!confirm(`¿Eliminar definitivamente "${raffle.name}"? Descarga un respaldo antes si quieres conservar sus datos.`)) return;
    try { await request(`/api/admin/raffles/${raffle.id}`, { method: 'DELETE', body: '{}' }); toast('Rifa eliminada.'); await loadAdmin(); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-draw]').forEach(b => b.onclick = async () => {
    const raffle = raffles.find(r => r.id === b.dataset.draw);
    const soldCount = raffle.tickets.filter(t => t.status === 'sold').length;
    if (raffle.tickets.some(t => t.status === 'reserved')) return toast('Resuelve las reservas pendientes antes del sorteo.');
    if (!soldCount) return toast('Confirma la venta de al menos un número antes del sorteo.');
    if (!confirm(`Se elegirá al azar un número entre los ${soldCount} vendidos. Este resultado quedará guardado y no se podrá repetir. ¿Continuar?`)) return;
    try { const result = await request(`/api/admin/raffles/${raffle.id}/draw`, { method: 'POST', body: '{}' }); toast(`Ganador: ${result.winner.name} · número ${pad(result.winner.number, raffle.count)}`); await loadAdmin(); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-res-action]').forEach(b => b.onclick = async () => {
    const [raffleId, reservationId] = b.dataset.resAction.split('|'), result = b.dataset.result;
    if (result === 'sold' && !confirm('¿Confirmaste que recibiste el pago de esta reserva?')) return;
    if (result === 'available' && !confirm('¿Liberar estos números para que otras personas los puedan elegir?')) return;
    try { await request(`/api/admin/raffles/${raffleId}/reservations/${reservationId}`, { method: 'POST', body: JSON.stringify({ status: result }) }); toast(result === 'sold' ? 'Pago confirmado y números vendidos.' : 'Números liberados.'); await loadAdmin(); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-ticket]').forEach(b => b.onclick = async () => {
    const [id, number] = b.dataset.ticket.split(':'); const raffle = raffles.find(x => x.id === id), ticket = raffle.tickets.find(x => x.number === Number(number));
    const next = { available: 'reserved', reserved: 'sold', sold: 'available' }[ticket.status]; let customer = ticket.customer || '', phone = ticket.phone || '';
    if (next === 'reserved') { customer = prompt(`Nombre para el número ${pad(number, raffle.count)}:`, customer); if (customer === null) return; phone = prompt('Teléfono o WhatsApp (opcional):', phone) ?? phone; }
    if (next === 'sold' && !confirm('¿Ya confirmaste el pago de esta reserva?')) return;
    if (next === 'available' && !confirm(`¿Liberar el número ${pad(number, raffle.count)}?`)) return;
    try { await request(`/api/admin/raffles/${id}/tickets/${number}`, { method: 'PATCH', body: JSON.stringify({ status: next, customer, phone }) }); await loadAdmin(); } catch (e) { toast(e.message); }
  });
}
async function loadAdmin() { const data = await request('/api/admin'); state.csrf = data.csrf; renderAdmin(data); }
function createRaffleForm() {
  openModal(`<div class="eyebrow"><span class="eyebrow-line"></span> NUEVO SORTEO</div><h2 id="modal-title">Publica una rifa.</h2><p class="sub">Los números se generarán automáticamente desde 00. La moneda se muestra en soles peruanos.</p><form id="raffle-form"><div class="field"><label>Nombre de la rifa</label><input name="name" required maxlength="100" placeholder="Ej. La suerte de primavera"></div><div class="field"><label>Premio principal</label><input name="prize" required maxlength="160" placeholder="Ej. Smartphone nuevo"></div><div class="field"><label>Descripción corta (opcional)</label><textarea name="description" maxlength="500" placeholder="Detalles que quieras compartir"></textarea></div><div class="form-grid"><div class="field"><label>Cantidad de números (10–1000)</label><input type="number" name="count" min="10" max="1000" value="100" required></div><div class="field"><label>Precio por número (S/)</label><input type="number" name="price" min="0.01" step="0.01" required placeholder="10.00"></div></div><div class="field"><label>Fecha del sorteo (opcional)</label><input type="date" name="drawDate"></div><div class="form-message hidden" id="raffle-message"></div><div class="modal-actions"><button type="button" class="button-quiet" id="cancel-raffle">Cancelar</button><button class="button button-dark">Crear rifa <span>↗</span></button></div></form>`);
  $('#cancel-raffle').onclick = closeModal;
  $('#raffle-form').onsubmit = async e => { e.preventDefault(); const msg = $('#raffle-message'); try { await request('/api/admin/raffles', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }); closeModal(); toast('Rifa creada y publicada.'); await loadAdmin(); } catch (err) { msg.textContent = err.message; msg.className = 'form-message error'; } };
}

$('#admin-link').onclick = async () => { try { const s = await request('/api/state'); showAccess(s.setupRequired); } catch (e) { toast(e.message); } };
$('#footer-admin').onclick = e => { e.preventDefault(); $('#admin-link').click(); };
$('#header-cta').onclick = () => location.hash = 'rifas';
window.addEventListener('hashchange', () => { if (location.hash === '#admin') startAdmin(); });
(async () => { if (location.hash === '#admin') await startAdmin(); else await loadPublic(); })().catch(e => { $('#raffle-grid').innerHTML = `<div class="empty-card">${esc(e.message)}. Inicia el servidor local y vuelve a cargar.</div>`; });
