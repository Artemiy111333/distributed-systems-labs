'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {typeFromMagic, jobParts, sanitizedName, statusKey, validJobId, newJobId} = require('../src/core');

test('recognizes PNG', () => assert.equal(typeFromMagic(Buffer.from([137,80,78,71,13,10,26,10,0])), 'image/png'));
test('recognizes JPEG', () => assert.equal(typeFromMagic(Buffer.from([255,216,255,0])), 'image/jpeg'));
test('recognizes MP4', () => assert.equal(typeFromMagic(Buffer.from('0000ftypisom')), 'video/mp4'));
test('rejects unsupported', () => assert.equal(typeFromMagic(Buffer.from('hello world')), null));
test('images produce one job, video produces two', () => {
  assert.deepEqual(jobParts('image/png'), ['thumbnail']);
  assert.deepEqual(jobParts('video/mp4'), ['frame', 'gif']);
});
test('sanitizes filenames', () => assert.equal(sanitizedName('../../evil test.mp4'), 'evil_test.mp4'));
test('checks job id', () => assert.ok(validJobId(newJobId())));
test('status key', () => assert.equal(statusKey('abc'), 'jobs/abc/status.json'));
