const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable, PassThrough } = require('node:stream');
const { S3Client } = require('@aws-sdk/client-s3');
Object.assign(process.env, {
  REPO_VIDEO_STORAGE: 'oci', OCI_REGION: 'us-ashburn-1', OCI_NAMESPACE: 'example',
  OCI_BUCKET: 'test', OCI_ACCESS_KEY_ID: 'dummy', OCI_SECRET_ACCESS_KEY: 'dummy',
});
const videos = require('./utils/oracleVideo');

test('multipart upload, partial playback, invalid range and deletion', async t => {
  const commands = [];
  t.mock.method(S3Client.prototype, 'send', async command => {
    commands.push(command.constructor.name);
    assert.equal(command.input.Key, 'repos/test');
    if (command.constructor.name === 'GetObjectCommand') {
      assert.equal(command.input.Range, 'bytes=2-4');
      return { Body: Readable.from([Buffer.from('abc')]), ContentLength: 3, ContentRange: 'bytes 2-4/10' };
    }
    return { UploadId: 'test', ETag: 'etag' };
  });
  const file = { storageType: 'oci', storagePath: 'repos/test', size: 10 };
  await videos.upload(Readable.from([Buffer.alloc(17 * 1024 ** 2)]), new PassThrough(), file.storagePath, 'video/mp4');
  assert.equal(commands.filter(c => c === 'UploadPartCommand').length, 2);
  assert.equal(commands.at(-1), 'CompleteMultipartUploadCommand');
  const res = Object.assign(new PassThrough(), {
    set(k, v) { this[k] = v; return this; },
    status(n) { this.code = n; return this; },
  });
  let data = '';
  res.on('data', chunk => { data += chunk; });
  await videos.stream({ headers: { range: 'bytes=2-4' } }, res, file);
  assert.equal(data, 'abc');
  assert.equal(res.code, 206);
  assert.equal(res['Content-Range'], 'bytes 2-4/10');
  const invalid = { status: res.status, set: res.set, end() {} };
  await videos.stream({ headers: { range: 'invalid' } }, invalid, file);
  assert.equal(invalid.code, 416);
  await videos.remove(file);
  assert.equal(commands.at(-1), 'DeleteObjectCommand');
});
