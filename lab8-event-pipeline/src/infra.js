'use strict';
const amqp = require('amqplib');
const {
  S3Client, HeadBucketCommand, CreateBucketCommand, PutObjectCommand, GetObjectCommand, HeadObjectCommand
} = require('@aws-sdk/client-s3');
const {BUCKET, QUEUES} = require('./core');

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://minio:9000',
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin'
  }
});

async function retry(label, callback, max = 45, delay = 2000) {
  let last;
  for (let i = 0; i < max; i++) {
    try { return await callback(); }
    catch (e) {
      last = e;
      console.error(`${label} not ready (attempt ${i + 1}/${max}): ${e.message}`);
      if (i < max - 1) await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw last;
}

async function ensureBucket() {
  return retry('MinIO', async () => {
    try { await s3.send(new HeadBucketCommand({Bucket: BUCKET})); }
    catch (e) {
      if (e.$metadata?.httpStatusCode !== 404 && e.name !== 'NotFound' && e.name !== 'NoSuchBucket') throw e;
      try { await s3.send(new CreateBucketCommand({Bucket: BUCKET})); }
      catch (creationError) {
        if (creationError.name !== 'BucketAlreadyOwnedByYou' && creationError.name !== 'BucketAlreadyExists') throw creationError;
      }
    }
  });
}

async function putObject(key, body, contentType) {
  await s3.send(new PutObjectCommand({Bucket:BUCKET, Key:key, Body:body, ContentType: contentType}));
}
async function putJson(key, data) { await putObject(key, JSON.stringify(data, null, 2), 'application/json'); }
async function getObject(key) { return s3.send(new GetObjectCommand({Bucket: BUCKET, Key: key})); }
async function getJson(key) {
  const value = await getObject(key);
  return JSON.parse(await value.Body.transformToString());
}
async function exists(key) {
  try { await s3.send(new HeadObjectCommand({Bucket:BUCKET, Key:key})); return true; }
  catch (e) { if (e.$metadata?.httpStatusCode === 404 || e.name === 'NotFound') return false; throw e; }
}
async function openMq() {
  return retry('RabbitMQ', async () => {
    const connection = await amqp.connect(process.env.AMQP_URL || 'amqp://lab8:lab8demo@rabbitmq:5672');
    connection.on('error', err => console.error('RabbitMQ connection error:', err.message));
    connection.on('close', () => { console.error('RabbitMQ connection lost; restarting'); process.exit(1); });
    const channel = await connection.createConfirmChannel();
    for (const queue of Object.values(QUEUES)) await channel.assertQueue(queue, {durable:true});
    await channel.prefetch(1);
    return {connection, channel};
  });
}
function publish(channel, queue, payload, headers = {}) {
  return new Promise((resolve, reject) => {
    channel.sendToQueue(queue, Buffer.from(JSON.stringify(payload)),
      {persistent:true, contentType:'application/json', headers},
      err => err ? reject(err) : resolve());
  });
}
module.exports = {s3, retry, ensureBucket, putObject, putJson, getObject, getJson, exists, openMq, publish};
