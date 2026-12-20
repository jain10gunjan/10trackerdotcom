import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeaderboardQuery, snapshotArea } from './leaderboardQuery.js';

test('defaults to practice overall correct board', () => {
  const parsed = parseLeaderboardQuery(new URLSearchParams());
  assert.equal(parsed.board, 'practice');
  assert.equal(parsed.exam, 'overall');
  assert.equal(parsed.sort, 'correct');
  assert.equal(parsed.page, 1);
  assert.equal(parsed.pageSize, 25);
  assert.equal(parsed.offset, 0);
  assert.equal(snapshotArea(parsed.exam), '_overall');
});

test('accepts exam, sort, and page filters', () => {
  const parsed = parseLeaderboardQuery(
    new URLSearchParams('exam=gate-cse&sort=accuracy&page=3&pageSize=20')
  );
  assert.equal(parsed.exam, 'gate-cse');
  assert.equal(parsed.sort, 'accuracy');
  assert.equal(parsed.page, 3);
  assert.equal(parsed.offset, 40);
});

test('accepts mock score boards', () => {
  const parsed = parseLeaderboardQuery(new URLSearchParams('board=mocks&exam=upsc-prelims'));
  assert.equal(parsed.board, 'mocks');
  assert.equal(parsed.sort, 'score');
  assert.equal(parsed.exam, 'upsc-prelims');
});

test('rejects bad exam, board, and sort values', () => {
  assert.equal(parseLeaderboardQuery(new URLSearchParams('exam=GATE CSE')).error, 'Invalid exam');
  assert.equal(parseLeaderboardQuery(new URLSearchParams('board=coding')).error, 'Invalid board');
  assert.equal(parseLeaderboardQuery(new URLSearchParams('sort=score')).error, 'Invalid sort');
  assert.equal(
    parseLeaderboardQuery(new URLSearchParams('board=mocks&sort=correct')).error,
    'Invalid sort'
  );
});

test('clamps page size', () => {
  assert.equal(parseLeaderboardQuery(new URLSearchParams('pageSize=999')).pageSize, 50);
  assert.equal(parseLeaderboardQuery(new URLSearchParams('pageSize=0')).pageSize, 1);
});
