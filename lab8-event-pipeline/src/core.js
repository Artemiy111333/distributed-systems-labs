'use strict';
const crypto = require('node:crypto');
const path = require('node:path');

const BUCKET = process.env.S3_BUCKET || 'pipeline-media';
const QUEUES = Object.freeze({
  thumbnail: 'jobs.thumbnail',
  frame: 'jobs.frame',
  gif: 'jobs.gif',
  join: 'events.join',
  notify: 'events.notify',
  failed: 'jobs.failed'
});

function typeFromMagic(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'video/mp4';
  return null;
}

function jobParts(mime) {
  if (mime.startsWith('image/')) return ['thumbnail'];
  if (mime === 'video/mp4') return ['frame', 'gif'];
  return [];
}

function sanitizedName(name) {
  return path.basename(name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'upload';
}

function statusKey(id) { return `jobs/${id}/status.json`; }
function mailKey(id) { return `jobs/${id}/notification.json`; }
function newJobId() { return crypto.randomUUID(); }
function validJobId(id) { return /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id); }

module.exports = {BUCKET, QUEUES, typeFromMagic, jobParts, sanitizedName, statusKey, mailKey, newJobId, validJobId};
