'use strict';
/* AdeganStudio — frontend vanilla, rute berbasis history. */
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
let catalog = null;
let prompts = null;
let me = null;
let renderSeq = 0;

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
let toastTimer;
function toast(msg, type = '') {
  const el = $('#toast'); el.textContent = msg; el.className = 'toast show ' + type;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}
async function api(path, opts = {}) {
  const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
  if (o.body && typeof o.body !== 'string') { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const res = await fetch(path, o);
  let data = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }
  if (!res.ok) throw new Error(data?.error || `Permintaan gagal (${res.status})`);
  return data;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Tersalin ke clipboard'); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    document.execCommand('copy'); ta.remove(); toast('Tersalin');
  }
}
function download(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const typeLabel = t => ({ prompt: 'Prompt', skill: 'Skill & kit', course: 'Panduan' }[t] || t || 'Materi');
const storyContextLabels = { random: 'Kehidupan sehari-hari — acak dan variatif', family: 'Keluarga dan rumah', school: 'Sekolah/kampus', work: 'Tempat kerja/usaha kecil', friends: 'Pertemanan/komunitas', neighborhood: 'Tetangga/lingkungan', commute: 'Transportasi/perjalanan', money: 'Uang/belanja/rencana hidup', digital: 'Media sosial/kehidupan digital', service: 'Pelanggan/layanan publik', habits: 'Rutinitas/kesehatan/kebiasaan', relationship: 'Hubungan pasangan dewasa' };
function accessTag(x) {
  if (x.accessStatus === 'paid' || x.free === false) return '<span class="tag paid">Berbayar</span>';
  return `<span class="tag free">${esc(x.accessLabel || 'Gratis')}</span>`;
}
function card(x) {
  return `<a class="card" href="/katalog/${esc(x.id)}" data-link>
    <div class="thumb"><img loading="lazy" alt="" src="${esc(x.thumbnailStorage || x.image)}"></div>
    <div class="card-body">
      <div class="tags"><span class="tag type-${esc(x.type)}">${typeLabel(x.type)}</span>${x.category ? `<span class="tag">${esc(x.category)}</span>` : ''}</div>
      <div class="card-title">${esc(x.title)}</div>
      <div class="card-desc">${esc(String(x.description || '').split('\n')[0])}</div>
      <div class="tags">${accessTag(x)}<span class="tag">${esc(x.credits || 'Kreator')}</span></div>
    </div></a>`;
}
function skeleton() { view.innerHTML = '<div class="empty">Memuat ruang kerja…</div>'; }
function fail(e) { view.innerHTML = `<div class="empty"><h2>Belum bisa memuat</h2><p>${esc(e.message)}</p><button class="btn" id="retry">Coba lagi</button></div>`; $('#retry').onclick = () => render(location.pathname + location.search); }
function getCatalog() { return catalog ||= api('/api/catalog').then(d => d.items); }
function getPrompts() { return prompts ||= api('/api/prompts').then(d => d.items); }
function setNav(section) {
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === section));
}
function crumbs(parts) {
  return `<div class="crumbs"><a href="/" data-link>AdeganStudio</a>${parts.map(([t, h]) => ` / ${h ? `<a href="${h}" data-link>${esc(t)}</a>` : `<span>${esc(t)}</span>`}`).join('')}</div>`;
}

/* ---------- Halaman ---------- */
async function home() {
  setNav('');
  const [items, ps] = await Promise.all([getCatalog(), getPrompts()]);
  const free = items.filter(x => x.accessStatus !== 'paid').length;
  const picks = items.filter(x => x.type === 'prompt').slice(0, 3);
  const latest = [...items].sort((a, b) => String(b.releasedAt).localeCompare(String(a.releasedAt))).slice(0, 6);
  view.innerHTML = `
  <section class="hero">
    <div>
      <div class="kicker">Studio naskah · katalog gratis</div>
      <h1>Masukkan topik.<br>Keluar naskah <span style="color:var(--neon)">siap kamera.</span></h1>
      <p class="lead">Rangkum ide, susun adegan, dan hasilkan prompt gambar serta video dalam satu ruang kerja. Katalog Contribut gratis dan 19 prompt lengkap siap pakai, tanpa gerbang.</p>
      <div class="row"><a class="btn btn-neon" href="/generator" data-link>Mulai tulis naskah →</a><a class="btn btn-ghost" href="/katalog" data-link>Jelajahi katalog</a></div>
      <div class="timeline"><span>BRIEF</span><span>NASKAH</span><span>PROMPT</span><span>SIAP PRODUKSI</span></div>
    </div>
    <aside class="stage-card">
      <div class="monitor"><span class="monitor-label">MONITOR · NASKAH TERSTRUKTUR</span>
        <div class="bar" style="width:82%"><b style="width:74%"></b></div><div class="bar" style="width:64%"><b style="width:90%"></b></div>
        <div class="bar warn" style="width:73%"><b style="width:48%"></b></div><div class="bar" style="width:56%"><b style="width:62%"></b></div></div>
      <div class="row" style="justify-content:space-between"><strong>Generator AI</strong><span class="status-pill" id="aiPill">Memeriksa…</span></div>
      <p class="muted small" style="margin:0">Pakai API key penyedia AI milik Anda (OpenAI-compatible). Key hanya disimpan di server.</p>
      <div class="stats"><div><strong>${items.length}</strong><span>ITEM KATALOG</span></div><div><strong>${ps.length}</strong><span>PROMPT</span></div><div><strong>${free}</strong><span>GRATIS</span></div></div>
    </aside>
  </section>
  <section class="section"><div class="section-head"><div><div class="kicker">Contact sheet</div><h2>Terbaru di katalog</h2></div><a href="/katalog" data-link>Lihat semua ${items.length} →</a></div><div class="grid">${latest.map(card).join('')}</div></section>
  <section class="section"><div class="section-head"><div><div class="kicker">Siap salin</div><h2>Prompt pilihan</h2></div><a href="/prompt" data-link>Prompt Library →</a></div>
    <div class="prompt-list">${picks.map((p, i) => promptRow(p, i)).join('')}</div></section>`;
  checkAI();
}
function promptRow(p, i) {
  return `<a class="prompt-row" href="/prompt/${esc(p.id)}" data-link><span class="prompt-num">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(p.title)}</h3><p>${esc(p.description || '')}</p></div><span class="arrow">↗</span></a>`;
}

async function catalogPage() {
  setNav('katalog');
  const items = await getCatalog();
  const params = new URLSearchParams(location.search);
  const st = { q: params.get('q') || '', type: params.get('type') || 'all', cat: 'all', sort: 'new' };
  const cats = [...new Set(items.map(x => x.category).filter(Boolean))].sort();
  view.innerHTML = `${crumbs([['Katalog gratis']])}
    <div class="kicker">Catalog mirror · gratis</div><h1>Prompt, skill, dan bahan video</h1>
    <p class="lead">${items.length} materi dari feed publik Contribut, lengkap dengan thumbnail. Item berbayar hanya metadata.</p>
    <div class="toolbar">
      <div class="search"><input id="q" type="search" placeholder="Cari judul, deskripsi, kredit…" value="${esc(st.q)}" aria-label="Cari katalog"></div>
      <select id="cat" aria-label="Kategori"><option value="all">Semua kategori</option>${cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
      <select id="sort" aria-label="Urutan"><option value="new">Terbaru</option><option value="az">A–Z</option><option value="likes">Paling disukai</option></select>
    </div>
    <div class="chips" id="types">${[['all', 'Semua'], ['prompt', 'Prompt'], ['skill', 'Skill & kit'], ['course', 'Panduan']].map(([k, l]) => `<button class="chip" data-t="${k}">${l}</button>`).join('')}<span class="count" id="count"></span></div>
    <div class="grid" id="grid" style="margin-top:18px"></div>`;
  const draw = () => {
    document.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('active', b.dataset.t === st.type));
    const q = st.q.toLowerCase();
    let list = items.filter(x => (st.type === 'all' || x.type === st.type) && (st.cat === 'all' || x.category === st.cat) &&
      (!q || `${x.title} ${x.description} ${x.credits} ${x.category}`.toLowerCase().includes(q)));
    list.sort(st.sort === 'az' ? (a, b) => a.title.localeCompare(b.title) : st.sort === 'likes' ? (a, b) => (b.likes || 0) - (a.likes || 0) : (a, b) => String(b.releasedAt).localeCompare(String(a.releasedAt)));
    $('#grid').innerHTML = list.length ? list.map(card).join('') : '<div class="empty" style="grid-column:1/-1">Tidak ada materi yang cocok.</div>';
    $('#count').textContent = `${list.length} / ${items.length}`;
    const u = new URL(location.href); if (st.q) u.searchParams.set('q', st.q); else u.searchParams.delete('q'); if (st.type !== 'all') u.searchParams.set('type', st.type); else u.searchParams.delete('type');
    history.replaceState(null, '', u);
  };
  $('#types').onclick = e => { if (e.target.dataset.t) { st.type = e.target.dataset.t; draw(); } };
  $('#q').oninput = e => { st.q = e.target.value; draw(); };
  $('#cat').onchange = e => { st.cat = e.target.value; draw(); };
  $('#sort').onchange = e => { st.sort = e.target.value; draw(); };
  draw();
}

async function detailPage(id) {
  setNav('katalog');
  const d = await api('/api/catalog/' + encodeURIComponent(id));
  const x = d.item;
  document.title = `${x.title} — AdeganStudio`;
  const paras = String(x.description || '').split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
  const paid = x.accessStatus === 'paid' || x.free === false;
  view.innerHTML = `${crumbs([['Katalog gratis', '/katalog'], [x.title]])}
  <div class="detail">
    <div><div class="detail-media"><img src="${esc(x.thumbnailStorage || x.image)}" alt="Pratinjau ${esc(x.title)}"><div class="media-bar"><span>CONTACT SHEET · THUMBNAIL</span><span>${esc(x.id.slice(0, 8))}</span></div></div></div>
    <div><div class="tags"><span class="tag type-${esc(x.type)}">${typeLabel(x.type)}</span>${accessTag(x)}${x.category ? `<span class="tag">${esc(x.category)}</span>` : ''}</div>
    <h1>${esc(x.title)}</h1><div class="prose">${paras || '<p class="muted">Tidak ada deskripsi.</p>'}</div>
    <dl class="meta"><div><dt>Kredit</dt><dd>${esc(x.credits || '—')}</dd></div><div><dt>Rilis</dt><dd>${fmtDate(x.releasedAt)}</dd></div><div><dt>Disukai</dt><dd>${Number(x.likes) || 0}</dd></div><div><dt>Sumber</dt><dd><a href="${esc(x.sourceUrl)}" target="_blank" rel="noopener noreferrer">Halaman Contribut ↗</a></dd></div></dl>
    ${paid ? '<div class="notice">Item berbayar. Hanya metadata dan thumbnail publik yang ditampilkan; materi berbayar tidak disalin.</div>' : ''}
    ${d.files.length ? `<div class="panel" style="margin-top:14px"><h3>Lampiran gratis</h3>${d.files.map(f => `<div class="file"><span class="small">${esc(f.name)}${f.bytes ? ` <span class="muted mono">· ${Math.round(f.bytes / 1024)} KB</span>` : ''}</span><a class="btn btn-sm" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer" download>Unduh</a></div>`).join('')}</div>` : ''}
    ${d.prompt ? `<div class="panel" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h3>Prompt lengkap tersedia</h3><span class="tag free">Teks asli</span></div><p class="muted small">Prompt ini punya salinan lengkap di Prompt Library.</p><div class="row"><a class="btn" href="/prompt/${esc(d.prompt.id)}" data-link>Buka prompt →</a><button class="btn btn-ghost" id="copyP">Salin prompt</button></div></div>` : ''}
    <div class="panel" style="margin-top:14px"><h3>Jadikan naskah</h3><p class="muted small">Pakai judul materi ini sebagai titik awal brief generator.</p><a class="btn btn-neon" href="/generator?topic=${encodeURIComponent(x.title)}" data-link>Buat naskah dari ide ini →</a></div>
    </div>
  </div>`;
  if (d.prompt) $('#copyP').onclick = () => copyText(d.prompt.prompt);
}

async function promptList() {
  setNav('prompt');
  const ps = await getPrompts();
  let q = '';
  view.innerHTML = `${crumbs([['Prompt Library']])}<div class="kicker">${ps.length} prompt · teks lengkap</div><h1>Prompt Library</h1><p class="lead">Naskah, skill, gaya animasi, dan generator alur kerja. Cari isi prompt, bukan hanya judulnya.</p>
  <div class="toolbar"><div class="search"><input id="pq" type="search" placeholder="Cari: horror, ranking, 3D, Tagalog…" aria-label="Cari prompt"></div><span class="count" id="pc"></span></div><div class="prompt-list" id="plist"></div>`;
  const draw = () => {
    const t = q.toLowerCase();
    const list = ps.filter(p => !t || `${p.title} ${p.description}`.toLowerCase().includes(t));
    $('#plist').innerHTML = list.length ? list.map(promptRow).join('') : '<div class="empty">Tidak ada prompt yang cocok.</div>';
    $('#pc').textContent = `${list.length} / ${ps.length}`;
  };
  $('#pq').oninput = e => { q = e.target.value; draw(); };
  draw();
}

function extractVars(text) {
  const out = [];
  for (const m of String(text).matchAll(/\[([^\[\]\n]{1,60})\]/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out.slice(0, 16);
}
async function promptDetail(id) {
  setNav('prompt');
  const p = await api('/api/prompts/' + encodeURIComponent(id));
  const savedKey = 'adegan-prompt-' + p.id;
  const original = p.prompt;
  document.title = `${p.title} — Prompt Library`;
  view.innerHTML = `${crumbs([['Prompt Library', '/prompt'], [p.title]])}
  <div class="kicker">Prompt gratis · ${original.length.toLocaleString('id-ID')} karakter</div><h1 style="font-size:clamp(28px,4vw,44px)">${esc(p.title)}</h1>
  <p class="lead">${esc(p.description || '')}</p>
  <div class="editor-layout" style="margin-top:22px">
    <div class="panel"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3>Prompt (bisa diedit)</h3><span class="hint mono" id="len"></span></div>
      <textarea class="editor" id="ptext" spellcheck="false" aria-label="Isi prompt"></textarea>
      <div class="row" style="margin-top:12px"><button class="btn btn-neon" id="copy">Salin prompt</button><button class="btn" id="save">Simpan draf</button><button class="btn btn-ghost" id="dl">Unduh .txt</button><button class="btn btn-ghost" id="reset">Kembalikan asli</button></div></div>
    <div><div class="panel"><h3>Variabel</h3><p class="hint">Isi nilai, lalu terapkan. Hanya placeholder dalam [kurung siku] yang terdeteksi.</p><div id="vars"></div><button class="btn btn-sm" id="apply" style="margin-top:10px">Terapkan variabel</button></div>
      <div class="panel"><h3>Sumber</h3><p class="small muted">Kredit materi tetap milik pembuat aslinya. Patuhi lisensi masing-masing.</p><a class="small" href="${esc(p.sourceUrl)}" target="_blank" rel="noopener noreferrer">Halaman asli Contribut ↗</a></div>
      <div class="panel"><h3>Langkah produksi</h3><ol class="small muted" style="padding-left:18px;margin:0"><li>Salin prompt ke asisten AI pilihan.</li><li>Ganti variabel sesuai proyek.</li><li>Bangun naskah &amp; prompt di Generator.</li></ol><a class="btn btn-sm" href="/generator" data-link style="margin-top:12px">Buka generator →</a></div></div>
  </div>`;
  const ta = $('#ptext');
  ta.value = localStorage.getItem(savedKey) || original;
  const update = () => {
    $('#len').textContent = `${ta.value.length.toLocaleString('id-ID')} karakter`;
    const vars = extractVars(ta.value);
    $('#vars').innerHTML = vars.length ? vars.map((v, i) => `<div class="var-row"><label>${esc(v)}</label><input data-v="${i}" placeholder="Nilai…"></div>`).join('') : '<p class="hint">Tidak ada placeholder dalam kurung siku.</p>';
  };
  ta.oninput = update; update();
  $('#copy').onclick = () => copyText(ta.value);
  $('#save').onclick = () => { localStorage.setItem(savedKey, ta.value); toast('Draf prompt tersimpan di browser ini'); };
  $('#dl').onclick = () => download(p.id.slice(0, 8) + '-prompt.txt', ta.value);
  $('#reset').onclick = () => { if (confirm('Kembalikan ke teks asli? Draf tersimpan akan dihapus.')) { localStorage.removeItem(savedKey); ta.value = original; update(); } };
  $('#apply').onclick = () => {
    const vars = extractVars(ta.value);
    let v = ta.value;
    document.querySelectorAll('#vars input').forEach(inp => { const val = inp.value.trim(); if (val) v = v.split(`[${vars[Number(inp.dataset.v)]}]`).join(val); });
    ta.value = v; update(); toast('Variabel diterapkan');
  };
}

function scriptText(r, meta = {}, brief = {}) {
  if (r.editedText) return r.editedText;
  const L = [`# ${r.title}`, '', '## Brief produksi', `- Topik: ${brief.autoTopic ? `Dibuat otomatis oleh AI — ${r.title}` : (brief.topic || '—')}`, `- Premis topik: ${brief.topicPremise || '—'}`, `- Konteks cerita: ${storyContextLabels[brief.storyContext] || storyContextLabels.random}`, `- Referensi jalan cerita: ${brief.storyReference || '—'}`, `- Tujuan: ${brief.goal || '—'}`, `- Audiens: ${brief.audience || '—'}`, `- Platform: ${brief.platform || '—'}`, `- Durasi: ${brief.durationSec || '—'} detik`, `- Gaya: ${brief.style || '—'}`, `- Bahasa: ${brief.language || '—'}`, '', r.logline ? `**${r.logline}**` : '', r.hook ? `## Hook\n\n${r.hook}` : '', '', '## Naskah & prompt produksi', ''];
  r.scenes.forEach((s, i) => {
    L.push(`## Adegan ${i + 1} — ${s.title} (${s.durationSec} dtk)`, s.narration, '');
    if (s.visual) L.push(`Visual: ${s.visual}`);
    if (s.imagePrompt) L.push(`Image prompt: ${s.imagePrompt}`);
    if (s.videoPrompt) L.push(`Video prompt: ${s.videoPrompt}`);
    L.push('');
  });
  if (r.cta) L.push(`CTA: ${r.cta}`, '');
  if (r.caption) L.push(`Caption: ${r.caption}`, '');
  if (r.hashtags?.length) L.push(r.hashtags.join(' '), '');
  if (r.notes) L.push(`Catatan: ${r.notes}`, '');
  if (meta.sourcePrompt) {
    const fence = '````';
    L.push('## Prompt ZIP yang dipakai (teks lengkap)', '', `**${meta.sourcePrompt.title}**`, `Sumber: ${meta.sourcePrompt.sourceUrl || 'Prompt Library AdeganStudio'}`, '', fence + 'text', meta.sourcePrompt.prompt || '', fence, '');
  }
  if (meta.skillDownloads?.length) {
    L.push('## ZIP skill gratis untuk produksi', '', 'Unduh dan gunakan kit yang sesuai dengan alur produksi Anda:', '');
    for (const f of meta.skillDownloads) L.push(`- [${f.name} — ${f.file}](${f.url})`);
    L.push('');
  }
  L.push('---', `Dibuat oleh AdeganStudio menggunakan ${meta.model || 'AI'}.`, '');
  return L.join('\n');
}
async function downloadProductionZip(r, meta, brief) {
  if (!window.AdeganScriptZip) throw new Error('Utilitas ZIP tidak termuat. Muat ulang halaman dan coba lagi.');
  const slug = String(r.title || 'naskah').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'naskah';
  const files = [];
  files.push({ name: 'README-paket.txt', data: `PAKET PRODUKSI ADEGANSTUDIO\n\nTopik: ${brief.topic || r.title}\nKonteks: ${storyContextLabels[brief.storyContext] || storyContextLabels.random}\nGaya: ${brief.style || '—'}\n\nIsi paket:\n- naskah-lengkap.md: naskah terstruktur, prompt produksi, prompt template yang dipilih.\n- adegan/: naskah dan prompt gambar/video setiap adegan secara terpisah.\n- prompt/: prompt template lengkap dan ringkasan brief.\n- skills/: arsip skill gratis yang dipakai sebagai kit produksi.\n\nGunakan kit sesuai lisensi dan atribusi kreator aslinya. Materi berbayar tidak disertakan.\n` });
  files.push({ name: 'naskah-lengkap.md', data: scriptText(r, meta, brief) });
  files.push({ name: 'prompt/prompt-template-lengkap.txt', data: meta.sourcePrompt?.prompt || 'Prompt template tidak tersedia.' });
  files.push({ name: 'prompt/brief-produksi.txt', data: `Topik: ${brief.topic || r.title}\nPremis topik: ${brief.topicPremise || '—'}\nKonteks: ${storyContextLabels[brief.storyContext] || storyContextLabels.random}\nReferensi jalan cerita: ${brief.storyReference || '—'}\nTujuan: ${brief.goal || '—'}\nAudiens: ${brief.audience || '—'}\nPlatform: ${brief.platform || '—'}\nDurasi: ${brief.durationSec || '—'} detik\nGaya: ${brief.style || '—'}\nBahasa: ${brief.language || '—'}\n` });
  r.scenes.forEach((scene, index) => {
    const number = String(index + 1).padStart(2, '0');
    files.push({ name: `adegan/adegan-${number}.md`, data: `# Adegan ${index + 1}: ${scene.title}\n\nDurasi: ${scene.durationSec} detik\n\n## Narasi\n${scene.narration || ''}\n\n## Visual\n${scene.visual || '—'}\n\n## Image prompt\n${scene.imagePrompt || '—'}\n\n## Video prompt\n${scene.videoPrompt || '—'}\n` });
  });
  if (!Array.isArray(meta.skillDownloads) || !meta.skillDownloads.length) throw new Error('Daftar ZIP skill tidak tersedia; paket tidak dibuat agar isi tidak parsial.');
  for (const skill of meta.skillDownloads) {
    const response = await fetch(skill.url, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`ZIP skill “${skill.name}” gagal diunduh (${response.status}); paket belum dibuat.`);
    const data = await response.arrayBuffer();
    if (!data.byteLength || data.byteLength > 80 * 1024 * 1024) throw new Error(`Ukuran ZIP skill “${skill.name}” tidak valid.`);
    const signature = new Uint8Array(data, 0, Math.min(4, data.byteLength));
    if (signature.length < 4 || signature[0] !== 0x50 || signature[1] !== 0x4b || ![0x03, 0x05, 0x07].includes(signature[2]) || ![0x04, 0x06, 0x08].includes(signature[3]))
      throw new Error(`Berkas skill “${skill.name}” bukan arsip ZIP yang valid. Pastikan sesi situs sudah masuk; paket tidak dibuat parsial.`);
    files.push({ name: `skills/${String(skill.file).replace(/^.*[\\/]/, '')}`, data: new Uint8Array(data) });
  }
  const bytes = window.AdeganScriptZip.createZip(files);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${slug}-paket-produksi.zip`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function renderResult(r, meta) {
  return `<div class="row" style="justify-content:space-between"><div class="kicker">Naskah siap</div><span class="hint mono">${esc(meta?.model || 'AI')} · ${r.scenes.length} adegan</span></div>
    <h2 style="margin:10px 0 6px">${esc(r.title)}</h2>${meta?.sourcePrompt ? `<p class="hint">Prompt ZIP dipakai: <b>${esc(meta.sourcePrompt.title)}</b> · teks lengkap dan ZIP skill ada di unduhan .md</p>` : ''}${r.logline ? `<p class="muted">${esc(r.logline)}</p>` : ''}
    ${r.hook ? `<div class="notice" style="border-color:var(--line);background:var(--bg);color:var(--text)"><b class="mono" style="color:var(--neon);font-size:11px">HOOK</b><br>${esc(r.hook)}</div>` : ''}
    <div>${r.scenes.map((s, i) => `<div class="scene"><span class="time">ADEGAN ${i + 1} · ${s.durationSec} dtk</span><h3>${esc(s.title)}</h3><p>${esc(s.narration)}</p>${s.visual ? `<p class="small muted">${esc(s.visual)}</p>` : ''}${s.imagePrompt ? `<div class="pbox"><b style="color:#8FD3FF">IMAGE</b>\n${esc(s.imagePrompt)}</div>` : ''}${s.videoPrompt ? `<div class="pbox"><b style="color:var(--neon)">VIDEO</b>\n${esc(s.videoPrompt)}</div>` : ''}</div>`).join('')}</div>
    ${r.caption ? `<div class="panel" style="margin-top:16px"><h3>Caption</h3><p class="small">${esc(r.caption)}</p><p class="mono small" style="color:var(--neon)">${esc((r.hashtags || []).join(' '))}</p></div>` : ''}
    ${r.notes ? `<p class="hint" style="margin-top:12px">${esc(r.notes)}</p>` : ''}
    <div class="row" style="margin-top:16px"><button class="btn btn-neon" id="copyAll">Salin seluruh naskah</button><button class="btn" id="editR">Sunting</button><button class="btn btn-ghost" id="dlR">Unduh .md</button><button class="btn btn-ghost" id="zipR">Unduh paket ZIP</button></div>
    <div id="editArea"></div>`;
}
function bindResult(r, brief, meta) {
  let current = r;
  const wire = () => {
    $('#copyAll').onclick = () => copyText(scriptText(current, meta, brief));
    $('#dlR').onclick = () => download((current.title || 'naskah').slice(0, 60).replace(/[^\w\s-]/g, '').trim() + '.md', scriptText(current, meta, brief));
    $('#editR').onclick = () => {
      const box = $('#editArea');
      if (box.innerHTML) { box.innerHTML = ''; return; }
      box.innerHTML = `<p class="hint" style="margin-top:14px">Naskah dapat disunting di sini. Simpan untuk memperbarui hasil dan riwayat.</p><textarea class="editor" id="editTa" style="min-height:360px;font-family:inherit;font-size:14px"></textarea><div class="row" style="margin-top:10px"><button class="btn" id="saveEdit">Simpan suntingan</button></div>`;
      $('#editTa').value = scriptText(current, meta, brief);
      $('#saveEdit').onclick = () => { current = { ...current, editedText: $('#editTa').value }; saveHistory(brief, current, meta); toast('Suntingan disimpan'); box.innerHTML = ''; };
    };
  };
  wire();
  $('#zipR').onclick = async () => {
    const button = $('#zipR'); button.disabled = true; button.textContent = 'Mengemas prompt & skill…';
    try { await downloadProductionZip(current, meta || {}, brief || {}); toast('Paket ZIP naskah, adegan, prompt, dan skill berhasil dibuat'); }
    catch (e) { toast(e.message, 'error'); }
    finally { button.disabled = false; button.textContent = 'Unduh paket ZIP'; }
  };
}
function saveHistory(brief, result, meta) {
  const k = 'adegan-history';
  let h = [];
  try { h = JSON.parse(localStorage.getItem(k) || '[]'); } catch { /* abaikan */ }
  h.unshift({ at: Date.now(), brief, result, meta });
  localStorage.setItem(k, JSON.stringify(h.slice(0, 10)));
}
function historyPanel() {
  let h = [];
  try { h = JSON.parse(localStorage.getItem('adegan-history') || '[]'); } catch { /* abaikan */ }
  if (!h.length) return '';
  return `<div class="panel" style="margin-top:22px"><div class="row" style="justify-content:space-between"><h3>Riwayat naskah (browser ini)</h3><button class="btn btn-sm btn-ghost" id="clearH">Hapus</button></div><div class="prompt-list" id="hlist">${h.map((x, i) => `<button class="prompt-row" data-h="${i}" style="text-align:left;width:100%"><span class="prompt-num">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(x.result.title)}</h3><p>${new Date(x.at).toLocaleString('id-ID')} · ${esc(x.brief.autoTopic ? 'Topik otomatis' : x.brief.topic || '')} · ${esc(storyContextLabels[x.brief.storyContext] || '')}</p></div><span class="arrow">↺</span></button>`).join('')}</div></div>`;
}
function bindHistory() {
  let h = []; try { h = JSON.parse(localStorage.getItem('adegan-history') || '[]'); } catch { /* abaikan */ }
  document.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const x = h[Number(b.dataset.h)]; if (x) { $('#result').innerHTML = renderResult(x.result, x.meta); bindResult(x.result, x.brief, x.meta); } });
  const c = $('#clearH'); if (c) c.onclick = () => { localStorage.removeItem('adegan-history'); $('#historyWrap').innerHTML = ''; };
}

async function generator() {
  setNav('generator');
  const params = new URLSearchParams(location.search);
  let status = null; try { status = await api('/api/ai/status'); } catch { /* status opsional */ }
  let promptLibrary = { items: [] }; try { promptLibrary = await api('/api/prompts'); } catch { /* form tetap tersedia */ }
  const defaultPrompt = '3e9f23a1-d3b5-4ea2-84fd-7332b0402eab';
  let recommendations = []; let selectedPremise = '';
  view.innerHTML = `${crumbs([['Generator naskah']])}<div class="kicker">Generator · AI eksternal</div><h1>Dari brief ke naskah adegan</h1>
  <p class="lead">Isi brief singkat. Server menyusun narasi, hook, prompt gambar, dan prompt video lewat penyedia AI yang dikonfigurasi pemilik.</p>
  <div id="cfgNote">${status && !status.configured ? '<div class="notice" style="margin:18px 0">Generator belum dikonfigurasi: pemilik perlu menambahkan API key dan pengaturan model di <a href="/admin" data-link style="color:var(--warn)">Admin</a>.</div>' : ''}</div>
  <div class="generator" style="margin-top:22px">
    <form class="panel" id="gform">
      <div class="form-grid">
        <div class="field full"><label for="promptId">Prompt sumber dari ZIP</label><select id="promptId"><option value="">Pilih prompt…</option>${promptLibrary.items.map(p => `<option value="${esc(p.id)}" ${p.id === defaultPrompt ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select><span class="hint">Prompt yang dipilih memandu AI dan teks lengkapnya ikut di unduhan .md.</span></div>
        <div class="field full"><label>Rekomendasi topik dari AI</label><button class="btn btn-ghost" id="genTopics" type="button">Buat 10 rekomendasi topik</button><span class="hint">AI membuat sepuluh ide berbeda dari konteks dan referensi di bawah. Pilih satu untuk dijadikan topik naskah.</span><div id="topicResults" style="display:grid;gap:8px;margin-top:12px"></div></div>
        <div class="field full"><label for="topic">Topik naskah *</label><textarea id="topic" required maxlength="500" placeholder="Tulis topik sendiri atau pilih salah satu rekomendasi AI">${esc(params.get('topic') || '')}</textarea><span class="hint" id="chosenTopicHint">Naskah AI akan mengikuti topik yang dipilih atau ditulis di sini.</span></div>
        <div class="field full"><label for="storyContext">Konteks kehidupan sehari-hari</label><select id="storyContext">${[['random','Acak dan variatif'],['family','Keluarga dan rumah'],['school','Sekolah/kampus'],['work','Tempat kerja/usaha kecil'],['friends','Pertemanan/komunitas'],['neighborhood','Tetangga/lingkungan'],['commute','Transportasi/perjalanan'],['money','Uang/belanja/rencana hidup'],['digital','Media sosial/kehidupan digital'],['service','Pelanggan/layanan publik'],['habits','Rutinitas/kesehatan/kebiasaan'],['relationship','Hubungan pasangan dewasa']].map(([v,l]) => `<option value="${v}">${l}</option>`).join('')}</select><span class="hint">Pilih satu segmen atau biarkan acak agar latar dan konfliknya bervariasi.</span></div>
        <div class="field full"><label for="storyReference">Referensi jalan cerita (opsional)</label><textarea id="storyReference" maxlength="1200" placeholder="Contoh: seseorang menabung untuk membantu orang tua, tetapi muncul kebutuhan tak terduga; tutup dengan pilihan yang hangat dan realistis."></textarea></div>
        <div class="field"><label for="goal">Tujuan</label><input id="goal" maxlength="400" placeholder="Edukasi, hibur, penasaran"></div>
        <div class="field"><label for="audience">Audiens</label><input id="audience" maxlength="300" placeholder="Gen Z Indonesia, orang tua"></div>
        <div class="field"><label for="platform">Platform</label><select id="platform">${['TikTok', 'YouTube Shorts', 'Instagram Reels', 'YouTube', 'Facebook Reels', 'Lainnya'].map(x => `<option>${x}</option>`).join('')}</select></div>
        <div class="field"><label for="language">Bahasa</label><select id="language"><option value="id">Indonesia</option><option value="en">English</option><option value="tl">Tagalog / Taglish</option></select></div>
        <div class="field"><label for="style">Gaya visual</label><select id="style">${['Stickman animasi 3D', 'Kartun 2D', 'Dokumenter sejarah', 'Eksplainer 3D', 'Horror animasi', 'Drama AI', 'Motivasi', 'Review / ranking'].map(x => `<option>${x}</option>`).join('')}</select></div>
        <div class="field"><label for="durationSec">Durasi (detik)</label><input id="durationSec" type="number" min="15" max="300" step="5" value="60"></div>
      </div>
      <div class="row" style="margin-top:18px"><button class="btn btn-neon" id="genBtn" type="submit">Buat naskah</button><span class="hint">Maks. 8 naskah/jam per pengunjung.</span></div>
    </form>
    <div class="result" id="result"><div class="result-empty"><div><div class="kicker" style="justify-content:center;margin-bottom:10px">Output</div><p>Naskah dan prompt produksi<br>muncul di sini.</p></div></div></div>
  </div>
  <div id="historyWrap">${historyPanel()}</div>`;
  bindHistory();
  $('#genTopics').onclick = async () => {
    const button = $('#genTopics'); button.disabled = true; button.innerHTML = '<span class="spinner"></span> Menghasilkan 10 ide…';
    $('#topicResults').innerHTML = '<div class="notice">AI sedang menyusun sepuluh rekomendasi dari konteks dan referensi Anda.</div>';
    const topicBrief = { storyContext: $('#storyContext').value, storyReference: $('#storyReference').value.trim(), promptId: $('#promptId').value, goal: $('#goal').value, audience: $('#audience').value, platform: $('#platform').value, language: $('#language').value, style: $('#style').value, durationSec: Number($('#durationSec').value) };
    try {
      const data = await api('/api/script/topics', { method: 'POST', body: topicBrief }); recommendations = data.topics;
      $('#topicResults').innerHTML = recommendations.map((item, index) => `<div class="panel" style="padding:12px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><strong>${index + 1}. ${esc(item.title)}</strong><p class="small muted" style="margin:6px 0 0">${esc(item.premise)}</p></div><button class="btn btn-sm" type="button" data-topic-choice="${index}">Pilih</button></div></div>`).join('');
    } catch (e) { $('#topicResults').innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
    finally { button.disabled = false; button.textContent = 'Buat 10 rekomendasi topik'; }
  };
  $('#topicResults').onclick = e => {
    const button = e.target.closest('[data-topic-choice]'); if (!button) return;
    const item = recommendations[Number(button.dataset.topicChoice)]; if (!item) return;
    selectedPremise = item.premise;
    $('#topic').value = item.title; $('#chosenTopicHint').textContent = `Dipilih: ${item.title} — ${item.premise}`;
    $('#topic').focus(); toast('Topik dipilih. Naskah akan mengikuti ide ini.');
  };
  $('#topic').oninput = () => { selectedPremise = ''; $('#chosenTopicHint').textContent = 'Naskah AI akan mengikuti topik yang dipilih atau ditulis di sini.'; };
  $('#gform').onsubmit = async (e) => {
    e.preventDefault();
    const brief = { topic: $('#topic').value.trim(), topicPremise: selectedPremise, autoTopic: false, storyContext: $('#storyContext').value, storyReference: $('#storyReference').value.trim(), promptId: $('#promptId').value, goal: $('#goal').value, audience: $('#audience').value, platform: $('#platform').value, language: $('#language').value, style: $('#style').value, durationSec: Number($('#durationSec').value) };
    if (!brief.topic) return toast('Isi topik atau pilih satu dari 10 rekomendasi AI', 'error');
    const btn = $('#genBtn'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Menyusun naskah…';
    $('#result').innerHTML = '<div class="result-empty"><div><div class="spinner" style="margin:0 auto 12px;border-color:var(--line);border-top-color:var(--neon)"></div>AI sedang menyusun adegan…</div></div>';
    try {
      const d = await api('/api/script/generate', { method: 'POST', body: brief });
      $('#result').innerHTML = renderResult(d.result, d.meta);
      bindResult(d.result, brief, d.meta); saveHistory(brief, d.result, d.meta); $('#historyWrap').innerHTML = historyPanel(); bindHistory();
    } catch (err) {
      const denied = /API key|key ditolak|401|403|404|model/i.test(err.message);
      const busy = /Gemini sedang sibuk|503/i.test(err.message);
      const badFormat = /format.*JSON|JSON valid|perbaikan otomatis/i.test(err.message);
      const hint = busy ? 'Gemini sedang mengalami gangguan sementara. Sistem sudah mencoba ulang sekali. Brief Anda tetap tersimpan di form; tunggu sebentar sebelum mencoba lagi agar tidak mengirim permintaan berulang.'
        : badFormat ? 'Gemini sempat memberi format jawaban yang salah. Sistem sudah meminta perbaikan otomatis sekali; brief Anda tetap ada. Coba sekali lagi, atau pilih prompt ZIP yang lebih ringkas.'
        : !status?.configured ? 'Pemilik perlu menambahkan API key lewat secret AI_PROVIDER_API_KEY.'
        : denied ? 'Periksa API key penyedia dan pilihan model/alamat penyedia di Admin, lalu coba lagi.'
        : 'Brief Anda tetap di form. Coba lagi tanpa mengetik ulang.';
      $('#result').innerHTML = `<div class="notice">${esc(err.message)}</div><p class="small" style="margin-top:12px">${denied ? '<a href="/admin" data-link>Buka Admin</a> · ' : ''}${hint}</p>`;
    } finally { btn.disabled = false; btn.textContent = 'Buat naskah'; }
  };
  if (params.get('topic')) $('#topic').focus();
}

async function adminPage() {
  setNav('');
  try { me = await api('/api/auth/me'); } catch (e) { me = null; }
  if (!me?.user) {
    view.innerHTML = `${crumbs([['Admin']])}<div class="kicker">Khusus pemilik</div><h1>Konfigurasi AI</h1>
    <div class="login-box"><h3>Masuk untuk mengelola API key</h3><p class="muted">Pengunjung dapat memakai generator. Hanya akun pemilik yang dapat melihat dan mengubah pengaturan penyedia AI.</p>
    ${location.search.includes('login_error') ? '<div class="notice" style="margin-bottom:12px">Login gagal. Silakan coba lagi.</div>' : ''}
    ${me && !me.adminConfigured ? '<div class="notice" style="margin-bottom:12px">Belum ada email admin yang dikonfigurasi. Pemilik perlu menetapkan secret <span class="mono">ADMIN_EMAIL</span> sesuai email akun Manus pemilik.</div>' : ''}
    <a class="btn btn-neon" href="/api/auth/login?returnTo=${encodeURIComponent('/admin')}&origin=${encodeURIComponent(location.origin)}">Masuk dengan Manus →</a></div>`;
    return;
  }
  if (!me.user.isAdmin) {
    view.innerHTML = `${crumbs([['Admin']])}<h1>Konfigurasi AI</h1><div class="login-box"><h3>Akun belum berperan admin</h3><p class="muted">Masuk sebagai ${esc(me.user.email || me.user.name || 'akun ini')}. Admin dibatasi untuk email pemilik yang ditetapkan pada secret ADMIN_EMAIL.</p><button class="btn" id="logout">Keluar</button></div>`;
    $('#logout').onclick = doLogout; return;
  }
  const [cfg, stats] = await Promise.all([api('/api/admin/ai'), api('/api/admin/stats')]);
  view.innerHTML = `${crumbs([['Admin']])}<div class="kicker">Owner console</div><h1>Konfigurasi AI</h1>
  <p class="lead">Generator memanggil endpoint OpenAI-compatible milik Anda. API key tidak pernah dikirim ke browser; nilai hanya dibaca server dari secret <span class="mono">AI_PROVIDER_API_KEY</span>.</p>
  <div class="stats"><div><strong>${stats.catalog}</strong><span>KATALOG</span></div><div><strong>${stats.prompts}</strong><span>PROMPT</span></div><div><strong>${stats.successful30d}/${stats.generations30d}</strong><span>NASKAH 30 HARI</span></div></div>
  <div class="admin-grid" style="margin-top:26px">
    <form class="panel" id="aform"><div class="row" style="justify-content:space-between"><h3>Penyedia AI</h3><span class="status-pill ${cfg.keyConfigured ? 'ok' : 'no'}">${cfg.keyConfigured ? 'Key tersedia' : 'Key belum diatur'}</span></div>
      <div class="form-grid" style="margin-top:16px">
        <div class="field full"><label for="baseUrl">Base URL (OpenAI-compatible)</label><input id="baseUrl" required value="${esc(cfg.baseUrl)}" placeholder="https://generativelanguage.googleapis.com/v1beta/openai"></div>
        <div class="field"><label for="model">Model</label><input id="model" required value="${esc(cfg.model)}" placeholder="gemini-3.5-flash"></div>
        <div class="field"><label for="temperature">Temperature (0–1.5)</label><input id="temperature" type="number" step="0.1" min="0" max="1.5" value="${esc(cfg.temperature)}"></div>
        <div class="field"><label for="maxTokens">Maks token (300–6000)</label><input id="maxTokens" type="number" min="300" max="6000" value="${esc(cfg.maxTokens)}"></div>
      </div>
      <p class="hint" style="margin-top:12px">Contoh: Google Gemini https://generativelanguage.googleapis.com/v1beta/openai · OpenAI https://api.openai.com/v1 · Groq https://api.groq.com/openai/v1 · OpenRouter https://openrouter.ai/api/v1 · DeepSeek https://api.deepseek.com/v1. Nama model mengikuti katalog masing-masing penyedia.</p>
      <div class="row" style="margin-top:16px"><button class="btn btn-neon" id="saveA">Simpan</button><button class="btn" type="button" id="testA">Uji koneksi</button><span id="testMsg" class="small"></span></div></form>
    <div class="panel"><h3>Akun &amp; keamanan</h3><p class="small muted">${esc(me.user.email || me.user.name || '')}</p><p class="hint">Uji koneksi memeriksa daftar model pada endpoint tanpa membuat naskah.</p><button class="btn btn-ghost" id="logout" style="margin-top:10px">Keluar</button></div>
  </div>`;
  const collect = () => ({ baseUrl: $('#baseUrl').value.trim(), model: $('#model').value.trim(), temperature: Number($('#temperature').value), maxTokens: Number($('#maxTokens').value) });
  $('#saveA').onclick = async (e) => { e.preventDefault(); try { await api('/api/admin/ai', { method: 'PUT', body: collect() }); toast('Pengaturan AI disimpan'); } catch (err) { toast(err.message, 'error'); } };
  $('#testA').onclick = async () => { const b = $('#testA'); b.disabled = true; $('#testMsg').textContent = 'Menguji…'; try { const r = await api('/api/admin/ai/test', { method: 'POST', body: collect() }); $('#testMsg').textContent = r.modelFound ? '✓ Terhubung, model ditemukan' : `✓ Terhubung (${r.modelCount} model; nama model tidak terdaftar)`; } catch (err) { $('#testMsg').textContent = '✗ ' + err.message; } finally { b.disabled = false; } };
  $('#logout').onclick = doLogout;
}
async function doLogout() { try { await api('/api/auth/logout', { method: 'POST' }); me = null; toast('Keluar dari sesi'); render('/'); } catch (e) { toast(e.message, 'error'); } }
function notFound() {
  document.title = 'Tidak ditemukan — AdeganStudio';
  view.innerHTML = `<div class="empty"><div class="kicker" style="justify-content:center">404</div><h1>Halaman tidak ditemukan</h1><p>Alamat ini tidak ada di ruang kerja AdeganStudio.</p><a class="btn btn-neon" href="/" data-link>Kembali ke beranda</a></div>`;
}

/* ---------- Router ---------- */
async function render(path) {
  const seq = ++renderSeq; window.scrollTo(0, 0);
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/index.html') document.title = 'AdeganStudio — Dari ide ke naskah siap kamera';
  try {
    if (clean === '/') return await home();
    if (clean === '/katalog') return await catalogPage();
    if (clean.startsWith('/katalog/')) return await detailPage(decodeURIComponent(clean.slice(9)));
    if (clean === '/prompt') return await promptList();
    if (clean.startsWith('/prompt/')) return await promptDetail(decodeURIComponent(clean.slice(8)));
    if (clean === '/generator') return await generator();
    if (clean === '/admin') return await adminPage();
    return notFound();
  } catch (e) { if (seq === renderSeq) { if (/tidak ditemukan|404/i.test(e.message)) return notFound(); fail(e); } }
}
function navigate(url) {
  if (url === location.pathname + location.search) { render(url); return; }
  history.pushState(null, '', url); render(url);
}
document.addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const u = new URL(a.href, location.origin);
  if (u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/manus-storage/')) return;
  if (a.target === '_blank' || a.hasAttribute('download') || /\.(txt|pdf|zip|png|jpg)$/i.test(u.pathname)) return;
  if (a.dataset.link !== undefined || /^\/(katalog|prompt|generator|admin)?(\/|$)/.test(u.pathname)) {
    e.preventDefault(); $('#mobileNav').hidden = true; navigate(u.pathname + u.search);
  }
});
window.addEventListener('popstate', () => render(location.pathname + location.search));
$('#topGenerate').onclick = () => navigate('/generator');
$('#menuBtn').onclick = () => { const n = $('#mobileNav'); n.hidden = !n.hidden; $('#menuBtn').setAttribute('aria-expanded', String(!n.hidden)); };
async function checkAI() {
  try {
    const s = await api('/api/ai/status'); const pill = $('#aiPill'); if (!pill) return;
    pill.className = 'status-pill ' + (s.configured ? 'ok' : 'no'); pill.textContent = s.configured ? 'AI siap' : 'Perlu API key';
  } catch { /* abaikan */ }
}
(async () => {
  try {
    const h = await api('/api/health'); const rec = $('.rec'); rec.classList.add(h.db ? 'ok' : 'warn'); $('#recText').textContent = h.db ? 'Studio aktif · v' + h.version : 'Menyiapkan database';
  } catch { $('#recText').textContent = 'Server offline'; }
  render(location.pathname + location.search);
})();
