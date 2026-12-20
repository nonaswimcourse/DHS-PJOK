/* ============================ BEL SEKOLAH OTOMATIS ============================
   - Jadwal bawaan: Masuk 07.20 · Istirahat 1 09.00 · Istirahat 2 11.00 · Pulang 12.00
   - Pengaturan disimpan di perangkat ini (localStorage), bukan di Supabase,
     karena bel berbunyi di perangkat yang membuka aplikasi.
   - Suara: folder audio/ (bel-masuk, bel-istirahat, bel-pulang, bel-klasik .mp3).
     Ganti file dengan nama yang sama untuk memakai musik bel sendiri.
============================================================================ */

const LS_KEY = 'dhs_bel_v3';
const LS_KEY_OLD = 'dhs_bel_v2';
const LS_FIRED = 'dhs_bel_fired_v1';
const LS_LOG = 'dhs_bel_log_v1';
const GRACE_SEC = 30; // toleransi telat (mis. tab sempat di-throttle browser)

const SOUNDS = {
  'masuk-sekolah': { label: 'Bel Masuk Sekolah (rekaman)', file: 'audio/bel-masuk-sekolah.mp3' },
  sekolah:   { label: 'Bel Sekolah (kring)',      file: 'audio/bel-sekolah.mp3' },
  masuk:     { label: 'Pop Chime (Masuk)',        file: 'audio/bel-masuk.mp3' },
  istirahat: { label: 'Marimba Ceria (Istirahat)', file: 'audio/bel-istirahat.mp3' },
  pulang:    { label: 'Lofi Pulang',              file: 'audio/bel-pulang.mp3' },
  klasik:    { label: 'Ding Dong Klasik',         file: 'audio/bel-klasik.mp3' },
  // ---- Rekaman bel (IND - ENG) ----
  'ist-pertama': { label: 'Istirahat Pertama (IND-ENG)',        file: 'audio/istirahat-pertama.mp3' },
  'ist-kedua':   { label: 'Istirahat Kedua (IND-ENG)',          file: 'audio/istirahat-kedua.mp3' },
  'ist-umum':    { label: 'Istirahat Umum (IND-ENG)',           file: 'audio/istirahat-umum.mp3' },
  '5m-pertama':  { label: '5 Menit Akhir Istirahat Pertama',    file: 'audio/5menit-pertama.mp3' },
  '5m-kedua':    { label: '5 Menit Akhir Istirahat Kedua',      file: 'audio/5menit-kedua.mp3' },
  '5m-umum':     { label: '5 Menit Akhir Istirahat (Umum)',     file: 'audio/5menit-umum.mp3' },
  'pulang-v4':   { label: 'Akhir Pelajaran / Pulang (IND-ENG)', file: 'audio/akhir-pelajaran.mp3' },
  'akhir-pekan': { label: 'Akhir Pekan, Masuk Senin (IND-ENG)', file: 'audio/akhir-pekan.mp3' },
  'raya':        { label: 'Persiapan + Lagu Indonesia Raya',    parts: ['raya-persiapan', 'raya-lagu'] },
  'raya-persiapan': { hidden: true, file: 'audio/indonesia-raya-persiapan.mp3' },
  'raya-lagu':      { hidden: true, file: 'audio/indonesia-raya-lagu.mp3', stream: true }, // ±4,5 menit: di-streaming agar hemat memori
};
const GAP_MS = 1500; // jeda antara persiapan dan lagu
// Rekaman cadangan (dipakai jika suara perangkat tidak berbunyi / tidak ada suara Indonesia)
const REKAMAN = {
  'rek-masuk': 'audio/pengumuman-masuk.mp3',
  'rek-istirahat': 'audio/pengumuman-istirahat.mp3',
  'rek-pulang': 'audio/pengumuman-pulang.mp3',
};
const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const HARI_PANJANG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

const TEKS = {
  masuk: 'Perhatian, perhatian. Bel tanda masuk telah berbunyi. Seluruh siswa dimohon segera masuk ke kelas masing-masing dan bersiap mengikuti pembelajaran. Terima kasih.',
  ist: 'Perhatian, perhatian. Bel tanda istirahat telah berbunyi. Siswa dipersilakan beristirahat dengan tertib, jaga kebersihan, dan jangan lupa berdoa sebelum makan. Terima kasih.',
  pulang: 'Perhatian, perhatian. Bel tanda pulang telah berbunyi. Siswa dimohon merapikan perlengkapan, berdoa, lalu pulang dengan tertib. Hati-hati di jalan. Terima kasih.',
};

const recFor = (teks) => (teks === TEKS.masuk ? 'rek-masuk' : teks === TEKS.ist ? 'rek-istirahat' : teks === TEKS.pulang ? 'rek-pulang' : '');

function defaultState() {
  return {
    ver: 2,
    aktif: true,
    volume: 90,
    jaga: false,
    hari: [1, 2, 3, 4, 5, 6],
    jadwal: [
      { id: 'masuk',  label: 'Bel Masuk',                       jam: '07:20', suara: 'masuk-sekolah', on: true, bicara: false, teks: TEKS.masuk, rekaman: 'rek-masuk' },
      { id: 'ist1',   label: 'Istirahat Pertama',               jam: '09:00', suara: 'ist-pertama', on: true, bicara: false, teks: '', rekaman: '' },
      { id: 'm5a',    label: '5 Menit Akhir Istirahat Pertama', jam: '09:25', suara: '5m-pertama',  on: true, bicara: false, teks: '', rekaman: '' },
      { id: 'raya',   label: 'Menyanyikan Indonesia Raya',      jam: '10:00', suara: 'raya',        on: true, bicara: false, teks: '', rekaman: '' },
      { id: 'ist2',   label: 'Istirahat Kedua',                 jam: '11:00', suara: 'ist-kedua',   on: true, bicara: false, teks: '', rekaman: '' },
      { id: 'm5b',    label: '5 Menit Akhir Istirahat Kedua',   jam: '11:25', suara: '5m-kedua',    on: true, bicara: false, teks: '', rekaman: '' },
      { id: 'pulang', label: 'Bel Pulang',                      jam: '12:00', suara: 'pulang-v4',   on: true, bicara: false, teks: '', rekaman: '', hari: [1, 2, 3, 4, 5] },
      { id: 'pulsab', label: 'Bel Pulang Akhir Pekan',          jam: '12:00', suara: 'akhir-pekan', on: true, bicara: false, teks: '', rekaman: '', hari: [6] },
    ],
  };
}

function loadJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
  catch { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* penyimpanan penuh / diblokir */ }
}

let state = (() => {
  const base = defaultState();
  const cur = loadJSON(LS_KEY, null);
  if (cur) {
    const st = Object.assign(base, cur);
    if ((cur.ver || 1) < 2) {
      const m = (st.jadwal || []).find((x) => x.id === 'masuk' && x.suara === 'sekolah');
      if (m) { m.suara = 'masuk-sekolah'; m.bicara = false; }
      st.ver = 2;
    }
    return st;
  }
  const old = loadJSON(LS_KEY_OLD, null); // versi lama: pertahankan pengaturan umum, jadwal diganti jadwal baru
  if (old) { ['aktif', 'volume', 'jaga', 'hari', 'voice'].forEach((k) => { if (old[k] !== undefined) base[k] = old[k]; }); }
  return base;
})();
if (!Array.isArray(state.jadwal)) state.jadwal = defaultState().jadwal;
if (!Array.isArray(state.hari)) state.hari = defaultState().hari;
state.jadwal.forEach((it) => { if (it.rekaman === undefined) it.rekaman = recFor(it.teks); if (/^(masuk|istirahat|pulang)$/.test(it.rekaman)) it.rekaman = 'rek-' + it.rekaman; if (typeof it.bicara !== 'boolean') it.bicara = false; if (typeof it.teks !== 'string') it.teks = ''; });
const persist = () => saveJSON(LS_KEY, state);

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function say(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(say._t); say._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ============================ AUDIO ============================ */
const AC = window.AudioContext || window.webkitAudioContext;
const ctx = AC ? new AC() : null;
const gain = ctx ? ctx.createGain() : null;
if (gain) { gain.connect(ctx.destination); gain.gain.value = state.volume / 100; }
const buffers = {};   // key -> AudioBuffer
const loading = {};   // key -> Promise
let current = null;   // { src, ending }

function loadSound(key) {
  const file = REKAMAN[key] || (SOUNDS[key] && SOUNDS[key].file);
  if (!ctx || !file) return Promise.reject(new Error('Suara tidak tersedia'));
  if (buffers[key]) return Promise.resolve(buffers[key]);
  if (!loading[key]) {
    loading[key] = fetch(file)
      .then((r) => { if (!r.ok) throw new Error('File ' + file + ' tidak ditemukan'); return r.arrayBuffer(); })
      .then((ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .then((buf) => (buffers[key] = buf))
      .catch((e) => { delete loading[key]; throw e; });
  }
  return loading[key];
}
const preloadAll = () => [...Object.keys(SOUNDS).filter((k) => SOUNDS[k].file && !SOUNDS[k].stream), ...Object.keys(REKAMAN)].forEach((k) => loadSound(k).catch(() => {}));

function audioReady() { return !!ctx && ctx.state === 'running'; }

function updateAudioStatus() {
  const el = $('belAudioStatus'); if (!el) return;
  if (!ctx) { el.textContent = '❌ Peramban ini tidak mendukung audio'; el.classList.remove('ok'); return; }
  if (audioReady()) { el.textContent = '🔊 Audio aktif — bel siap berbunyi'; el.classList.add('ok'); }
  else { el.textContent = '🔇 Audio belum aktif — ketuk di mana saja pada halaman ini'; el.classList.remove('ok'); }
}

// Peramban melarang suara otomatis sebelum pengguna berinteraksi. Satu ketukan/klik
// (termasuk saat login) sudah cukup untuk membuka kunci audio.
async function unlockAudio() {
  if (!ctx) return;
  try { if (ctx.state !== 'running') await ctx.resume(); } catch { /* diabaikan */ }
  updateAudioStatus();
  if (audioReady()) preloadAll();
  if (synth && !unlockAudio.primed) { unlockAudio.primed = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch { /* */ } }
  pickVoice();
}
['pointerdown', 'touchstart', 'keydown', 'click'].forEach((ev) =>
  document.addEventListener(ev, unlockAudio, { passive: true }));
if (ctx) ctx.addEventListener('statechange', updateAudioStatus);

/* ---- Suara pengumuman (text-to-speech bahasa Indonesia, bawaan peramban) ---- */
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
let idVoice = null;
const isId = (v) => /^(id|in)([-_]|$)/i.test(v.lang) || /indonesia/i.test(v.name);
function pickVoice() {
  if (!synth) return;
  const vs = synth.getVoices();
  const ids = vs.filter(isId);
  const saved = state.voice && ids.find((v) => v.name === state.voice);
  idVoice = saved || ids.find((v) => /google|online|natural/i.test(v.name)) || ids[0] || null;
  const el = $('belVoiceStatus');
  const sel = $('belVoice');
  if (sel) {
    sel.innerHTML = ids.map((v) => `<option value="${esc(v.name)}"${idVoice && v.name === idVoice.name ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    sel.hidden = ids.length < 2;
  }
  if (el) el.textContent = !synth ? 'Peramban tidak mendukung suara pengumuman'
    : idVoice ? `Suara pengumuman (Bahasa Indonesia): ${idVoice.name}`
    : vs.length ? 'Suara bahasa Indonesia belum terpasang di perangkat ini, jadi pengumuman dilewati (hanya bel). Hindari suara Inggris agar tidak salah ucap.' : 'Memuat suara pengumuman...';
}
if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); }

// Hasil: 'ok' (terdengar) | 'silent' (tidak mulai bersuara) | 'error' | 'none' (tidak ada suara Indonesia)
let curUtter = null; // simpan referensi agar tidak dibuang garbage collector (bug Chrome)
function speak(text) {
  return new Promise((resolve) => {
    if (!synth || !text || !idVoice) return resolve('none');
    try { if (synth.speaking || synth.pending) synth.cancel(); if (synth.paused) synth.resume(); } catch { /* */ }
    const u = new SpeechSynthesisUtterance(text);
    curUtter = u;
    u.voice = idVoice; u.lang = idVoice.lang;
    u.rate = 0.92; u.pitch = 1.05; u.volume = Math.max(0.1, state.volume / 100);
    let started = false, done = false, t1, t2;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t1); clearTimeout(t2); resolve(r); };
    u.onstart = () => { started = true; };
    u.onend = () => finish(started ? 'ok' : 'silent');
    u.onerror = () => finish('error');
    t1 = setTimeout(() => { if (!started) { try { synth.cancel(); } catch { /* */ } finish('silent'); } }, 3500);
    t2 = setTimeout(() => finish(started ? 'ok' : 'silent'), 45000);
    setTimeout(() => { try { synth.speak(u); } catch { finish('error'); } }, 80);
  });
}

// Putar rekaman cadangan lewat Web Audio (memakai izin audio yang sama dengan bel).
async function playRec(key, token) {
  if (!audioReady()) return false;
  let buf;
  try { buf = await loadSound(key); } catch { return false; }
  if (token !== ringToken) return false;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(gain);
  current = { src };
  await new Promise((res) => { src.onended = res; src.start(); });
  if (current && current.src === src) current = null;
  return true;
}

let ringToken = 0;
function stopBell() {
  ringToken++;
  if (current) { try { current.src.stop(); } catch { /* sudah berhenti */ } current = null; }
  if (synth) synth.cancel();
  $('bel')?.querySelector('.bel-hero')?.classList.remove('ringing');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Memutar satu berkas. Mengembalikan { ended } begitu suara mulai terdengar, atau null jika gagal.
async function playPart(key) {
  const def = SOUNDS[key] || {};
  if (def.stream) {
    const el = new Audio(def.file);
    el.preload = 'auto';
    try { ctx.createMediaElementSource(el).connect(gain); } catch { el.volume = state.volume / 100; }
    let finish; const ended = new Promise((res) => { finish = res; });
    const wrap = { stop() { try { el.pause(); } catch { /* */ } finish(); } };
    el.addEventListener('ended', () => { if (current && current.src === wrap) current = null; finish(); });
    el.addEventListener('error', () => { if (current && current.src === wrap) current = null; finish(); });
    try { await el.play(); } catch { return null; }
    current = { src: wrap };
    return { ended };
  }
  let buf;
  try { buf = await loadSound(key); }
  catch (e) { say('Gagal memuat suara bel: ' + e.message); return null; }
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(gain);
  const ended = new Promise((res) => {
    src.onended = () => { if (current && current.src === src) current = null; res(); };
  });
  src.start();
  current = { src };
  return { ended };
}

// Memulai bunyi (satu berkas atau urutan berkas); mengembalikan { ended, token } atau null jika gagal.
async function startSound(key) {
  if (!ctx) { say('Peramban ini tidak mendukung audio'); return null; }
  if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* */ } }
  updateAudioStatus();
  if (!audioReady()) return null;
  const parts = (SOUNDS[key] && SOUNDS[key].parts) || [key];
  stopBell();
  const token = ringToken;
  const hero = $('bel')?.querySelector('.bel-hero');
  hero?.classList.add('ringing');
  const first = await playPart(parts[0]);
  if (!first) { hero?.classList.remove('ringing'); return null; }
  const ended = (async () => {
    let cur = first;
    for (let i = 1; i <= parts.length; i++) {
      await cur.ended;
      if (i === parts.length || token !== ringToken) break;
      await sleep(GAP_MS);
      if (token !== ringToken) break;
      cur = await playPart(parts[i]);
      if (!cur) break;
    }
    if (token === ringToken) hero?.classList.remove('ringing');
  })();
  return { ended, token };
}
const playSound = async (key) => !!(await startSound(key));

// Bel + pengumuman: bunyi bel dulu, setelah selesai dilanjutkan suara pengumuman.
// Mengembalikan true begitu bel mulai berbunyi.
async function ringItem(it) {
  const r = await startSound(it.suara);
  if (!r) return false;
  const token = r.token;
  if (it.bicara && it.teks) {
    r.ended.then(async () => {
      if (token !== ringToken) return; // dihentikan / bel lain mulai
      const hero = $('bel')?.querySelector('.bel-hero');
      hero?.classList.add('ringing');
      let res = await speak(it.teks);
      if (res !== 'ok' && token === ringToken) {
        if (it.rekaman && REKAMAN[it.rekaman]) {
          const ok = await playRec(it.rekaman, token);
          addLog(`${it.label}: suara perangkat tidak terdengar, memakai rekaman cadangan${ok ? '' : ' (gagal diputar)'}`);
        } else {
          addLog(`${it.label}: suara pengumuman tidak terdengar (suara Indonesia belum tersedia di perangkat)`);
        }
      }
      hero?.classList.remove('ringing');
    });
  }
  return true;
}

/* ============================ RIWAYAT ============================ */
let logs = loadJSON(LS_LOG, []);
function addLog(text) {
  const d = new Date();
  logs.unshift({ t: `${HARI[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, text });
  logs = logs.slice(0, 15);
  saveJSON(LS_LOG, logs);
  renderLog();
}
function clearLog() {
  if (logs.length && !confirm('Hapus semua riwayat bel?')) return;
  logs = []; saveJSON(LS_LOG, logs); renderLog();
}
function renderLog() {
  const ul = $('belLog'); if (!ul) return;
  ul.innerHTML = logs.length
    ? logs.map((l) => `<li><b>${esc(l.t)}</b> — ${esc(l.text)}</li>`).join('')
    : '<li>Belum ada bel yang berbunyi.</li>';
}

/* ============================ PENJADWAL ============================ */
const toSec = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return (h || 0) * 3600 + (m || 0) * 60; };
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let fired = loadJSON(LS_FIRED, {});
function pruneFired(today) {
  for (const k of Object.keys(fired)) if (!k.startsWith(today)) delete fired[k];
}

const activeDays = (it) => (Array.isArray(it.hari) && it.hari.length ? it.hari : state.hari);
let warnedLocked = '';
const inflight = new Set(); // cegah bunyi ganda saat suara masih dimuat
async function checkSchedule() {
  const now = new Date();
  const today = dateKey(now);
  if (!state.aktif) return;
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  pruneFired(today);
  for (const it of state.jadwal) {
    if (!it.on || !activeDays(it).includes(now.getDay())) continue;
    const fk = `${today}|${it.id}|${it.jam}`;
    const diff = nowSec - toSec(it.jam);
    if (diff < 0 || diff >= GRACE_SEC || fired[fk] || inflight.has(fk)) continue;
    inflight.add(fk);
    const ok = await ringItem(it);
    inflight.delete(fk);
    if (ok) {
      fired[fk] = true; saveJSON(LS_FIRED, fired);
      addLog(`${it.label} (${it.jam.replace(':', '.')}) berbunyi`);
      say(`🔔 ${it.label}`);
    } else if (warnedLocked !== fk) {
      warnedLocked = fk;
      addLog(`${it.label}: audio belum aktif, ketuk layar agar bel berbunyi`);
    }
  }
}

function nextBell() {
  const now = new Date();
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  let best = null;
  for (let off = 0; off < 8; off++) {
    const day = (now.getDay() + off) % 7;
    for (const it of state.jadwal) {
      if (!it.on || !activeDays(it).includes(day)) continue;
      const t = toSec(it.jam);
      if (off === 0 && t <= nowSec) continue;
      const wait = off * 86400 + t - nowSec;
      if (!best || wait < best.wait) best = { it, wait, day, off };
    }
    if (best) break;
  }
  return best;
}
function fmtWait(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), d = Math.floor(s / 86400);
  if (d >= 1) return `${d} hari lagi`;
  if (h >= 1) return `${h} jam ${m} menit lagi`;
  if (m >= 1) return `${m} menit ${s % 60} detik lagi`;
  return `${s} detik lagi`;
}

function renderClock() {
  const now = new Date();
  const c = $('belClock'); if (!c) return;
  c.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  $('belDate').textContent = `${HARI_PANJANG[now.getDay()]}, ${now.getDate()} ${BULAN[now.getMonth()]} ${now.getFullYear()}`;
  const n = $('belNext');
  if (!state.aktif) { n.textContent = '⏸ Bel otomatis sedang dimatikan'; return; }
  const nb = nextBell();
  if (!nb) { n.textContent = 'Tidak ada jadwal bel aktif'; return; }
  const when = nb.off === 0 ? '' : nb.off === 1 ? 'besok ' : `${HARI_PANJANG[nb.day]} `;
  n.innerHTML = `Bel berikutnya: <b>${esc(nb.it.label)}</b> ${when}pukul ${nb.it.jam.replace(':', '.')}<small>${fmtWait(nb.wait)}</small>`;
}

// Timer dijalankan di Web Worker agar tidak mudah di-throttle saat tab di latar belakang.
function startTicker(fn) {
  try {
    const blob = new Blob(['setInterval(()=>postMessage(1),1000)'], { type: 'text/javascript' });
    const w = new Worker(URL.createObjectURL(blob));
    w.onmessage = fn;
  } catch {
    setInterval(fn, 1000);
  }
}
function tick() { renderClock(); checkSchedule(); }

/* ============================ UI ============================ */
function renderDays() {
  const box = $('belDays'); box.innerHTML = '';
  [1, 2, 3, 4, 5, 6, 0].forEach((d) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = HARI[d];
    b.className = 'bel-day' + (state.hari.includes(d) ? ' on' : '');
    b.addEventListener('click', () => {
      state.hari = state.hari.includes(d) ? state.hari.filter((x) => x !== d) : [...state.hari, d];
      persist(); renderDays(); renderClock();
    });
    box.appendChild(b);
  });
}

function soundOptions(sel) {
  return Object.entries(SOUNDS).filter(([, v]) => !v.hidden).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
}

function renderJadwal() {
  const list = $('belJadwalList'); list.innerHTML = '';
  setTimeout(renderManual, 0);
  state.jadwal.sort((a, b) => toSec(a.jam) - toSec(b.jam));
  if (!state.jadwal.length) { list.innerHTML = '<p class="empty">Belum ada jadwal. Tambahkan dengan tombol di atas.</p>'; return; }
  state.jadwal.forEach((it) => {
    const row = document.createElement('div');
    row.className = 'bel-row' + (it.on ? '' : ' off');
    row.innerHTML = `
      <label class="switch r-sw" title="Aktif / nonaktif"><input type="checkbox" ${it.on ? 'checked' : ''}><span class="slider"></span></label>
      <input type="text" class="r-label" value="${esc(it.label)}" maxlength="40" aria-label="Nama bel">
      <input type="time" class="r-time" value="${esc(it.jam)}" aria-label="Jam bel">
      <select class="r-sound" aria-label="Suara bel">${soundOptions(it.suara)}</select>
      <button type="button" class="btn secondary sm r-play" title="Dengarkan">▶</button>
      <button type="button" class="btn danger sm r-del" title="Hapus">🗑</button>
      <div class="r-days"><span>Hari:</span>${[1,2,3,4,5,6,0].map((d) => `<button type="button" class="bel-day mini${Array.isArray(it.hari) && it.hari.includes(d) ? ' on' : ''}" data-d="${d}">${HARI[d]}</button>`).join('')}<small>kosong = ikut “Hari Bel Aktif”</small></div>
      <div class="r-ann">
        <label class="r-ann-head"><input type="checkbox" class="r-talk" ${it.bicara ? 'checked' : ''}> 🗣 Suara pengumuman setelah bel</label>
        <textarea class="r-text" rows="2" maxlength="300" placeholder="Teks pengumuman..." ${it.bicara ? '' : 'disabled'}>${esc(it.teks)}</textarea>
      </div>`;
    const q = (s) => row.querySelector(s);
    q('.r-sw input').addEventListener('change', (e) => { it.on = e.target.checked; persist(); renderJadwal(); renderClock(); });
    q('.r-label').addEventListener('change', (e) => { it.label = e.target.value.trim() || 'Bel'; persist(); renderClock(); renderManual(); });
    q('.r-time').addEventListener('change', (e) => {
      if (!e.target.value) { e.target.value = it.jam; return; }
      it.jam = e.target.value; persist(); renderJadwal(); renderClock(); say('Jadwal tersimpan');
    });
    q('.r-sound').addEventListener('change', (e) => { it.suara = e.target.value; persist(); say('Suara tersimpan'); });
    row.querySelectorAll('.r-days .bel-day').forEach((b) => b.addEventListener('click', () => {
      const d = +b.dataset.d; const cur = Array.isArray(it.hari) ? it.hari : [];
      it.hari = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d];
      persist(); renderJadwal(); renderClock();
    }));
    q('.r-talk').addEventListener('change', (e) => { it.bicara = e.target.checked; q('.r-text').disabled = !it.bicara; persist(); });
    q('.r-text').addEventListener('change', (e) => { it.teks = e.target.value.trim(); it.rekaman = recFor(it.teks); persist(); say('Teks pengumuman tersimpan'); });
    q('.r-play').addEventListener('click', async () => { if (!(await ringItem(it))) say('Ketuk layar dulu untuk mengaktifkan audio, lalu coba lagi'); });
    q('.r-del').addEventListener('click', () => {
      if (!confirm(`Hapus jadwal "${it.label}"?`)) return;
      state.jadwal = state.jadwal.filter((x) => x !== it); persist(); renderJadwal(); renderClock();
    });
    list.appendChild(row);
  });
}

function renderManual() {
  const box = $('belManual'); box.innerHTML = '';
  state.jadwal.forEach((it) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn secondary sm'; b.textContent = '🔔 ' + it.label;
    b.addEventListener('click', async () => {
      if (await ringItem(it)) addLog(`Manual: ${it.label}`);
      else say('Ketuk layar dulu untuk mengaktifkan audio, lalu coba lagi');
    });
    box.appendChild(b);
  });
}

/* ---- Jaga layar tetap menyala (Screen Wake Lock) ---- */
let wakeLock = null;
async function setWake(on) {
  try {
    if (on) {
      if (!('wakeLock' in navigator)) { say('Peramban ini tidak mendukung jaga layar'); $('belWake').checked = false; state.jaga = false; persist(); return; }
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* ditolak (mis. baterai hemat) */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (state.jaga && !wakeLock) setWake(true); tick(); }
});

function bindControls() {
  $('belMaster').checked = state.aktif;
  $('belMaster').addEventListener('change', (e) => { state.aktif = e.target.checked; persist(); renderClock(); say(state.aktif ? 'Bel otomatis aktif' : 'Bel otomatis dimatikan'); });

  $('belVolume').value = state.volume; $('belVolLabel').textContent = state.volume + '%';
  $('belVolume').addEventListener('input', (e) => {
    state.volume = +e.target.value; $('belVolLabel').textContent = state.volume + '%';
    if (gain) gain.gain.value = state.volume / 100;
  });
  $('belVolume').addEventListener('change', persist);

  $('belVoice')?.addEventListener('change', (e) => { state.voice = e.target.value; persist(); pickVoice(); });
  $('belVoiceTest')?.addEventListener('click', async () => {
    if (ctx && ctx.state !== 'running') { try { await ctx.resume(); } catch { /* */ } }
    pickVoice();
    const res = await speak('Perhatian, perhatian. Bel tanda masuk telah berbunyi. Terima kasih.');
    if (res !== 'ok') { say('Suara perangkat tidak berbunyi, memutar rekaman cadangan'); stopBell(); const tk = ++ringToken; await playRec('rek-masuk', tk); }
  });
  $('belWake').checked = state.jaga;
  $('belWake').addEventListener('change', (e) => { state.jaga = e.target.checked; persist(); setWake(state.jaga); });
  if (state.jaga) setWake(true);

  $('belTambah').addEventListener('click', () => {
    state.jadwal.push({ id: 'b' + Date.now().toString(36), label: 'Bel Baru', jam: '08:00', suara: 'sekolah', on: true, bicara: false, teks: '', rekaman: '' });
    persist(); renderJadwal(); renderClock();
  });
  $('belReset').addEventListener('click', () => {
    if (!confirm('Kembalikan jadwal ke bawaan?')) return;
    state.jadwal = defaultState().jadwal; persist(); renderJadwal(); renderClock(); say('Jadwal dikembalikan ke bawaan');
  });
  $('belStop').addEventListener('click', stopBell);
  $('belLogClear')?.addEventListener('click', clearLog);
}

bindControls();
renderDays(); renderJadwal(); renderLog(); updateAudioStatus(); pickVoice();
tick();
startTicker(tick);
