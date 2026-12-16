// Kantor Bersama - aplikasi kantor multi-pengguna, tanpa dependensi eksternal.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });

const COLLECTIONS = ['employees','tasks','events','transactions','invoices','inventory','customers','documents','attendance'];
let db;
function loadDb() {
  if (fs.existsSync(DB_FILE)) {
    try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = null; }
  }
  if (!db) db = { office: null, users: [], invites: [], sessions: {} };
  for (const c of COLLECTIONS) if (!Array.isArray(db[c])) db[c] = [];
  if (!db.sessions) db.sessions = {};
}
function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
loadDb(); saveDb();

const id = () => crypto.randomBytes(9).toString('hex');
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
function publicUser(u) { return u ? { id: u.id, name: u.name, email: u.email, role: u.role, position: u.position || '' } : null; }

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const data = type.startsWith('application/json') ? JSON.stringify(body) : body;
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 2_000_000) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
  });
}
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function currentUser(req) {
  const token = cookies(req).kb_session;
  const uid = token && db.sessions[token];
  return db.users.find((u) => u.id === uid) || null;
}
function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = user.id; saveDb();
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `kb_session=${token}; HttpOnly; Path=/; Max-Age=${60*60*24*30}; SameSite=Lax${secure}`);
}
const isAdmin = (u) => u && u.role === 'admin';
const ADMIN_ONLY = ['transactions', 'invoices'];

function summary() {
  const t = today();
  const att = db.attendance.filter((a) => a.date === t);
  const income = db.transactions.filter((x) => x.type === 'masuk').reduce((s, x) => s + (+x.amount || 0), 0);
  const expense = db.transactions.filter((x) => x.type === 'keluar').reduce((s, x) => s + (+x.amount || 0), 0);
  return {
    office: db.office, date: t,
    employees: db.users.filter((u) => u.role === 'pegawai').length + db.employees.length,
    presentToday: att.filter((a) => a.status === 'hadir').length,
    leaveToday: att.filter((a) => a.status !== 'hadir').length,
    tasksOpen: db.tasks.filter((x) => x.status !== 'selesai').length,
    tasksDone: db.tasks.filter((x) => x.status === 'selesai').length,
    tasksLate: db.tasks.filter((x) => x.status !== 'selesai' && x.deadline && x.deadline < t).length,
    eventsToday: db.events.filter((x) => String(x.date || '').slice(0, 10) === t).length,
    balance: income - expense, income, expense,
    invoicesUnpaid: db.invoices.filter((x) => x.status !== 'lunas').length,
    lowStock: db.inventory.filter((x) => (+x.stock || 0) <= (+x.minStock || 0)).length,
    customers: db.customers.length,
  };
}

function makeDocument(type, fields) {
  const office = (db.office && db.office.name) || 'Kantor Kami';
  const f = fields || {};
  const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const templates = {
    surat: `${office}\n${date}\n\nKepada Yth.\n${f.to || '[Penerima]'}\ndi tempat\n\nPerihal: ${f.subject || '[Perihal]'}\n\nDengan hormat,\n${f.body || '[Isi surat]'}\n\nDemikian surat ini kami sampaikan. Atas perhatian Bapak/Ibu, kami ucapkan terima kasih.\n\nHormat kami,\n${f.from || office}`,
    pengumuman: `PENGUMUMAN\n${office} — ${date}\n\n${f.subject || '[Judul pengumuman]'}\n\n${f.body || '[Isi pengumuman]'}\n\nTerima kasih.\n${f.from || 'Manajemen ' + office}`,
    email: `Subjek: ${f.subject || '[Subjek]'}\n\nHalo ${f.to || '[Nama]'},\n\n${f.body || '[Isi email]'}\n\nTerima kasih.\nSalam,\n${f.from || office}`,
    notulen: `NOTULEN RAPAT\n${office} — ${date}\nTopik: ${f.subject || '[Topik rapat]'}\nPeserta: ${f.to || '[Peserta]'}\n\nPembahasan:\n${f.body || '[Hasil pembahasan]'}\n\nTindak lanjut:\n${f.followUp || '[Tindak lanjut dan penanggung jawab]'}`,
    proposal: `PROPOSAL\n${f.subject || '[Judul proposal]'}\n${office} — ${date}\n\nDitujukan kepada: ${f.to || '[Penerima]'}\n\nLatar belakang dan penawaran:\n${f.body || '[Isi proposal]'}\n\nPenutup:\nKami berharap proposal ini dapat dipertimbangkan. Terima kasih.\n\n${f.from || office}`,
  };
  return templates[type] || templates.surat;
}

const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png' };
function serveStatic(req, res, pathname) {
  let file = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = path.normalize(path.join(PUBLIC_DIR, file));
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    // SPA fallback
    const index = path.join(PUBLIC_DIR, 'index.html');
    return send(res, 200, fs.readFileSync(index), MIME['.html']);
  }
  send(res, 200, fs.readFileSync(full), MIME[path.extname(full)] || 'application/octet-stream');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const method = req.method;
  try {
    if (!p.startsWith('/api/')) return serveStatic(req, res, p);

    if (p === '/api/status' && method === 'GET')
      return send(res, 200, { needsSetup: db.users.length === 0, office: db.office });

    if (p === '/api/setup' && method === 'POST') {
      if (db.users.length) return send(res, 400, { error: 'Kantor sudah dibuat. Silakan masuk.' });
      const b = await readBody(req);
      if (!b.officeName || !b.name || !b.email || !b.password || b.password.length < 6)
        return send(res, 400, { error: 'Lengkapi nama kantor, nama, email, dan kata sandi minimal 6 karakter.' });
      db.office = { name: b.officeName, workStart: b.workStart || '08:00', workEnd: b.workEnd || '17:00', createdAt: now() };
      const user = { id: id(), name: b.name, email: String(b.email).toLowerCase(), password: hashPassword(b.password), role: 'admin', position: 'Pemilik', createdAt: now() };
      db.users.push(user); saveDb(); startSession(res, user);
      return send(res, 201, { user: publicUser(user), office: db.office });
    }

    if (p === '/api/register' && method === 'POST') {
      const b = await readBody(req);
      const code = String(b.inviteCode || '').trim().toUpperCase();
      const invite = db.invites.find((i) => i.code === code && !i.usedBy);
      if (!invite) return send(res, 400, { error: 'Kode undangan tidak valid atau sudah dipakai.' });
      if (!b.name || !b.email || !b.password || b.password.length < 6)
        return send(res, 400, { error: 'Lengkapi nama, email, dan kata sandi minimal 6 karakter.' });
      if (db.users.some((u) => u.email === String(b.email).toLowerCase()))
        return send(res, 400, { error: 'Email sudah terdaftar. Silakan masuk.' });
      const user = { id: id(), name: b.name, email: String(b.email).toLowerCase(), password: hashPassword(b.password), role: 'pegawai', position: invite.position || b.position || 'Pegawai', createdAt: now() };
      invite.usedBy = user.id; invite.usedAt = now();
      db.users.push(user); saveDb(); startSession(res, user);
      return send(res, 201, { user: publicUser(user), office: db.office });
    }

    if (p === '/api/login' && method === 'POST') {
      const b = await readBody(req);
      const user = db.users.find((u) => u.email === String(b.email || '').toLowerCase());
      if (!user || !verifyPassword(b.password || '', user.password))
        return send(res, 401, { error: 'Email atau kata sandi salah.' });
      startSession(res, user);
      return send(res, 200, { user: publicUser(user), office: db.office });
    }

    const user = currentUser(req);
    if (!user) return send(res, 401, { error: 'Silakan masuk terlebih dahulu.' });

    if (p === '/api/logout' && method === 'POST') {
      delete db.sessions[cookies(req).kb_session]; saveDb();
      res.setHeader('Set-Cookie', 'kb_session=; HttpOnly; Path=/; Max-Age=0');
      return send(res, 200, { ok: true });
    }
    if (p === '/api/me' && method === 'GET')
      return send(res, 200, { user: publicUser(user), office: db.office });
    if (p === '/api/dashboard' && method === 'GET')
      return send(res, 200, summary());
    if (p === '/api/users' && method === 'GET')
      return send(res, 200, db.users.map(publicUser));

    if (p === '/api/invites' && method === 'GET') {
      if (!isAdmin(user)) return send(res, 403, { error: 'Hanya pemilik/admin.' });
      return send(res, 200, db.invites);
    }
    if (p === '/api/invites' && method === 'POST') {
      if (!isAdmin(user)) return send(res, 403, { error: 'Hanya pemilik/admin.' });
      const b = await readBody(req);
      const invite = { id: id(), code: 'KB-' + crypto.randomBytes(3).toString('hex').toUpperCase(), position: b.position || 'Pegawai', note: b.note || '', usedBy: null, createdAt: now() };
      db.invites.push(invite); saveDb();
      return send(res, 201, invite);
    }

    if (p === '/api/attendance/action' && method === 'POST') {
      const b = await readBody(req);
      const t = today();
      let rec = db.attendance.find((a) => a.userId === user.id && a.date === t);
      if (b.action === 'masuk') {
        if (rec && rec.checkIn) return send(res, 400, { error: 'Anda sudah absen masuk hari ini.' });
        if (!rec) { rec = { id: id(), userId: user.id, userName: user.name, date: t, status: 'hadir' }; db.attendance.push(rec); }
        rec.status = 'hadir'; rec.checkIn = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      } else if (b.action === 'pulang') {
        if (!rec || !rec.checkIn) return send(res, 400, { error: 'Absen masuk dulu sebelum absen pulang.' });
        rec.checkOut = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      } else if (['izin', 'sakit', 'cuti'].includes(b.action)) {
        if (!rec) { rec = { id: id(), userId: user.id, userName: user.name, date: t }; db.attendance.push(rec); }
        rec.status = b.action; rec.note = b.note || '';
      } else return send(res, 400, { error: 'Aksi absensi tidak dikenal.' });
      saveDb(); return send(res, 200, rec);
    }

    if (p === '/api/ai/document' && method === 'POST') {
      const b = await readBody(req);
      const content = makeDocument(b.type, b);
      const doc = { id: id(), type: b.type || 'surat', title: b.subject || b.type || 'Dokumen', content, createdBy: user.name, createdAt: now() };
      db.documents.unshift(doc); saveDb();
      return send(res, 201, doc);
    }
    if (p === '/api/ai/summary' && method === 'GET') {
      const s = summary();
      const text = `Ringkasan ${s.office ? s.office.name : 'kantor'} hari ini (${s.date}): ${s.presentToday} pegawai hadir, ${s.leaveToday} izin/sakit/cuti. Tugas terbuka ${s.tasksOpen} (${s.tasksLate} terlambat), selesai ${s.tasksDone}. Rapat/jadwal hari ini ${s.eventsToday}. Saldo kas Rp${s.balance.toLocaleString('id-ID')} (masuk Rp${s.income.toLocaleString('id-ID')}, keluar Rp${s.expense.toLocaleString('id-ID')}). Invoice belum lunas ${s.invoicesUnpaid}, stok menipis ${s.lowStock} barang, pelanggan tercatat ${s.customers}.`;
      return send(res, 200, { text, summary: s });
    }
    if (p === '/api/backup' && method === 'GET') {
      if (!isAdmin(user)) return send(res, 403, { error: 'Hanya pemilik/admin.' });
      const copy = JSON.parse(JSON.stringify(db)); delete copy.sessions;
      for (const u of copy.users) delete u.password;
      res.setHeader('Content-Disposition', 'attachment; filename="cadangan-kantor-bersama.json"');
      return send(res, 200, copy);
    }

    // CRUD generik: /api/<collection>[/<id>]
    const m = p.match(/^\/api\/([a-z]+)(?:\/([a-z0-9]+))?$/);
    if (m && COLLECTIONS.includes(m[1])) {
      const coll = m[1], itemId = m[2];
      if (ADMIN_ONLY.includes(coll) && !isAdmin(user))
        return send(res, 403, { error: 'Menu ini hanya untuk pemilik/admin.' });
      if (method === 'GET' && !itemId) {
        let rows = db[coll];
        if (coll === 'attendance' && !isAdmin(user)) rows = rows.filter((a) => a.userId === user.id);
        return send(res, 200, rows);
      }
      if (method === 'POST' && !itemId) {
        if (coll === 'attendance') return send(res, 400, { error: 'Gunakan tombol absensi.' });
        if (!isAdmin(user) && coll !== 'documents')
          return send(res, 403, { error: 'Hanya pemilik/admin yang bisa menambah data ini.' });
        const b = await readBody(req);
        const item = { ...b, id: id(), createdAt: now(), createdBy: user.name };
        db[coll].unshift(item); saveDb();
        return send(res, 201, item);
      }
      if ((method === 'PUT' || method === 'PATCH') && itemId) {
        const item = db[coll].find((x) => x.id === itemId);
        if (!item) return send(res, 404, { error: 'Data tidak ditemukan.' });
        const b = await readBody(req);
        if (!isAdmin(user)) {
          // Pegawai hanya boleh mengubah status tugas miliknya.
          if (coll !== 'tasks' || (item.assigneeId && item.assigneeId !== user.id))
            return send(res, 403, { error: 'Anda tidak berhak mengubah data ini.' });
          item.status = b.status || item.status;
        } else Object.assign(item, b, { id: item.id });
        saveDb(); return send(res, 200, item);
      }
      if (method === 'DELETE' && itemId) {
        if (!isAdmin(user)) return send(res, 403, { error: 'Hanya pemilik/admin.' });
        db[coll] = db[coll].filter((x) => x.id !== itemId); saveDb();
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: 'Endpoint tidak ditemukan.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Terjadi kesalahan di server.' });
  }
});

server.listen(PORT, () => console.log(`Kantor Bersama berjalan di http://localhost:${PORT}`));
