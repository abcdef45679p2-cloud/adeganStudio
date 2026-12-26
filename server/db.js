'use strict';
const mysql = require('mysql2/promise');
const crypto = require('crypto');

const SEED_VERSION = 'contribut-2026-12-26-v1';
let pool = null;

function getPool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL belum tersedia');
  const u = new URL(url);
  pool = mysql.createPool({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
    ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 240000,
    waitForConnections: true,
    enableKeepAlive: true,
  });
  return pool;
}
async function closePool() { if (pool) { await pool.end(); pool = null; } }

async function query(sql, params) {
  const p = getPool();
  try {
    const [rows] = await p.query(sql, params || []);
    return rows;
  } catch (e) {
    // Sambungan yang dibiarkan diam >340 dtk bisa tertutup; ulangi baca sekali.
    if (/PROTOCOL_CONNECTION_LOST|ECONNRESET|closed state/i.test(String(e.code || e.message))) {
      const [rows] = await p.query(sql, params || []);
      return rows;
    }
    throw e;
  }
}

async function migrate() {
  await query(`CREATE TABLE IF NOT EXISTS catalog_items (
    id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL, type VARCHAR(32) NOT NULL,
    category VARCHAR(128) NOT NULL DEFAULT '', likes INT NOT NULL DEFAULT 0,
    data JSON NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
  await query(`CREATE TABLE IF NOT EXISTS prompts (
    id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL,
    data JSON NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
  await query(`CREATE TABLE IF NOT EXISTS app_settings (
    k VARCHAR(64) PRIMARY KEY, v JSON NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
  await query(`CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY, openId VARCHAR(128) NOT NULL UNIQUE,
    name VARCHAR(255) NULL, email VARCHAR(255) NULL, role VARCHAR(32) NOT NULL DEFAULT 'user',
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
  await query(`CREATE TABLE IF NOT EXISTS generations (
    id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(255) NULL, topic VARCHAR(600) NOT NULL,
    status VARCHAR(32) NOT NULL, model VARCHAR(200) NULL, result MEDIUMTEXT NULL,
    ipHash CHAR(64) NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_generations_created (createdAt), INDEX idx_generations_ip (ipHash, createdAt))`);
}

async function seedIfNeeded() {
  const done = await query('SELECT v FROM app_settings WHERE k = ?', ['seed_version']);
  if (done.length && done[0].v && String(done[0].v.version) === SEED_VERSION) return { seeded: false };
  const items = require('./seed/catalog.json');
  const prompts = require('./seed/prompts.json');
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const x of items) {
      await conn.query(
        'INSERT INTO catalog_items (id, title, type, category, likes, data) VALUES (?, ?, ?, ?, ?, ?) ' +
        'ON DUPLICATE KEY UPDATE data = VALUES(data), title = VALUES(title), type = VALUES(type), category = VALUES(category), likes = VALUES(likes)',
        [x.id, String(x.title).slice(0, 255), x.type || 'skill', String(x.category || '').slice(0, 128), Number(x.likes) || 0, JSON.stringify(x)]);
    }
    for (const x of prompts) {
      await conn.query(
        'INSERT INTO prompts (id, title, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), title = VALUES(title)',
        [x.id, String(x.title).slice(0, 255), JSON.stringify(x)]);
    }
    await conn.query('INSERT INTO app_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
      ['seed_version', JSON.stringify({ version: SEED_VERSION, seededAt: new Date().toISOString() })]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return { seeded: true, items: items.length, prompts: prompts.length };
}

const DEFAULT_AI = {
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  model: 'gemini-3.5-flash',
  temperature: 0.7,
  maxTokens: 3000,
};
async function getAI() {
  const rows = await query('SELECT v FROM app_settings WHERE k = ?', ['ai']);
  const v = rows.length ? rows[0].v : {};
  return { ...DEFAULT_AI, ...(typeof v === 'string' ? JSON.parse(v) : v) };
}
async function setAI(ai) {
  await query('INSERT INTO app_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', ['ai', JSON.stringify(ai)]);
}

async function listCatalog() {
  const rows = await query('SELECT data FROM catalog_items');
  return rows.map(r => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data));
}
async function getCatalog(id) {
  const rows = await query('SELECT data FROM catalog_items WHERE id = ?', [id]);
  return rows.length ? (typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data) : null;
}
async function listPrompts() {
  const rows = await query('SELECT data FROM prompts');
  return rows.map(r => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data));
}
async function getPrompt(id) {
  const rows = await query('SELECT data FROM prompts WHERE id = ?', [id]);
  return rows.length ? (typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data) : null;
}

async function upsertUser({ openId, name, email }) {
  await query('INSERT INTO users (openId, name, email) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), email = VALUES(email)',
    [openId, name || null, email || null]);
  return getUserByOpenId(openId);
}
async function getUserByOpenId(openId) {
  const rows = await query('SELECT id, openId, name, email, role FROM users WHERE openId = ?', [openId]);
  return rows[0] || null;
}
async function setRole(openId, role) {
  await query('UPDATE users SET role = ? WHERE openId = ?', [role, openId]);
}
function adminEmail() { return String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(); }
function isAdmin(user) { return Boolean(user && user.role === 'admin' && adminEmail() && String(user.email || '').toLowerCase() === adminEmail()); }

function hashIp(ip) { return crypto.createHash('sha256').update('adegan:' + String(ip || '')).digest('hex'); }
async function countRecentGenerations(ip, hours = 1) {
  const rows = await query('SELECT COUNT(*) AS n FROM generations WHERE ipHash = ? AND status = \'ok\' AND createdAt > (NOW() - INTERVAL ? HOUR)', [hashIp(ip), hours]);
  return Number(rows[0]?.n || 0);
}
async function recordGeneration({ topic, status, model, result, ip }) {
  const title = result && result.title ? String(result.title).slice(0, 255) : null;
  await query('INSERT INTO generations (title, topic, status, model, result, ipHash) VALUES (?, ?, ?, ?, ?, ?)',
    [title, String(topic).slice(0, 600), status, model || null, result ? JSON.stringify(result) : null, hashIp(ip)]);
}
async function stats() {
  const [c, p, g, a] = await Promise.all([
    query('SELECT COUNT(*) AS n FROM catalog_items'), query('SELECT COUNT(*) AS n FROM prompts'),
    query('SELECT COUNT(*) AS n FROM generations WHERE createdAt > (NOW() - INTERVAL 30 DAY)'),
    query('SELECT COUNT(*) AS n FROM generations WHERE status = "ok" AND createdAt > (NOW() - INTERVAL 30 DAY)')]);
  return { catalog: Number(c[0].n), prompts: Number(p[0].n), generations30d: Number(g[0].n), successful30d: Number(a[0].n) };
}

module.exports = {
  getPool, closePool, query, migrate, seedIfNeeded, DEFAULT_AI, getAI, setAI,
  listCatalog, getCatalog, listPrompts, getPrompt, upsertUser, getUserByOpenId, setRole,
  adminEmail, isAdmin, countRecentGenerations, recordGeneration, stats, hashIp,
};
