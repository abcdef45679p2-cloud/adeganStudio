'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { validateBrief, buildMessages, buildTopicMessages, normalizeTopics } = require('../server/prompt-builder');
const ai = require('../server/ai');
const { createZip } = require('../public/script-zip');

test('validasi brief menolak input kosong dan durasi di luar batas', () => {
  assert.throws(() => validateBrief({ topic: '', durationSec: 60 }));
  assert.throws(() => validateBrief({ topic: 'Ide', durationSec: 5 }));
  const auto = validateBrief({ topic: '', autoTopic: true, storyContext: 'work', storyReference: 'Salah paham kecil di tempat kerja', durationSec: 30 });
  assert.equal(auto.autoTopic, true); assert.equal(auto.storyContext, 'work');
  const autoMessages = buildMessages(auto);
  assert.match(autoMessages[1].content, /buat sendiri satu topik/i);
  assert.match(autoMessages[1].content, /tempat kerja/i);
  assert.match(autoMessages[1].content, /Salah paham kecil di tempat kerja/);
  const chosen = validateBrief({ topic: 'Kejutan hari Minggu', topicPremise: 'Rencana sederhana berubah karena kebutuhan mendadak', durationSec: 30 });
  assert.match(buildMessages(chosen)[1].content, /Rencana sederhana berubah karena kebutuhan mendadak/);
  const b = validateBrief({ topic: '  Pompeii  ', durationSec: 90, language: 'xx', platform: 'TikTok' });
  assert.equal(b.topic, 'Pompeii'); assert.equal(b.durationSec, 90); assert.equal(b.language, 'id');
});

test('instruksi generator meminta JSON dengan adegan, imagePrompt, dan videoPrompt', () => {
  const m = buildMessages(validateBrief({ topic: 'Gunung Krakatau', durationSec: 60 }));
  assert.equal(m[0].role, 'system'); assert.match(m[0].content, /HANYA dengan satu objek JSON/);
  assert.match(m[0].content, /imagePrompt/); assert.match(m[1].content, /60 detik/);
});

test('rekomendasi topik memvalidasi sepuluh ide unik dan arsip ZIP memiliki entri UTF-8', () => {
  const brief = validateBrief({ topic: '', autoTopic: true, durationSec: 60, storyContext: 'family', storyReference: 'Kejutan untuk orang tua' });
  const messages = buildTopicMessages(brief);
  assert.match(messages[0].content, /tepat 10/); assert.match(messages[1].content, /Kejutan untuk orang tua/);
  const topics = normalizeTopics({ topics: Array.from({ length: 10 }, (_, i) => ({ title: `Ide ${i}`, premise: `Premis ${i}` })) });
  assert.equal(topics.length, 10); assert.throws(() => normalizeTopics({ topics: topics.slice(0, 9) }));
  const archive = createZip([{ name: 'naskah/adegan-01.md', data: 'Halo dunia' }, { name: 'prompt/日本語.txt', data: 'prompt' }]);
  assert.equal(new DataView(archive.buffer).getUint32(0, true), 0x04034b50);
  assert.equal(new DataView(archive.buffer, archive.length - 22).getUint32(0, true), 0x06054b50);
});

test('normalisasi naskah memvalidasi skema dan membatasi ukuran', () => {
  const r = ai.normalizeScript({ title: 'X', scenes: [{ narration: 'Halo', durationSec: 999 }] }, 60);
  assert.equal(r.scenes[0].durationSec, 60); assert.equal(r.title, 'X');
  assert.throws(() => ai.normalizeScript({ scenes: [] }, 60));
  assert.equal(ai.parseJson('```json\n{"a":1}\n```').a, 1);
});

test('base URL memblokir HTTP, kredensial, dan host lokal', () => {
  assert.throws(() => ai.validateBaseUrl('http://api.example.com/v1'));
  assert.throws(() => ai.validateBaseUrl('https://u:p@api.example.com/v1'));
  assert.throws(() => ai.validateBaseUrl('https://localhost/v1'));
  assert.throws(() => ai.validateBaseUrl('https://127.0.0.1/v1'));
  assert.equal(ai.validateBaseUrl('https://api.example.com/v1/'), 'https://api.example.com/v1');
});

test('rute publik, generator AI nyata via transport mock, dan proteksi admin', async (t) => {
  const calls = [];
  let rejectKey = false;
  let temporary503 = true;
  let always503 = false;
  let malformedOnce = true;
  ai.setFetch(async (url, opts) => {
    calls.push({ url, opts });
    assert.match(url, /^https:\/\/api\.mock\.test\/v1\//);
    assert.equal(opts.headers.Authorization, 'Bearer test-key-123456');
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'mock-model' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (rejectKey) return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    if (always503 || temporary503) {
      if (!always503) temporary503 = false;
      return new Response(JSON.stringify({ error: { message: 'Service unavailable' } }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
    const b = JSON.parse(opts.body);
    assert.equal(b.response_format.type, 'json_object');
    assert.ok(b.messages.some(m => m.content.includes('All-in-One Script Generator') && m.content.includes('MASTER PROMPT')),
      'prompt sumber dari ZIP harus dikirim sebagai konteks ke AI');
    if (b.messages.some(m => m.content.includes('Beri tepat 10 rekomendasi topik'))) {
      const topics = Array.from({ length: 10 }, (_, i) => ({ title: `Topik ${i + 1}`, premise: `Premis keseharian ${i + 1}` }));
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ topics }) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const repair = b.messages.some(m => m.content.includes('PERBAIKI FORMAT JSON'));
    if (!repair && malformedOnce) {
      malformedOnce = false;
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Ini hasilnya: judul dan adegan...' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ title: 'Kota yang Hilang', logline: 'L', hook: 'H', scenes: [{ title: 'Buka', durationSec: 5, narration: 'Kota ini hilang.', imagePrompt: 'ancient city', videoPrompt: 'camera push' }], hashtags: ['#sejarah'] }) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const clientIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const genHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': clientIp };
  process.env.AI_PROVIDER_API_KEY = 'test-key-123456';
  process.env.ADMIN_EMAIL = 'owner@example.com';
  const db = require('../server/db');
  const originalGetAI = db.getAI;
  db.getAI = async () => ({ baseUrl: 'https://api.mock.test/v1', model: 'mock-model', temperature: 0.5, maxTokens: 1000 });
  const { app } = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    ai.setFetch(null); db.getAI = originalGetAI; delete process.env.AI_PROVIDER_API_KEY; delete process.env.ADMIN_EMAIL;
    server.closeAllConnections?.(); await new Promise(r => server.close(r)); await db.closePool();
  });
  let health; for (let i = 0; i < 50; i++) { health = await (await fetch(base + '/api/health')).json(); if (health.db) break; await new Promise(r => setTimeout(r, 200)); }
  assert.equal(health.db, true, 'database uji harus siap');
  const cat = await (await fetch(base + '/api/catalog')).json();
  assert.equal(cat.count, 90); assert.equal(new Set(cat.items.map(x => x.id)).size, 90);
  assert.ok(cat.items.every(x => String(x.thumbnailStorage).startsWith('/manus-storage/public/')));
  const prompts = await (await fetch(base + '/api/prompts')).json(); assert.equal(prompts.count, 19);
  const detail = await (await fetch(base + '/api/catalog/aa3971da-e435-4254-a13e-f6913d5e1d40')).json();
  assert.ok(detail.files.some(f => f.url.startsWith('/manus-storage/public/') && f.url.endsWith('.txt')));
  assert.ok(detail.prompt && detail.prompt.prompt.length > 500);
  assert.equal((await fetch(base + '/api/catalog/does-not-exist')).status, 404);
  const routes = await (await fetch(base + '/manus-routes.json')).json(); assert.ok(Array.isArray(routes.routes));
  assert.equal((await fetch(base + '/api/admin/ai')).status, 403);
  assert.equal((await fetch(base + '/api/script/generate', { method: 'POST', headers: genHeaders, body: JSON.stringify({ topic: '', durationSec: 60 }) })).status, 400);
  const gen = await fetch(base + '/api/script/generate', { method: 'POST', headers: genHeaders, body: JSON.stringify({ topic: 'Kota yang hilang', topicPremise: 'Seorang pekerja baru salah kirim pesan dan harus memperbaikinya', durationSec: 30, storyContext: 'work', storyReference: 'Seorang pekerja baru salah kirim pesan', promptId: '3e9f23a1-d3b5-4ea2-84fd-7332b0402eab' }) });
  assert.equal(gen.status, 200);
  const g = await gen.json(); assert.equal(g.result.title, 'Kota yang Hilang'); assert.equal(g.result.scenes.length, 1);
  assert.equal(g.meta.sourcePrompt.title, 'All-in-One Script Generator');
  assert.ok(g.meta.sourcePrompt.prompt.length > 1000);
  assert.equal(g.meta.skillDownloads.length, 3);
  assert.ok(g.meta.skillDownloads.every(f => f.url.startsWith('/manus-storage/public/')));
  const chatCalls = calls.filter(c => c.url.endsWith('/chat/completions'));
  assert.equal(chatCalls.length, 3, 'satu 503 di-retry dan respons non-JSON diperbaiki otomatis');
  assert.ok(JSON.parse(chatCalls[1].opts.body).messages.some(m => m.content.includes('Tempat kerja atau usaha kecil') && m.content.includes('Seorang pekerja baru salah kirim pesan')),
    'konteks dan referensi cerita diteruskan ke AI');
  assert.ok(JSON.parse(chatCalls[1].opts.body).messages.some(m => m.content.includes('Premis rekomendasi yang dipilih pengguna') && m.content.includes('harus memperbaikinya')),
    'premis topik terpilih ikut menjadi arahan pembuatan naskah');
  assert.ok(JSON.parse(chatCalls[2].opts.body).messages.some(m => m.content.includes('PERBAIKI FORMAT JSON')));
  const autoGen = await fetch(base + '/api/script/generate', { method: 'POST', headers: { ...genHeaders, 'X-Forwarded-For': `198.51.100.${Math.floor(Math.random() * 200) + 1}` }, body: JSON.stringify({ topic: '', autoTopic: true, storyContext: 'family', storyReference: 'Anak dewasa menyusun kejutan sederhana untuk orang tua', durationSec: 30 }) });
  assert.equal(autoGen.status, 200, 'topik kosong diterima saat autoTopic aktif');
  const autoChat = calls.filter(c => c.url.endsWith('/chat/completions')).at(-1);
  assert.ok(JSON.parse(autoChat.opts.body).messages.some(m => m.content.includes('buat sendiri satu topik') && m.content.includes('Keluarga dan kehidupan rumah') && m.content.includes('Anak dewasa menyusun kejutan')));
  const suggestions = await fetch(base + '/api/script/topics', { method: 'POST', headers: { ...genHeaders, 'X-Forwarded-For': `198.51.100.${Math.floor(Math.random() * 200) + 1}` }, body: JSON.stringify({ storyContext: 'family', storyReference: 'Kejutan kecil untuk orang tua', promptId: '3e9f23a1-d3b5-4ea2-84fd-7332b0402eab', durationSec: 60 }) });
  assert.equal(suggestions.status, 200);
  assert.equal((await suggestions.json()).topics.length, 10, 'API rekomendasi mengembalikan tepat sepuluh ide');
  rejectKey = true;
  const denied = await fetch(base + '/api/script/generate', { method: 'POST', headers: { ...genHeaders, 'X-Forwarded-For': `198.51.100.${Math.floor(Math.random() * 200) + 1}` }, body: JSON.stringify({ topic: 'Key salah', durationSec: 30 }) });
  assert.equal(denied.status, 502, '401 penyedia diterjemahkan ke 502 tanpa crash');
  const deniedBody = await denied.json();
  assert.match(deniedBody.error, /API key ditolak/);
  const afterFail = await fetch(base + '/api/health'); assert.equal(afterFail.status, 200);
  assert.equal((await afterFail.json()).db, true, 'server tetap hidup setelah penyedia menolak key');
  rejectKey = false; always503 = true;
  const overloaded = await fetch(base + '/api/script/generate', { method: 'POST', headers: { ...genHeaders, 'X-Forwarded-For': `198.51.100.${Math.floor(Math.random() * 200) + 1}` }, body: JSON.stringify({ topic: 'Penyedia sibuk', durationSec: 30 }) });
  assert.equal(overloaded.status, 503);
  assert.match((await overloaded.json()).error, /sudah mencoba ulang sekali/);
  const st = await (await fetch(base + '/api/ai/status')).json(); assert.equal(st.providerReady, true);
  const me = await (await fetch(base + '/api/auth/me')).json(); assert.equal(me.user, null);
});
