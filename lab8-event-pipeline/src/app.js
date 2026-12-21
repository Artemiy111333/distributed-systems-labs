'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pipeline} = require('node:stream/promises');
const {promisify} = require('node:util');
const {execFile} = require('node:child_process');
const express = require('express');
const multer = require('multer');
const nodemailer = require('nodemailer');
const {BUCKET, QUEUES, typeFromMagic, jobParts, sanitizedName, statusKey, mailKey, newJobId, validJobId} = require('./core');
const {ensureBucket, putObject, putJson, getObject, getJson, exists, openMq, publish} = require('./infra');
const run = promisify(execFile);
const role = process.env.ROLE || 'prepare';

const safeError = err => (err && err.message) ? err.message.slice(0, 400) : String(err);
const log = (...args) => console.log(`[${role}]`, ...args);

async function startPrepare() {
  await ensureBucket();
  const {channel} = await openMq();
  const app = express();
  const upload = multer({storage:multer.memoryStorage(), limits:{fileSize:25 * 1024 * 1024, files:1}});
  app.get('/healthz', (_, res) => res.json({status:'ok', role}));
  app.post('/prepare', upload.single('file'), async (req, res) => {
    const email = String(req.body.email || '').trim();
    if (!req.file) return res.status(400).json({error:'multipart field "file" is required'});
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:'valid email is required'});
    const mime = typeFromMagic(req.file.buffer);
    const parts = mime ? jobParts(mime) : [];
    if (!parts.length) return res.status(415).json({error:'Supported: PNG, JPEG, GIF, WebP, MP4'});
    const jobId = newJobId();
    const filename = sanitizedName(req.file.originalname);
    const originalKey = `original/${jobId}/${filename}`;
    const state = {jobId, email, filename, mime, originalKey, expected:parts,
      completed:[], artifacts:{}, state:'queued', createdAt:new Date().toISOString()};
    try {
      await putObject(originalKey, req.file.buffer, mime);
      await putJson(statusKey(jobId), state);
      await publish(channel, QUEUES.join, {kind:'submitted', jobId});
      for (const part of parts) await publish(channel, QUEUES[part], {jobId, part, originalKey, mime, filename});
      log('job accepted', jobId, mime, parts);
      return res.status(202).json({jobId, mime, expected:parts, status:`/status/${jobId}`});
    } catch(e) {
      console.error(e);
      return res.status(503).json({error:'Failed to submit job', detail:safeError(e)});
    }
  });
  app.get('/status/:jobId', async (req,res) => {
    if (!validJobId(req.params.jobId)) return res.status(400).json({error:'Invalid job id'});
    try {
      const state = await getJson(statusKey(req.params.jobId));
      let notification = null;
      if (await exists(mailKey(req.params.jobId))) notification = await getJson(mailKey(req.params.jobId));
      return res.json({...state, notification});
    } catch(e) {
      if (e.$metadata?.httpStatusCode === 404 || e.name === 'NoSuchKey') return res.status(404).json({error:'Job not found'});
      return res.status(503).json({error:safeError(e)});
    }
  });
  app.use((err, _req, res, _next) => {
    console.error(err);
    return res.status(err instanceof multer.MulterError ? 413 : 500).json({error:safeError(err)});
  });
  app.listen(8080, '0.0.0.0', () => log('HTTP API listening on :8080'));
}

function ffmpegArgs(part, input, output) {
  const prefix = ['-hide_banner', '-loglevel', 'error', '-y', '-i', input];
  if (part === 'thumbnail') return [...prefix, '-frames:v','1','-vf','scale=320:-2:force_original_aspect_ratio=decrease', '-q:v','4', output];
  if (part === 'frame') return [...prefix, '-frames:v','1','-vf','scale=640:-2:force_original_aspect_ratio=decrease', output];
  if (part === 'gif') return [...prefix, '-t','2','-vf','fps=5,scale=320:-2:flags=lanczos', '-loop','0',output];
  throw new Error(`Unknown part: ${part}`);
}

async function processMedia(job) {
  const temp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lab8-'));
  const suffix = job.mime === 'video/mp4' ? '.mp4' : '.input';
  const input = path.join(temp, 'input' + suffix);
  const ext = {thumbnail:'jpg', frame:'png', gif:'gif'}[role];
  const mime = {thumbnail:'image/jpeg', frame:'image/png', gif:'image/gif'}[role];
  const output = path.join(temp, `output.${ext}`);
  try {
    const result = await getObject(job.originalKey);
    await pipeline(result.Body, fs.createWriteStream(input));
    await run('ffmpeg', ffmpegArgs(role, input, output), {timeout:120000, maxBuffer:2 * 1024 * 1024});
    const content = await fs.promises.readFile(output);
    if (!content.length) throw new Error('FFmpeg produced an empty file');
    const key = `results/${job.jobId}/${role}.${ext}`;
    await putObject(key, content, mime);
    return {key, bytes:content.length, mime};
  } finally {
    await fs.promises.rm(temp, {recursive:true, force:true});
  }
}

async function startWorker() {
  await ensureBucket();
  const {channel} = await openMq();
  const queue = QUEUES[role];
  await channel.consume(queue, async msg => {
    if (!msg) return;
    let job;
    try {
      job = JSON.parse(msg.content.toString());
      const result = await processMedia(job);
      await publish(channel, QUEUES.join, {kind:'artifact.ready', jobId:job.jobId, part:role, ...result});
      log('artifact saved', job.jobId, result.key, result.bytes);
      channel.ack(msg);
    } catch (e) {
      const count = Number(msg.properties.headers?.attempt || 0);
      console.error(`[${role}] job failed at attempt ${count+1}:`, safeError(e));
      try {
        if (count < 2) await publish(channel, queue, job || {invalid:true}, {attempt:count+1});
        else {
          await publish(channel, QUEUES.failed, {jobId:job?.jobId, role, error:safeError(e)});
          if (job?.jobId) await publish(channel, QUEUES.join, {kind:'artifact.failed', jobId:job.jobId, part:role, error:safeError(e)});
        }
        channel.ack(msg);
      } catch (other) {
        console.error('Error forwarding failed task:', safeError(other));
        channel.nack(msg, false, true);
      }
    }
  }, {noAck:false});
  log('consuming', queue);
}

async function startJoin() {
  await ensureBucket();
  const {channel} = await openMq();
  await channel.consume(QUEUES.join, async msg => {
    if (!msg) return;
    try {
      const event = JSON.parse(msg.content.toString());
      const state = await getJson(statusKey(event.jobId));
      if (event.kind === 'artifact.ready') {
        if (!state.completed.includes(event.part)) state.completed.push(event.part);
        state.artifacts[event.part] = {key:event.key, bytes:event.bytes, mime:event.mime};
      }
      if (event.kind === 'artifact.failed') {
        state.state = 'failed';
        state.error = `${event.part}: ${event.error}`;
      }
      if (state.state !== 'failed' && state.expected.every(part => state.completed.includes(part))) {
        state.state = 'completed';
        state.completedAt = state.completedAt || new Date().toISOString();
        await putJson(statusKey(event.jobId), state);
        if (!state.notificationQueued) {
          await publish(channel, QUEUES.notify, {jobId:state.jobId, email:state.email, artifacts:state.artifacts});
          state.notificationQueued = true;
          log('job complete', state.jobId, Object.keys(state.artifacts));
        }
      } else if (state.state !== 'failed') state.state = 'processing';
      await putJson(statusKey(event.jobId), state);
      channel.ack(msg);
    } catch (e) {
      console.error('Join error:', safeError(e));
      channel.nack(msg, false, true);
    }
  }, {noAck:false});
  log('waiting for completion events');
}

async function startNotify() {
  await ensureBucket();
  const {channel} = await openMq();
  const transport = nodemailer.createTransport({
    host:process.env.SMTP_HOST || 'mailpit', port:Number(process.env.SMTP_PORT || 1025), secure:false
  });
  await channel.consume(QUEUES.notify, async msg => {
    if (!msg) return;
    try {
      const event = JSON.parse(msg.content.toString());
      if (await exists(mailKey(event.jobId))) {
        log('notification already sent', event.jobId);
        return channel.ack(msg);
      }
      const artifacts = Object.entries(event.artifacts).map(([name, item]) => `- ${name}: s3://${BUCKET}/${item.key}`).join('\n');
      const result = await transport.sendMail({
        from:'lab8@example.test', to:event.email,
        subject:`Lab 8: processing completed (${event.jobId})`,
        text:`Your file has been processed.\nJob: ${event.jobId}\n\nArtifacts:\n${artifacts}\n`
      });
      await putJson(mailKey(event.jobId), {status:'sent', to:event.email, messageId:result.messageId, sentAt:new Date().toISOString()});
      log('email delivered to SMTP', event.email, event.jobId);
      channel.ack(msg);
    } catch(e) {
      console.error('SMTP error:', safeError(e));
      channel.nack(msg, false, true);
    }
  }, {noAck:false});
  log('waiting for final notifications');
}

const handlers = {
  prepare:startPrepare, thumbnail:startWorker, frame:startWorker, gif:startWorker,
  join:startJoin, notify:startNotify
};
if (!handlers[role]) {
  console.error(`Unknown ROLE=${role}`);
  process.exit(2);
}
handlers[role]().catch(err => {console.error(err); process.exit(1);});
