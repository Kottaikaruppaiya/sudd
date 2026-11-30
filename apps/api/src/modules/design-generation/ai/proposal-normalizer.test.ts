import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalizeRoomType,
  extractJsonString,
  parseAndNormalizeAiProposals,
} from './proposal-normalizer.ts';

test('canonicalizeRoomType maps architectural aliases and casing onto canonical RoomType enum', () => {
  assert.equal(canonicalizeRoomType('living_room', 'Main Hall'), 'LIVING');
  assert.equal(canonicalizeRoomType('TOILET', 'Common WC'), 'BATHROOM');
  assert.equal(canonicalizeRoomType('STAIRS', 'Dog-leg Stairs'), 'STAIRCASE');
  assert.equal(canonicalizeRoomType('CAR_PARKING', 'Porch'), 'PARKING');
  assert.equal(canonicalizeRoomType('PUJA', 'Prayer Niche'), 'POOJA');
  assert.equal(canonicalizeRoomType('SITOUT', 'Front Sit-out'), 'BALCONY');
  assert.equal(canonicalizeRoomType('OTS', 'Sky Court'), 'COURTYARD');
  assert.equal(canonicalizeRoomType('UNKNOWN_TAG', 'Master Bedroom'), 'MASTER_BEDROOM');
});

test('extractJsonString strips markdown fences and surrounding prose', () => {
  const fenced = '```json\n[{"title":"Opt A"}]\n```';
  assert.equal(extractJsonString(fenced), '[{"title":"Opt A"}]');

  const withPreamble = 'Here is the layout:\n{"proposals": []}';
  assert.equal(extractJsonString(withPreamble), '{"proposals": []}');
});

test('parseAndNormalizeAiProposals normalizes wrapped objects, room aliases, and coordinate bounds', () => {
  const raw = JSON.stringify({
    proposals: [
      {
        title: 'Option A',
        strategyLabel: 'East Entry',
        explanation: 'Compact courtyard zoning plan.',
        rooms: [
          {
            name: 'Drawing Hall',
            roomType: 'HALL',
            floorLevel: 0,
            nx: -0.002,
            ny: 0,
            nw: 0.6,
            nh: 0.4,
          },
          {
            name: 'Common Toilet',
            roomType: 'WC',
            floorLevel: 0,
            nx: 0.96,
            ny: 0.4,
            nw: 0.04,
            nh: 0.2,
          },
          {
            name: 'Upper Bed',
            roomType: 'GUEST_BEDROOM',
            floorLevel: 4,
            nx: 0,
            ny: 0.4,
            nw: 0.5,
            nh: 0.65,
          },
        ],
      },
    ],
  });

  const proposals = parseAndNormalizeAiProposals(raw, {
    requestedCount: 3,
    totalFloors: 2,
  });

  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].rooms[0].roomType, 'LIVING');
  assert.equal(proposals[0].rooms[0].nx, 0);
  assert.equal(proposals[0].rooms[1].roomType, 'BATHROOM');
  assert.equal(proposals[0].rooms[1].nx, 0.95);
  assert.equal(proposals[0].rooms[1].nw, 0.05);
  assert.equal(proposals[0].rooms[2].roomType, 'BEDROOM');
  assert.equal(proposals[0].rooms[2].floorLevel, 1);
  assert.equal(proposals[0].rooms[2].nh, 0.6);
});

test('parseAndNormalizeAiProposals converts 0..100 percentage coordinates cleanly', () => {
  const raw = JSON.stringify([
    {
      title: 'Option B',
      strategyLabel: 'Percent Scale',
      explanation: 'Normalized from percentage coordinates cleanly.',
      rooms: [
        { name: 'Living', roomType: 'LIVING', floorLevel: 0, nx: 0, ny: 0, nw: 55, nh: 45 },
        { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 55, ny: 0, nw: 45, nh: 45 },
      ],
    },
  ]);

  const proposals = parseAndNormalizeAiProposals(raw, { requestedCount: 2, totalFloors: 1 });
  assert.equal(proposals[0].rooms[0].nw, 0.55);
  assert.equal(proposals[0].rooms[0].nh, 0.45);
  assert.equal(proposals[0].rooms[1].nx, 0.55);
});

test('parseAndNormalizeAiProposals throws AI_SCHEMA_VALIDATION_FAILED on empty or invalid payloads', () => {
  assert.throws(
    () => parseAndNormalizeAiProposals('not-json', { requestedCount: 3, totalFloors: 1 }),
    (err: unknown) => (err as { code?: string })?.code === 'AI_SCHEMA_VALIDATION_FAILED',
  );
  assert.throws(
    () =>
      parseAndNormalizeAiProposals(
        JSON.stringify([{ title: 'Empty', strategyLabel: 'None', explanation: 'No rooms inside.', rooms: [] }]),
        { requestedCount: 3, totalFloors: 1 },
      ),
    (err: unknown) => (err as { code?: string })?.code === 'AI_SCHEMA_VALIDATION_FAILED',
  );
});
