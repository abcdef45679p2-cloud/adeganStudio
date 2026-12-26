'use strict';

class AIError extends Error { constructor(msg, code = 502) { super(msg); this.statusCode = code; } }

let fetcher = (...args) => globalThis.fetch(...args);
function setFetch(f) { fetcher = f || ((...args) => globalThis.fetch(...args)); }

function validateBaseUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch { throw new AIError('Base URL tidak valid', 400); }
  if (u.protocol !== 'https:') throw new AIError('Base URL harus HTTPS', 400);
  if (u.username || u.password) throw new AIError('Base URL tidak boleh memuat kredensial', 400);
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) throw new AIError('Host lokal tidak diizinkan', 400);
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h) || h.includes(':')) throw new AIError('Alamat IP langsung tidak diizinkan; gunakan nama domain', 400);
  return u.toString().replace(/\/$/, '');
}
function apiKey() { return String(process.env.AI_PROVIDER_API_KEY || '').trim(); }

async function readJsonLimited(res, maxBytes = 1024 * 1024) {
  const reader = res.body.getReader();
  const chunks = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) { try { reader.cancel(); } catch { /* abaikan */ } throw new AIError('Respons penyedia terlalu besar'); }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(text); } catch { throw new AIError('Respons penyedia bukan JSON'); }
}

async function chat(ai, messages, { json = true } = {}) {
  const key = apiKey();
  if (!key) throw new AIError('API key AI belum dikonfigurasi', 503);
  const base = validateBaseUrl(ai.baseUrl);
  const body = {
    model: ai.model, messages,
    temperature: Math.min(1.5, Math.max(0, Number(ai.temperature) || 0.7)),
    max_tokens: Math.min(6000, Math.max(300, Number(ai.maxTokens) || 3000)),
  };
  if (json) body.response_format = { type: 'json_object' };
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetcher(base + '/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
      });
    } catch { throw new AIError('Tidak dapat menghubungi penyedia AI. Periksa base URL dan jaringan.'); }
    if (res.status !== 503 || attempt === 1) break;
    console.warn('[ai] penyedia sibuk 503; retry terbatas');
    await new Promise(resolve => setTimeout(resolve, 1200));
  }
  if (!res.ok) {
    console.warn('[ai] penyedia menolak', res.status);
    if (res.status === 401 || res.status === 403) throw new AIError('API key ditolak oleh penyedia (401/403).', 502);
    if (res.status === 404) throw new AIError('Endpoint atau model tidak ditemukan oleh penyedia (404).', 502);
    if (res.status === 429) throw new AIError('Batas permintaan penyedia tercapai (429). Coba lagi nanti.', 503);
    if (res.status === 503) throw new AIError('Gemini sedang sibuk (503). Sistem sudah mencoba ulang sekali; tunggu sebentar lalu coba lagi.', 503);
    throw new AIError(`Penyedia AI mengembalikan kesalahan (${res.status}).`);
  }
  const data = await readJsonLimited(res);
  if (data.error) throw new AIError('Penyedia AI mengembalikan error.');
  const content = data.choices?.[0]?.message?.content;
  if (!content || !String(content).trim()) throw new AIError('Penyedia AI tidak mengembalikan naskah.');
  return String(content);
}

async function testConnection(ai) {
  const key = apiKey();
  if (!key) throw new AIError('API key belum disimpan. Tambahkan lewat secret AI_PROVIDER_API_KEY.', 400);
  const base = validateBaseUrl(ai.baseUrl);
  let res;
  try { res = await fetcher(base + '/models', { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { Authorization: 'Bearer ' + key } }); }
  catch { throw new AIError('Tidak dapat menghubungi penyedia.'); }
  if (!res.ok) throw new AIError(res.status === 401 || res.status === 403 ? 'API key ditolak.' : `Penyedia mengembalikan ${res.status}.`);
  const data = await readJsonLimited(res, 512 * 1024).catch(() => ({}));
  const ids = Array.isArray(data.data) ? data.data.map(m => String(m.id || '')).filter(Boolean) : [];
  const norm = (s) => String(s).replace(/^models\//, '');
  const wanted = norm(ai.model);
  return { ok: true, modelFound: ids.some(id => norm(id) === wanted), modelCount: ids.length };
}

function parseJson(text) {
  let t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* cari objek terluar */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* gagal */ } }
  throw new AIError('Naskah dari AI bukan JSON yang valid.');
}

function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function normalizeScript(raw, durationSec) {
  if (!raw || typeof raw !== 'object') throw new AIError('Skema naskah tidak valid.');
  const scenesIn = Array.isArray(raw.scenes) ? raw.scenes : Array.isArray(raw.adegan) ? raw.adegan : [];
  if (!scenesIn.length) throw new AIError('Naskah tidak memiliki adegan.');
  const scenes = scenesIn.slice(0, 20).map((s, i) => ({
    title: str(s.title || s.judul || `Adegan ${i + 1}`, 160),
    durationSec: Math.max(2, Math.min(60, Number(s.durationSec || s.durasi) || Math.round(durationSec / scenesIn.length))),
    narration: str(s.narration || s.voiceover || s.narasi || s.text, 4000),
    visual: str(s.visual || s.visualNote || '', 1200),
    imagePrompt: str(s.imagePrompt || s.promptGambar || '', 2000),
    videoPrompt: str(s.videoPrompt || s.promptVideo || '', 2000),
  })).filter(s => s.narration || s.videoPrompt);
  if (!scenes.length) throw new AIError('Setiap adegan perlu narasi atau prompt video.');
  return {
    title: str(raw.title || raw.judul || 'Naskah tanpa judul', 200),
    logline: str(raw.logline || '', 600),
    hook: str(raw.hook || '', 1200),
    scenes,
    cta: str(raw.cta || '', 600),
    caption: str(raw.caption || '', 1200),
    hashtags: Array.isArray(raw.hashtags) ? raw.hashtags.map(h => str(h, 60)).filter(Boolean).slice(0, 15) : [],
    notes: str(raw.notes || '', 1500),
  };
}

module.exports = { AIError, chat, testConnection, parseJson, normalizeScript, validateBaseUrl, apiKey, setFetch };
