'use strict';
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const db = require('./server/db');
const auth = require('./server/auth');
const ai = require('./server/ai');
const { buildMessages, buildTopicMessages, normalizeTopics, validateBrief } = require('./server/prompt-builder');
const attachments = require('./server/seed/attachments.json');
const archives = require('./server/seed/archives.json');
const skillDownloads = [
  { name: 'Scarred Ricks Character + Skill', file: 'ricks-character-scarred-skill.zip', url: '/manus-storage/public/ricks-character-scarred-skill_c77a5ae7.zip' },
  { name: 'Ricks Clips Kit', file: 'ricks-clips-kit_1.zip', url: '/manus-storage/public/ricks-clips-kit_1_8dde091d.zip' },
  { name: 'Ricks Clips Kit — Walk Layers (small)', file: 'walk_layers_40_small.zip', url: '/manus-storage/public/walk_layers_40_small_45fdba70.zip' },
];
const DEFAULT_PROMPT_ID = '3e9f23a1-d3b5-4ea2-84fd-7332b0402eab';

const VERSION = '2.0.0';
const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

const rate = new Map();
function simpleLimit(req, max, windowMs) {
  const k = req.ip || 'unknown'; const now = Date.now();
  const list = (rate.get(k) || []).filter(t => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now); rate.set(k, list);
  if (rate.size > 5000) for (const [key, v] of rate) if (!v.length || now - v[v.length - 1] > windowMs) rate.delete(key);
  return true;
}

let readiness = { ready: false, error: null };
async function boot() {
  await db.migrate();
  const seeded = await db.seedIfNeeded();
  readiness = { ready: true, seeded };
  console.log('[boot] siap', seeded.seeded ? 'seed dijalankan' : 'seed sudah ada');
}
const booted = boot().catch(e => { readiness = { ready: false, error: e.message }; console.error('[boot] gagal:', e.message); });

app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'AdeganStudio', version: VERSION, db: readiness.ready }));

const waitDb = (h) => async (req, res, next) => {
  try { await booted; if (!readiness.ready) throw new Error('database belum siap'); } catch { return res.status(503).json({ error: 'Database sedang disiapkan. Coba lagi sebentar.' }); }
  h(req, res, next);
};

app.get('/api/catalog', waitDb(async (req, res) => {
  const items = (await db.listCatalog()).map(x => {
    const { thumbnailOriginal, images, description, ...card } = x;
    return { ...card, description: String(description || '').slice(0, 240), hasDescription: Boolean(description) };
  });
  res.json({ count: items.length, items });
}));
app.get('/api/catalog/:id', waitDb(async (req, res) => {
  const item = await db.getCatalog(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item tidak ditemukan' });
  const prompt = await db.getPrompt(item.id);
  const files = attachments.files.filter(f => f.campaign_id === item.id).map(f => ({
    name: f.display_name, url: f.storagePath, bytes: f.bytes, sha256: f.sha256 }));
  const archivesFor = archives.collected_contribut_files?.filter(f => f.source_url === item.sourceUrl).map(f => ({ name: f.filename || f.title, url: f.storagePath })) || [];
  res.json({ item, prompt: prompt ? { id: prompt.id, title: prompt.title, prompt: prompt.prompt } : null, files: [...files, ...archivesFor].filter(f => f.url) });
}));
app.get('/api/prompts', waitDb(async (req, res) => {
  const items = (await db.listPrompts()).map(x => ({ id: x.id, title: x.title, description: x.description, sourceUrl: x.sourceUrl }));
  res.json({ count: items.length, items });
}));
app.get('/api/prompts/:id', waitDb(async (req, res) => {
  const p = await db.getPrompt(req.params.id);
  if (!p) return res.status(404).json({ error: 'Prompt tidak ditemukan' });
  const item = await db.getCatalog(p.id);
  res.json({ ...p, thumbnail: item?.thumbnailStorage || null });
}));

app.get('/api/ai/status', waitDb(async (req, res) => {
  const a = await db.getAI();
  res.json({ providerReady: Boolean(ai.apiKey()), configured: Boolean(ai.apiKey()) && Boolean(a.model), model: a.model, provider: new URL(a.baseUrl).hostname });
}));

app.post('/api/script/topics', waitDb(async (req, res) => {
  let brief;
  try { brief = validateBrief({ ...(req.body || {}), topic: '', autoTopic: true, durationSec: req.body?.durationSec || 60 }); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  if (!simpleLimit(req, 3, 60 * 60 * 1000)) return res.status(429).json({ error: 'Batas 3 daftar rekomendasi topik per jam tercapai. Coba lagi nanti.' });
  try {
    const cfg = await db.getAI();
    const sourcePrompt = await db.getPrompt(brief.promptId || DEFAULT_PROMPT_ID);
    if (!sourcePrompt) return res.status(400).json({ error: 'Prompt sumber tidak ditemukan. Pilih prompt lain dari ZIP.' });
    const messages = buildTopicMessages(brief, sourcePrompt);
    let content = await ai.chat(cfg, messages, { json: true });
    let topics;
    try { topics = normalizeTopics(ai.parseJson(content)); }
    catch (firstError) {
      const repairMessages = [
        ...messages,
        { role: 'assistant', content: String(content).slice(0, 12000) },
        { role: 'user', content: `PERBAIKI FORMAT JSON: Jawaban sebelumnya tidak berisi tepat 10 rekomendasi valid. Kembalikan satu JSON {"topics":[{"title":"...","premise":"..."}]} yang berisi tepat 10 topik unik, masing-masing title dan premise terisi. Kesalahan: ${String(firstError.message).slice(0, 180)}.` },
      ];
      try { content = await ai.chat(cfg, repairMessages, { json: true }); topics = normalizeTopics(ai.parseJson(content)); }
      catch { throw new ai.AIError('AI belum menghasilkan 10 rekomendasi topik yang bisa dibaca setelah satu kali perbaikan. Coba lagi.', 502); }
    }
    res.json({ topics, meta: { model: cfg.model, generatedAt: new Date().toISOString(), sourcePrompt: { id: sourcePrompt.id, title: sourcePrompt.title, prompt: sourcePrompt.prompt, sourceUrl: sourcePrompt.sourceUrl } } });
  } catch (e) {
    const code = e instanceof ai.AIError || (Number.isInteger(e?.statusCode) && e.statusCode >= 400 && e.statusCode < 600) ? e.statusCode : 500;
    if (code >= 500) console.error('[topics] gagal', e.message);
    res.status(code).json({ error: code === 500 ? 'Gagal membuat rekomendasi topik. Coba lagi.' : e.message });
  }
}));

app.post('/api/script/generate', waitDb(async (req, res) => {
  let brief;
  try { brief = validateBrief(req.body || {}); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!simpleLimit(req, 4, 60 * 1000)) return res.status(429).json({ error: 'Terlalu banyak permintaan. Tunggu sebentar.' });
  try {
    if (await db.countRecentGenerations(req.ip, 1) >= 8) return res.status(429).json({ error: 'Batas 8 naskah per jam tercapai. Coba lagi nanti.' });
    const cfg = await db.getAI();
    const promptId = brief.promptId || DEFAULT_PROMPT_ID;
    const sourcePrompt = await db.getPrompt(promptId);
    if (!sourcePrompt) return res.status(400).json({ error: 'Prompt sumber tidak ditemukan. Pilih prompt lain dari ZIP.' });
    const messages = buildMessages(brief, sourcePrompt);
    let content = await ai.chat(cfg, messages, { json: true });
    let result;
    try { result = ai.normalizeScript(ai.parseJson(content), brief.durationSec); }
    catch (firstError) {
      console.warn('[generate] respons Gemini bukan JSON valid; minta perbaikan format sekali');
      const repairMessages = [
        ...messages,
        { role: 'assistant', content: String(content).slice(0, 20000) },
        { role: 'user', content: `PERBAIKI FORMAT JSON: Respons Anda sebelumnya tidak dapat diparse atau tidak sesuai skema. Ubah menjadi SATU objek JSON valid sesuai skema system. Jangan menambah penjelasan, markdown fence, kategori, atau pertanyaan. Brief asli harus tetap diikuti. Kesalahan parser: ${String(firstError.message).slice(0, 180)}.` },
      ];
      try {
        content = await ai.chat(cfg, repairMessages, { json: true });
        result = ai.normalizeScript(ai.parseJson(content), brief.durationSec);
      } catch {
        throw new ai.AIError('Gemini belum mengirim naskah dalam format yang bisa dibaca setelah satu kali perbaikan otomatis. Coba lagi; brief Anda tetap tersimpan.', 502);
      }
    }
    await db.recordGeneration({ topic: brief.topic, status: 'ok', model: cfg.model, result, ip: req.ip });
    res.json({ result, meta: { model: cfg.model, generatedAt: new Date().toISOString(), sourcePrompt: { id: sourcePrompt.id, title: sourcePrompt.title, prompt: sourcePrompt.prompt, sourceUrl: sourcePrompt.sourceUrl }, skillDownloads } });
  } catch (e) {
    await db.recordGeneration({ topic: brief.topic, status: 'failed', model: null, result: null, ip: req.ip }).catch(() => {});
    const isAI = e instanceof ai.AIError || (Number.isInteger(e?.statusCode) && e.statusCode >= 400 && e.statusCode < 600);
    const code = isAI ? e.statusCode : 500;
    if (code >= 500) console.error('[generate] gagal', e.message);
    res.status(code).json({ error: code === 500 ? 'Gagal membuat naskah. Coba lagi.' : e.message });
  }
}));

app.get('/api/auth/me', async (req, res) => {
  try {
    const user = await auth.currentUser(req);
    res.json({ user: user ? { name: user.name, email: user.email, isAdmin: db.isAdmin(user) } : null, adminConfigured: Boolean(db.adminEmail()), keyConfigured: Boolean(ai.apiKey()) });
  } catch { res.status(503).json({ error: 'Database sedang disiapkan' }); }
});
app.get('/api/auth/login', auth.startLogin);
app.get('/api/oauth/callback', auth.oauthCallback);
app.post('/api/auth/logout', auth.logout);

const admin = express.Router();
admin.use(auth.requireAdmin());
admin.get('/ai', async (req, res) => {
  const a = await db.getAI();
  res.json({ ...a, keyConfigured: Boolean(ai.apiKey()) });
});
admin.put('/ai', async (req, res) => {
  const b = req.body || {};
  try {
    const baseUrl = ai.validateBaseUrl(b.baseUrl);
    const model = String(b.model || '').trim();
    if (!/^[\w.:/@-]{1,200}$/.test(model)) return res.status(400).json({ error: 'Nama model tidak valid' });
    const temperature = Number(b.temperature); const maxTokens = Number(b.maxTokens);
    if (!(temperature >= 0 && temperature <= 1.5)) return res.status(400).json({ error: 'Temperature harus 0–1.5' });
    if (!(maxTokens >= 300 && maxTokens <= 6000)) return res.status(400).json({ error: 'Maks token harus 300–6000' });
    const next = { baseUrl, model, temperature, maxTokens: Math.round(maxTokens) };
    await db.setAI(next);
    res.json({ ok: true, ...next, keyConfigured: Boolean(ai.apiKey()) });
  } catch (e) { res.status(e.statusCode || 400).json({ error: e.message }); }
});
admin.post('/ai/test', async (req, res) => {
  try {
    const a = { ...(await db.getAI()), ...(req.body?.baseUrl ? { baseUrl: req.body.baseUrl, model: req.body.model || (await db.getAI()).model } : {}) };
    res.json(await ai.testConnection(a));
  } catch (e) { res.status(e.statusCode || 502).json({ error: e.message }); }
});
admin.get('/stats', async (req, res) => res.json(await db.stats()));
app.use('/api/admin', admin);

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    if (/\.(js|css|html|json)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
    if (/\.(jpg|png|webp|svg|woff2)$/.test(file)) res.setHeader('Cache-Control', 'public, max-age=604800');
  },
}));
app.get(['/katalog', '/katalog/:id', '/prompt', '/prompt/:id', '/generator', '/admin'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get(['/404', '/:missing'], (req, res) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/manus-storage/')) return res.status(404).json({ error: 'Tidak ditemukan' });
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.warn('[http]', err.status || 500, err.message?.slice(0, 120));
  res.status(err.status || 500).json({ error: 'Permintaan tidak dapat diproses' });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => console.log(`[web] AdeganStudio v${VERSION} di :${PORT}`));
}
module.exports = { app };
