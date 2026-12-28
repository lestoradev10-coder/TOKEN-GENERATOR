async function api(action, body) {
  const r = await fetch('/api?action=' + action, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({ error: 'Server not reachable' }));
  if (r.status === 401 && action !== 'login') location.href = location.pathname === '/admin' ? '/?next=admin' : '/';
  if (!r.ok) throw new Error(d.error);
  return d;
}
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
async function init() {
  const u = await api('me');
  return u;
}
async function logout() { await api('logout'); location.href = '/'; }
function table(el, rows, onAttend) {
  el.innerHTML = rows.length ? `<div class="table-responsive"><table class="table align-middle mb-0">
  <thead><tr><th>No</th><th>Name / place</th><th>Mobile</th><th>Date and time</th><th>Attendance</th><th></th></tr></thead><tbody>${rows.map((t, i) =>
    `<tr><td class="no">${t.token_no}</td><td>${esc(t.name)}<br><small>${esc(t.place)}</small></td><td>${esc(t.mobile)}</td>
    <td>${t.date} ${t.time}</td>
    <td><div class="marks">${t.attended === true || t.attended === false
      ? `<button type="button" class="att done ${t.attended ? 'yes' : 'no-show'}" data-att="${i}" title="Tap to change">${t.attended ? 'Attended' : 'Not attended'}</button>`
      : `<button type="button" class="att" data-att="${i}" data-v="true" aria-label="Attended" title="Attended">✓</button><button type="button" class="att" data-att="${i}" data-v="false" aria-label="Not attended" title="Not attended">✕</button>`}</div></td><td><button class="btn btn-sm btn-go" data-i="${i}">Print</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="mb-0">No tokens found. New tokens appear here.</p>';
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => printToken(rows[b.dataset.i]));
  el.querySelectorAll('[data-att]').forEach(b => b.onclick = () => { b.disabled = true; const t = rows[b.dataset.att]; onAttend(t, b.dataset.v ? b.dataset.v === 'true' : null); });
}
const loadImg = src => new Promise(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });

// Draws the slip 576 dots wide (80 mm printer). Android and browser printing use it.
async function drawToken(t) {
  const [logo, foot] = await Promise.all([loadImg('logo-bw.png'), loadImg('footer-bw.png')]);
  const c = document.createElement('canvas'), W = 576;
  c.width = W; c.height = 2000;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height);
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'top';
  let y = 0;
  const image = (img, w) => { if (!img) return; const h = Math.round(img.height * w / img.width); g.drawImage(img, (W - w) / 2, y, w, h); y += h + 16; };
  const text = (value, size, bold) => {
    g.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
    let line = '';
    const put = () => { g.fillText(line.trim(), W / 2, y); y += Math.round(size * 1.25); };
    for (const ch of String(value)) {
      if (g.measureText(line + ch).width > W - 32) {
        const cut = line.lastIndexOf(' '), rest = cut > 0 ? line.slice(cut + 1) : '';
        if (cut > 0) line = line.slice(0, cut);
        put(); line = rest;
      }
      line += ch;
    }
    put();
  };
  image(logo, 544);
  g.fillRect(16, y, 544, 4); y += 16;
  text('TOKEN NO', 28); text(t.token_no, 170, true); text(t.name, 44, true); text(t.place, 36);
  y += 12; for (let x = 16; x < 560; x += 16) g.fillRect(x, y, 9, 2); y += 16;
  text(`${t.date}  |  ${t.time}`, 30);
  y += 8; image(foot, 512);
  text('+91 9447933303, +91 9207933303', 30, true);
  const out = document.createElement('canvas');
  // 15 mm below the last line (8 dots per mm), ending in a tiny dot so the app keeps the blank space
  g.fillRect(W / 2 - 1, y + 120, 2, 2);
  out.width = W; out.height = y + 122;
  out.getContext('2d').drawImage(c, 0, 0);
  return out;
}

// Android: hands the slip to the print service app as a gzipped, base64 encoded list of HTML pages
async function intentUrl(c) {
  const html = `<html><head><style>@page{margin:0}body{margin:0;width:100%}img{width:100%;display:block}</style></head><body><img src="${c.toDataURL()}"></body></html>`;
  const zip = new Blob([JSON.stringify([html])]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(zip).arrayBuffer());
  const data = btoa(bytes.reduce((s, b) => s + String.fromCharCode(b), ''));
  return `intent://#Intent;scheme=print-intent;S.content=${encodeURIComponent(data)};end`;
}

// Other devices (Windows PC, etc.) use the normal print dialog
async function browserPrint(c) {
  let el = document.getElementById('ticket');
  if (!el) { el = document.createElement('div'); el.id = 'ticket'; document.body.append(el); }
  el.innerHTML = `<img src="${c.toDataURL()}" alt="">`;
  await el.firstChild.decode().catch(() => {});
  let page = document.getElementById('page');
  if (!page) { page = document.createElement('style'); page.id = 'page'; document.head.append(page); }
  page.textContent = `@page{size:80mm ${Math.max(81, Math.ceil(c.height * 72 / c.width) + 6)}mm;margin:0}`;
  window.print();
}

// iPhone / iPad: the Share menu passes the slip image to a print app such as PrintConnect
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function shareOnIOS(c, t) {
  const blob = await new Promise(done => c.toBlob(done, 'image/png'));
  const file = new File([blob], `token-${t.token_no}.png`, { type: 'image/png' });
  if (!navigator.canShare || !navigator.canShare({ files: [file] })) return browserPrint(c);
  document.querySelector('.tap-print')?.remove();
  const share = async () => {
    try { await navigator.share({ files: [file] }); document.querySelector('.tap-print')?.remove(); }
    catch (e) { if (e.name === 'NotAllowedError') tapButton(); }
  };
  // Safari only opens the Share menu straight after a tap, so ask for a fresh one when needed
  const tapButton = () => {
    document.querySelector('.tap-print')?.remove();
    const b = document.createElement('button');
    b.className = 'btn btn-go tap-print';
    b.textContent = `Tap to print token ${t.token_no}`;
    b.onclick = share;
    document.body.append(b);
  };
  if (navigator.userActivation && !navigator.userActivation.isActive) return tapButton();
  await share();
}

// Prints straight away, without a preview
async function printToken(t) {
  const c = await drawToken(t);
  if (isIOS()) return shareOnIOS(c, t);
  if (!/Android/i.test(navigator.userAgent)) return browserPrint(c);
  const url = await intentUrl(c);
  const send = () => { location.href = url; };
  // Chrome blocks opening an app long after a tap (slow network), so ask for one more tap
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    const b = document.createElement('button');
    b.className = 'btn btn-go tap-print';
    b.textContent = `Tap to print token ${t.token_no}`;
    b.onclick = () => { send(); b.remove(); };
    document.querySelector('.tap-print')?.remove();
    document.body.append(b);
    return;
  }
  send();
}

// Header menu: buttons in a row on a computer, a sidebar behind the hamburger on a phone
function setupHeader(page) {
  const icon = d => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const header = document.querySelector('header.bar');
  header.insertAdjacentHTML('beforeend', `
  <button type="button" class="burger" aria-label="Open menu" aria-expanded="false" aria-controls="menu"><span></span><span></span><span></span></button>
  <div class="shade"></div>
  <nav class="menu" id="menu" aria-label="Menu">
    <div class="menu-head"><strong>Al Ahdal</strong><button type="button" class="item close" aria-label="Close menu">&times;</button></div>
    ${page === 'admin' ? `<a class="item" href="/token">${icon('M12 5v14M5 12h14')}New token</a>` : ''}
    <button type="button" class="item" data-print>${icon('M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z')}Print token</button>
    <a class="item" href="/admin"${page === 'admin' ? ' aria-current="page"' : ''}>${icon('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01')}Token details</a>
    <button type="button" class="item" data-logout>${icon('M10 4H4v16h6M9 12h11M16 8l4 4-4 4')}Logout</button>
  </nav>`);
  document.body.insertAdjacentHTML('beforeend', `
  <dialog class="lost"><form autocomplete="off"><h2 class="h5">Print token</h2>
  <label for="ld">Date</label><input id="ld" type="date" class="form-control mb-2" required>
  <label for="lm">Mobile number</label><input id="lm" type="tel" class="form-control mb-2">
  <label for="ln">Name</label><input id="ln" class="form-control mb-3">
  <div class="d-flex gap-2"><button class="btn btn-go w-100">Search</button><button type="button" class="btn btn-outline-secondary w-100" data-close>Close</button></div></form>
  <div id="found" role="status"></div></dialog>`);
  const find = s => document.querySelector(s);
  const burger = find('.burger'), dialog = find('dialog.lost'), form = dialog.querySelector('form'), found = find('#found');
  const toggle = open => { header.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); (open ? find('.menu .close') : burger).focus(); };
  burger.onclick = () => toggle(true);
  find('.menu .close').onclick = find('.shade').onclick = () => toggle(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && header.classList.contains('open')) toggle(false); });
  find('[data-logout]').onclick = logout;
  find('[data-print]').onclick = () => { if (header.classList.contains('open')) toggle(false); form.reset(); found.textContent = ''; find('#ld').value = today(); dialog.showModal(); };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  form.onsubmit = async e => {
    e.preventDefault(); found.textContent = 'Searching…';
    try {
      const { rows } = await api('find', { date: find('#ld').value, mobile: find('#lm').value.trim(), name: find('#ln').value.trim() });
      found.innerHTML = rows.length ? rows.map((t, i) => `<button type="button" class="btn btn-outline-secondary" data-i="${i}">Token ${t.token_no}, ${esc(t.name)}, ${esc(t.mobile)}</button>`).join('')
        : 'No slip found. Check the date, mobile number or name.';
      found.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { dialog.close(); printToken(rows[b.dataset.i]); });
    } catch (x) { found.textContent = x.message; }
  };
}
