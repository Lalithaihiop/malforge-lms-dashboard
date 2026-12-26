const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { validationResult } = require('express-validator');
const Repository = require('../models/Repository');
const RepoFile = require('../models/RepoFile');
const Card = require('../models/Card');
const Profile = require('../models/Profile');
const logAudit = require('../utils/logAudit');
const logger = require('../utils/logger');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const { detectLanguage, slugify } = require('../utils/validators');

function sanitizePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const clean = rawPath.replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
  if (clean.split('/').some(p => p === '..' || p === '.')) return null;
  return clean;
}

const VIDEO_MIME_TYPES = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm',
  '.ogv': 'video/ogg', '.ogg': 'video/ogg', '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo', '.mkv': 'video/x-matroska',
};
const videos = require('../utils/oracleVideo');
const MAX_REPO_VIDEO_BYTES = videos.enabled ? 5 * 1024 ** 3 : 500 * 1024 ** 2;

function isVideoFile(filename) {
  return Boolean(VIDEO_MIME_TYPES[path.extname(filename || '').toLowerCase()]);
}

async function refreshRepoStats(repoId) {
  const stats = await RepoFile.aggregate([
    { $match: { repository: repoId, type: 'file' } },
    { $group: { _id: null, count: { $sum: 1 }, size: { $sum: '$size' } } },
  ]);
  const { count = 0, size = 0 } = stats[0] || {};
  const latest = await RepoFile.findOne({ repository: repoId, type: 'file' })
    .sort({ updatedAt: -1 })
    .select('updatedAt')
    .lean();
  await Repository.findByIdAndUpdate(repoId, {
    fileCount: count,
    totalSize: size,
    lastFileUpdate: latest?.updatedAt || null,
  });
}

function buildTree(files) {
  const root = [];
  const dirs = {};

  const sorted = [...files].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  for (const file of sorted) {
    const parts = file.path.split('/');
    const item = {
      _id: file._id,
      name: file.name,
      path: file.path,
      type: file.type,
      size: file.size,
      language: file.language,
      updatedAt: file.updatedAt,
    };

    if (parts.length === 1) {
      root.push(item);
      if (file.type === 'directory') dirs[file.path] = item;
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      if (dirs[parentPath]) {
        if (!dirs[parentPath].children) dirs[parentPath].children = [];
        dirs[parentPath].children.push(item);
      } else {
        root.push(item);
      }
      if (file.type === 'directory') dirs[file.path] = item;
    }
  }

  return root;
}

exports.listRepos = catchAsync(async (req, res, next) => {
  const query = {};
  if (req.query.courseId && req.query.courseId !== 'all') {
    const courseCards = await Card.find({ courseId: req.query.courseId.toLowerCase() }).select('_id');
    query.card = { $in: courseCards.map((c) => c._id) };
  }

  let repos = await Repository.find(query)
    .populate('card', 'title serialNumber section complexity courseId')
    .populate('createdBy', 'username')
    .sort({ createdAt: -1 })
    .lean();

  if (req.user.role !== 'admin') {
    const profile = await Profile.findOne({ user: req.user._id });
    repos = repos.filter((repo) => {
      if (!repo.card) return false;
      const courseId = (repo.card.courseId || 'windows').toLowerCase();
      return profile && profile.isEnrolledIn(courseId);
    });
  }

  res.json(repos);
});

exports.getRepo = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug })
    .populate('card', 'title serialNumber section complexity courseId')
    .populate('createdBy', 'username')
    .lean();

  if (!repo) return next(new AppError('Repository not found.', 404));

  // Non-admins must be enrolled in the course that this repo's card belongs to
  if (req.user.role !== 'admin') {
    if (!repo.card) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. Repository is not associated with an accessible course card.',
      });
    }
    const profile = await Profile.findOne({ user: req.user._id });
    const courseId = (repo.card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(courseId)) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. You are not enrolled in the course associated with this repository.',
        courseId,
      });
    }
  }

  const files = await RepoFile.find({ repository: repo._id })
    .select('-content')
    .sort({ type: 1, path: 1 })
    .lean();

  const tree = buildTree(files);

  const videoStorage = req.user.role === 'admin' ? (videos.enabled ? 'oci' : 'local') : undefined;
  res.json({ ...repo, tree, videoStorage });
});

exports.createRepo = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const { name, cardId, description } = req.body;

  const card = await Card.findById(cardId);
  if (!card) return next(new AppError('Card not found.', 404));

  const existing = await Repository.findOne({ card: cardId });
  if (existing) {
    return next(new AppError(`This card already has a repository: "${existing.name}"`, 409));
  }

  const slug = req.body.slug || slugify(name);
  if (!slug) {
    return next(new AppError('Please provide a valid name to generate a URL-safe slug.', 400));
  }

  const slugTaken = await Repository.findOne({ slug });
  if (slugTaken) {
    return next(new AppError('This slug is already in use.', 409));
  }

  const repo = await Repository.create({
    name,
    slug,
    description: description || '',
    card: cardId,
    createdBy: req.user._id,
  });

  const readmeContent = `# ${name}\n\n${description || 'Repository for ' + card.title}\n`;
  const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
  await fs.mkdir(repoDir, { recursive: true });
  const filePathOnDisk = path.join(repoDir, 'README.md');
  await fs.writeFile(filePathOnDisk, readmeContent, 'utf8');

  await RepoFile.create({
    repository: repo._id,
    path: 'README.md',
    name: 'README.md',
    type: 'file',
    storageType: 'local',
    storagePath: filePathOnDisk,
    size: Buffer.byteLength(readmeContent, 'utf8'),
    language: 'markdown',
    lastModifiedBy: req.user._id,
  });

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_CREATED',
    req,
    actor: req.user,
    target: repo.slug,
    details: `Created repository "${name}" for card ${card.serialNumber}`,
  });

  const populated = await Repository.findById(repo._id)
    .populate('card', 'title serialNumber section')
    .populate('createdBy', 'username')
    .lean();

  res.status(201).json(populated);
});

exports.updateRepo = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const updateFields = {};
  if (req.body.name !== undefined) updateFields.name = req.body.name;
  if (req.body.description !== undefined) updateFields.description = req.body.description;

  const repo = await Repository.findOneAndUpdate(
    { slug: req.params.slug },
    updateFields,
    { new: true, runValidators: true }
  )
    .populate('card', 'title serialNumber section')
    .populate('createdBy', 'username');

  if (!repo) return next(new AppError('Repository not found.', 404));

  await logAudit({
    action: 'REPO_UPDATED',
    req,
    actor: req.user,
    target: repo.slug,
    details: `Updated repository metadata`,
  });

  res.json(repo);
});

exports.deleteRepo = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  await videos.removeRepository(repo._id);
  const deleted = await RepoFile.deleteMany({ repository: repo._id });
  await Repository.findByIdAndDelete(repo._id);

  const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
  try {
    await fs.rm(repoDir, { recursive: true, force: true });
  } catch (e) {
    logger.error({ err: e.message }, `Failed to delete local repo directory: ${repoDir}`);
  }

  await logAudit({
    action: 'REPO_DELETED',
    req,
    actor: req.user,
    target: repo.slug,
    details: `Deleted repository "${repo.name}" with ${deleted.deletedCount} files`,
  });

  res.json({ message: 'Repository and all files deleted.' });
});

exports.getFileContent = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug }).populate('card', 'courseId').lean();
  if (!repo) return next(new AppError('Repository not found.', 404));

  if (req.user.role !== 'admin') {
    if (!repo.card) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. Repository is not associated with an accessible course card.',
      });
    }
    const profile = await Profile.findOne({ user: req.user._id });
    const courseId = (repo.card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(courseId)) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. You are not enrolled in the course associated with this repository.',
        courseId,
      });
    }
  }

  const filePath = req.params[0];
  if (!filePath) return next(new AppError('File path is required.', 400));

  const file = await RepoFile.findOne({
    repository: repo._id,
    path: filePath,
    type: 'file',
  }).lean();

  if (!file) return next(new AppError('File not found.', 404));

  if (isVideoFile(file.name)) {
    file.content = '';
    file.isVideo = true;
    file.mediaUrl = `/api/repos/${encodeURIComponent(req.params.slug)}/media/${filePath.split('/').map(encodeURIComponent).join('/')}`;
  } else if (file.storageType === 'local' && file.storagePath) {
    try {
      file.content = await fs.readFile(file.storagePath, 'utf8');
    } catch (e) {
      file.content = '';
    }
  } else {
    file.content = file.content || '';
  }

  delete file.storagePath;
  res.json(file);
});

exports.getFileMedia = catchAsync(async (req, res, next) => {
  const repo = await Repository.findOne({ slug: req.params.slug }).populate('card', 'courseId').lean();
  if (!repo) return next(new AppError('Repository not found.', 404));

  if (req.user.role !== 'admin') {
    if (!repo.card) return next(new AppError('Access denied.', 403));
    const profile = await Profile.findOne({ user: req.user._id });
    const courseId = (repo.card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(courseId)) return next(new AppError('Access denied.', 403));
  }

  const filePath = sanitizePath(req.params[0]);
  if (!filePath) return next(new AppError('Invalid video path.', 400));
  const file = await RepoFile.findOne({ repository: repo._id, path: filePath, type: 'file' }).lean();
  if (!file || !isVideoFile(file.name) || !file.storagePath) return next(new AppError('Video not found.', 404));

  res.setHeader('Content-Type', VIDEO_MIME_TYPES[path.extname(file.name).toLowerCase()]);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (file.storageType === 'oci') return videos.stream(req, res, file);
  return res.sendFile(path.resolve(file.storagePath));
});

exports.uploadVideo = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));
  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const cleanPath = sanitizePath(req.params[0]);
  if (!cleanPath || !isVideoFile(cleanPath)) {
    return next(new AppError('Choose a supported video file (MP4, WebM, OGG, MOV, AVI, or MKV).', 400));
  }
  const length = Number(req.headers['content-length']);
  if (length === 0) return next(new AppError('The selected video is empty.', 400));
  if (length > MAX_REPO_VIDEO_BYTES) return next(new AppError('Video exceeds the ' + (videos.enabled ? '5 GiB' : '500 MiB') + ' limit.', 413));
  const name = path.posix.basename(cleanPath);
  const existing = await RepoFile.findOne({ repository: repo._id, path: cleanPath });
  if (existing?.type === 'directory') return next(new AppError('A folder already exists at this path.', 409));

  const parts = cleanPath.split('/');
  for (let index = 1; index < parts.length; index++) {
    const dirPath = parts.slice(0, index).join('/');
    const parent = await RepoFile.findOne({ repository: repo._id, path: dirPath });
    if (parent?.type === 'file') return next(new AppError(`A file blocks this folder path: ${dirPath}`, 409));
    if (!parent) {
      await RepoFile.create({ repository: repo._id, path: dirPath, name: parts[index - 1], type: 'directory', storageType: 'local', storagePath: '', size: 0, language: '', lastModifiedBy: req.user._id });
    }
  }

  const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
  if (!videos.enabled) await fs.mkdir(repoDir, { recursive: true });
  const id = crypto.randomUUID();
  const storagePath = videos.enabled ? 'repos/' + repo._id + '/' + id : path.join(repoDir, id + '_' + name);
  let bytes = 0;
  const sizeGuard = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      if (bytes > MAX_REPO_VIDEO_BYTES) return callback(new Error('Video too large'));
      callback(null, chunk);
    },
  });

  try {
    if (videos.enabled) await videos.upload(req, sizeGuard, storagePath, VIDEO_MIME_TYPES[path.extname(name).toLowerCase()]);
    else await pipeline(req, sizeGuard, fsSync.createWriteStream(storagePath, { flags: 'wx' }));
    if (!bytes) throw new Error('Empty video');
  } catch (error) {
    await videos.cleanup({ storageType: videos.enabled ? 'oci' : 'local', storagePath });
    logger.warn({ error: error.name }, 'Video upload failed');
    if (!bytes) return next(new AppError('The selected video is empty.', 400));
    if (bytes > MAX_REPO_VIDEO_BYTES) return next(new AppError('Video exceeds the upload limit.', 413));
    return next(new AppError(videos.enabled
      ? 'Oracle storage could not complete the upload. Please retry this video.'
      : 'Video upload failed.', 503));
  }
  const previous = existing?.toObject();
  const file = existing || new RepoFile({ repository: repo._id, path: cleanPath, type: 'file' });
  file.name = name;
  file.storageType = videos.enabled ? 'oci' : 'local';
  file.storagePath = storagePath;
  file.size = bytes;
  file.language = detectLanguage(name);
  file.lastModifiedBy = req.user._id;
  try {
    await file.save();
  } catch (error) {
    await videos.cleanup(file);
    throw error;
  }
  await videos.cleanup(previous);

  await refreshRepoStats(repo._id);
  await logAudit({ action: 'REPO_FILE_CREATED', req, actor: req.user, target: `${repo.slug}/${cleanPath}`, details: `Uploaded video: ${cleanPath} (${bytes} bytes)` });
  return res.status(existing ? 200 : 201).json({ message: 'Video uploaded.', file: { name, path: cleanPath, size: bytes, language: file.language, storageType: file.storageType } });
});

exports.getDirectoryListing = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug }).populate('card', 'courseId').lean();
  if (!repo) return next(new AppError('Repository not found.', 404));

  if (req.user.role !== 'admin') {
    if (!repo.card) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. Repository is not associated with an accessible course card.',
      });
    }
    const profile = await Profile.findOne({ user: req.user._id });
    const courseId = (repo.card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(courseId)) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: 'Access denied. You are not enrolled in the course associated with this repository.',
        courseId,
      });
    }
  }

  const dirPath = req.query.path || '';

  let fileQuery;
  if (!dirPath) {
    fileQuery = { repository: repo._id };
  } else {
    fileQuery = {
      repository: repo._id,
      path: { $regex: `^${dirPath.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}/[^/]+$` },
    };
  }

  const files = await RepoFile.find(fileQuery)
    .select('-content')
    .sort({ type: 1, name: 1 })
    .lean();

  res.json(files);
});

exports.createFileOrDirectory = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const { path: filePath, type, content } = req.body;
  const cleanPath = sanitizePath(filePath);
  if (!cleanPath) return next(new AppError('Invalid or forbidden path.', 400));

  const exists = await RepoFile.findOne({ repository: repo._id, path: cleanPath });
  if (exists) {
    return next(new AppError(`Path "${cleanPath}" already exists.`, 409));
  }

  const parts = cleanPath.split('/');
  const name = parts[parts.length - 1];

  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const dirPath = parts.slice(0, i).join('/');
      const dirName = parts[i - 1];
      const existingNode = await RepoFile.findOne({ repository: repo._id, path: dirPath });

      if (existingNode && existingNode.type === 'file') {
        return next(new AppError(`Cannot auto-create folder. Parent path "${dirPath}" conflicts with an existing file.`, 409));
      }

      if (!existingNode) {
        await RepoFile.create({
          repository: repo._id,
          path: dirPath,
          name: dirName,
          type: 'directory',
          storageType: 'local',
          storagePath: '',
          size: 0,
          language: '',
          lastModifiedBy: req.user._id,
        });
      }
    }
  }

  const fileContent = type === 'file' ? (content || '') : '';
  const lang = type === 'file' ? detectLanguage(name) : '';
  let storagePath = '';

  if (type === 'file') {
    const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
    await fs.mkdir(repoDir, { recursive: true });
    storagePath = path.join(repoDir, `${Date.now()}_${name}`);
    await fs.writeFile(storagePath, fileContent, 'utf8');
  }

  const file = await RepoFile.create({
    repository: repo._id,
    path: cleanPath,
    name,
    type,
    storageType: 'local',
    storagePath,
    size: Buffer.byteLength(fileContent, 'utf8'),
    language: lang,
    lastModifiedBy: req.user._id,
  });

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_FILE_CREATED',
    req,
    actor: req.user,
    target: `${repo.slug}/${cleanPath}`,
    details: `Created ${type}: ${cleanPath}`,
  });

  res.status(201).json(file);
});

exports.updateFileContent = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const { path: filePath, content } = req.body;
  const cleanPath = sanitizePath(filePath);
  if (!cleanPath) return next(new AppError('Invalid path.', 400));

  const file = await RepoFile.findOne({ repository: repo._id, path: cleanPath, type: 'file' });
  if (!file) return next(new AppError('File not found.', 404));

  if (file.storageType === 'oci' || isVideoFile(file.name)) return next(new AppError('Use video upload for videos.', 400));
  if (!file.storagePath) {
    const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
    await fs.mkdir(repoDir, { recursive: true });
    file.storagePath = path.join(repoDir, `${Date.now()}_${file.name}`);
    file.storageType = 'local';
  }

  await fs.writeFile(file.storagePath, content, 'utf8');

  file.size = Buffer.byteLength(content, 'utf8');
  file.lastModifiedBy = req.user._id;
  await file.save();

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_FILE_UPDATED',
    req,
    actor: req.user,
    target: `${repo.slug}/${cleanPath}`,
    details: `Updated file: ${cleanPath} (${file.size} bytes)`,
  });

  res.json(file);
});

exports.deleteFileOrDirectory = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const { path: filePath } = req.body;
  const cleanPath = sanitizePath(filePath);
  if (!cleanPath) return next(new AppError('Invalid path.', 400));
  const file = await RepoFile.findOne({
    repository: repo._id,
    path: cleanPath,
  });

  if (!file) return next(new AppError('File not found.', 404));

  if (file.type === 'file') {
    await videos.remove(file);
    await file.deleteOne();
  }

  if (file.type === 'directory') {
    const escapedPath = cleanPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const children = await RepoFile.find({ repository: repo._id, path: { $regex: `^${escapedPath}/` } });

    for (const child of children) {
      if (child.type === 'file' && child.storagePath) {
        await videos.remove(child);
      }
    }

    await RepoFile.deleteMany({
      repository: repo._id,
      path: { $regex: `^${escapedPath}/` },
    });
    await file.deleteOne();
  }

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_FILE_DELETED',
    req,
    actor: req.user,
    target: `${repo.slug}/${cleanPath}`,
    details: `Deleted ${file.type}: ${cleanPath}`,
  });

  res.json({ message: `${file.type === 'directory' ? 'Directory' : 'File'} deleted.` });
});

exports.renameFileOrDirectory = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const oldPath = sanitizePath(req.body.oldPath);
  const newPath = sanitizePath(req.body.newPath);
  if (!oldPath || !newPath) return next(new AppError('Invalid paths provided.', 400));

  const targetExists = await RepoFile.findOne({ repository: repo._id, path: newPath });
  if (targetExists) return next(new AppError(`Target path "${newPath}" already exists.`, 409));

  const node = await RepoFile.findOne({ repository: repo._id, path: oldPath });
  if (!node) return next(new AppError('Original file not found.', 404));

  const newName = newPath.split('/').pop();

  if (node.type === 'file') {
    if (isVideoFile(node.name) !== isVideoFile(newName)) return next(new AppError('Cannot change video type by renaming.', 400));
    node.path = newPath;
    node.name = newName;
    node.language = detectLanguage(newName);
    node.lastModifiedBy = req.user._id;
    await node.save();
  } else {
    const escapedOld = oldPath.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');

    const children = await RepoFile.find({
      repository: repo._id,
      path: { $regex: `^${escapedOld}/` }
    });

    node.path = newPath;
    node.name = newName;
    node.lastModifiedBy = req.user._id;
    await node.save();

    for (const child of children) {
      const updatedPath = child.path.replace(new RegExp(`^${escapedOld}`), newPath);
      child.path = updatedPath;
      child.lastModifiedBy = req.user._id;
      await child.save();
    }
  }

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_FILE_RENAMED',
    req,
    actor: req.user,
    target: `${repo.slug}/${newPath}`,
    details: `Renamed ${oldPath} to ${newPath}`,
  });

  res.json({ message: 'Successfully renamed.' });
});

exports.batchUploadFiles = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new AppError(errors.array()[0].msg, 400));

  const repo = await Repository.findOne({ slug: req.params.slug });
  if (!repo) return next(new AppError('Repository not found.', 404));

  const { files } = req.body;
  const results = { created: 0, skipped: 0, errors: [] };

  const dirPaths = new Set();

  for (const file of files) {
    const cleanPath = sanitizePath(file.path);
    if (!cleanPath) continue;
    const parts = cleanPath.split('/');

    for (let i = 1; i < parts.length; i++) {
      dirPaths.add(parts.slice(0, i).join('/'));
    }
  }

  const allPaths = new Set([...dirPaths, ...files.map(f => sanitizePath(f.path)).filter(Boolean)]);
  const existingCollision = await RepoFile.find({
    repository: repo._id,
    path: { $in: Array.from(allPaths) }
  }).lean();

  for (const dirPath of dirPaths) {
    const mismatch = existingCollision.find(e => e.path === dirPath && e.type === 'file');
    if (mismatch) return next(new AppError(`Batch upload aborted: folder "${dirPath}" conflicts with existing file.`, 409));
  }

  for (const file of files) {
    const cleanPath = sanitizePath(file.path);
    if (!cleanPath) continue;
    const mismatch = existingCollision.find(e => e.path === cleanPath && e.type === 'directory');
    if (mismatch) return next(new AppError(`Batch upload aborted: file "${cleanPath}" conflicts with existing folder.`, 409));
  }

  for (const dirPath of dirPaths) {
    const dirName = dirPath.split('/').pop();
    const exists = existingCollision.find(e => e.path === dirPath);
    if (!exists) {
      await RepoFile.create({
        repository: repo._id,
        path: dirPath,
        name: dirName,
        type: 'directory',
        storageType: 'local',
        storagePath: '',
        size: 0,
        language: '',
        lastModifiedBy: req.user._id,
      });
    }
  }

  for (const file of files) {
    const cleanPath = sanitizePath(file.path);
    if (!cleanPath) continue;
    const name = cleanPath.split('/').pop();
    const content = file.content || '';

    try {
      let node = await RepoFile.findOne({ repository: repo._id, path: cleanPath });
      if (node?.storageType === 'oci' || isVideoFile(name)) return next(new AppError('Use video upload for videos.', 400));
      let storagePath = node ? node.storagePath : '';

      if (!storagePath) {
        const repoDir = path.join(__dirname, '..', 'uploads', 'repos', repo._id.toString());
        await fs.mkdir(repoDir, { recursive: true });
        storagePath = path.join(repoDir, `${Date.now()}_${name}`);
      }
      await fs.writeFile(storagePath, content, 'utf8');

      if (node) {
        node.storageType = 'local';
        node.storagePath = storagePath;
        node.size = Buffer.byteLength(content, 'utf8');
        node.language = detectLanguage(name);
        node.lastModifiedBy = req.user._id;
        await node.save();
      } else {
        await RepoFile.create({
          repository: repo._id,
          path: cleanPath,
          name,
          type: 'file',
          storageType: 'local',
          storagePath,
          size: Buffer.byteLength(content, 'utf8'),
          language: detectLanguage(name),
          lastModifiedBy: req.user._id,
        });
      }
      results.created++;
    } catch (fileErr) {
      results.errors.push({ path: cleanPath, error: fileErr.message });
      results.skipped++;
    }
  }

  await refreshRepoStats(repo._id);

  await logAudit({
    action: 'REPO_BATCH_UPLOAD',
    req,
    actor: req.user,
    target: repo.slug,
    details: `Batch upload: ${results.created} created, ${results.skipped} skipped`,
  });

  res.json(results);
});
