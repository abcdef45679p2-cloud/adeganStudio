'use strict';
(function (root) {
  const encoder = new TextEncoder();
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concat(parts) {
    const size = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(size); let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  }
  function header(size, fields) {
    const out = new Uint8Array(size); const view = new DataView(out.buffer);
    for (const [offset, value] of fields) view.setUint32(offset, value >>> 0, true);
    return out;
  }
  function createZip(files) {
    if (!Array.isArray(files) || !files.length || files.length > 100) throw new Error('Isi paket ZIP tidak valid.');
    const local = []; const central = []; let offset = 0;
    for (const file of files) {
      const name = encoder.encode(String(file.name || 'file.txt'));
      if (!name.length || name.length > 240 || String(file.name).split('/').some(part => part === '..')) throw new Error('Nama file ZIP tidak valid.');
      const data = typeof file.data === 'string' ? encoder.encode(file.data) : new Uint8Array(file.data);
      const checksum = crc32(data);
      const localHeader = new Uint8Array(30); const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);
      lv.setUint32(14, checksum, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
      local.push(localHeader, name, data);
      const centralHeader = new Uint8Array(46); const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, checksum, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
      central.push(centralHeader, name);
      offset += localHeader.length + name.length + data.length;
    }
    const localBytes = concat(local); const centralBytes = concat(central);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralBytes.length, true); ev.setUint32(16, localBytes.length, true); ev.setUint16(20, 0, true);
    return concat([localBytes, centralBytes, end]);
  }
  const api = { createZip, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AdeganScriptZip = api;
})(globalThis);
