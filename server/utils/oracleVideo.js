const { S3Client, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { pipeline } = require('node:stream/promises');
const fs = require('node:fs/promises');
const logger = require('./logger');
const tls = require('node:tls');
const https = require('node:https');

const enabled = process.env.REPO_VIDEO_STORAGE === 'oci';
let client;
function storage() {
  if (client) return client;
  const { OCI_REGION: region, OCI_NAMESPACE: namespace, OCI_BUCKET,
    OCI_ACCESS_KEY_ID: accessKeyId, OCI_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!/^[a-z0-9-]+$/.test(region || '') || !/^[a-z0-9-]+$/.test(namespace || '') ||
      !OCI_BUCKET || !accessKeyId || !secretAccessKey) throw new Error('Incomplete OCI video configuration');
  client = new S3Client({
    maxAttempts: 5,
    ...(process.platform === 'win32' && tls.getCACertificates && {
      requestHandler: { httpsAgent: new https.Agent({
        keepAlive: true,
        ca: [...tls.getCACertificates('default'), ...tls.getCACertificates('system')],
      }) },
    }),
    region, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true,
    endpoint: 'https://' + namespace + '.compat.objectstorage.' + region + '.oci.customer-oci.com',
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
  });
  // OCI may briefly fail to locate a newly created key. Let the SDK
  // re-sign replayable requests within its normal bounded retry loop.
  client.middlewareStack.addRelativeTo(next => async args => {
    try {
      return await next(args);
    } catch (error) {
      if (error.name === 'SignatureDoesNotMatch' &&
          error.message.includes('secret key required to complete authentication could not be found')) {
        error.$retryable = { throttling: true };
      }
      throw error;
    }
  }, { name: 'ociKeyLookupRetry', relation: 'after', toMiddleware: 'retryMiddleware' });
  return client;
}
if (enabled) storage();
const object = Key => ({ Bucket: process.env.OCI_BUCKET, Key });

async function upload(req, guard, key, mime) {
  const transfer = new Upload({
    client: storage(), queueSize: 2, partSize: 16 * 1024 * 1024,
    params: { ...object(key), Body: guard, ContentType: mime },
  });
  try {
    await Promise.all([transfer.done(), pipeline(req, guard)]);
  } catch (error) {
    guard.destroy();
    throw error;
  }
}

async function stream(req, res, file) {
  const params = object(file.storagePath);
  const invalid = () => res.status(416).set('Content-Range', 'bytes */' + file.size).end();
  if (req.headers.range) {
    if (!/^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range)) return invalid();
    params.Range = req.headers.range;
  }
  const Command = req.method === 'HEAD' ? HeadObjectCommand : GetObjectCommand;
  try {
    const result = await storage().send(new Command(params));
    res.set('Content-Length', String(result.ContentLength));
    if (result.ContentRange) res.status(206).set('Content-Range', result.ContentRange);
    if (!result.Body) return res.end();
    await pipeline(result.Body, res);
  } catch (error) {
    if (res.destroyed) return;
    if (error.$metadata?.httpStatusCode === 416) return invalid();
    if (error.$metadata?.httpStatusCode === 404) return res.status(404).end();
    throw error;
  }
}

async function remove(file) {
  if (!file?.storagePath) return;
  if (file.storageType === 'oci') {
    await storage().send(new DeleteObjectCommand(object(file.storagePath)));
  } else if (file.storageType === 'local') {
    await fs.rm(file.storagePath, { force: true });
  }
}
async function cleanup(file) {
  try { await remove(file); }
  catch (err) { logger.warn({ key: file.storagePath, error: err.name }, 'Video cleanup failed'); }
}
async function removeRepository(repository) {
  const RepoFile = require('../models/RepoFile');
  for await (const file of RepoFile.find({ repository, storageType: 'oci' }).cursor()) {
    await remove(file);
  }
}
module.exports = { enabled, upload, stream, remove, cleanup, removeRepository };
