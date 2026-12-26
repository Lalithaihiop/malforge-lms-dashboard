require('dotenv').config();
const { randomUUID } = require('node:crypto');
const { Readable, PassThrough } = require('node:stream');
const assert = require('node:assert/strict');
const videos = require('./utils/oracleVideo');

async function check() {
  if (!videos.enabled) throw new Error('Set REPO_VIDEO_STORAGE=oci first');
  const file = { storageType: 'oci', storagePath: 'repos/check/' + randomUUID(), size: 6 };
  await videos.upload(Readable.from([Buffer.from('abcdef')]), new PassThrough(), file.storagePath, 'application/octet-stream');
  try {
    const res = Object.assign(new PassThrough(), {
      set() { return this; },
      status(code) { this.code = code; return this; },
    });
    let result = '';
    res.on('data', chunk => { result += chunk; });
    await videos.stream({ method: 'GET', headers: { range: 'bytes=1-3' } }, res, file);
    assert.equal(res.code, 206);
    assert.equal(result, 'bcd');
  } finally {
    await videos.remove(file);
  }
  console.log('Oracle upload, ranged read and delete succeeded.');
}
check().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });
