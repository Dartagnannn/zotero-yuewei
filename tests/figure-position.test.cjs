const { test } = require('node:test');
const assert = require('node:assert/strict');
const { find } = require('../src/content/figure-position.js');

// PDF.js published OPS codes used by Zotero's viewer.
const ops = { save: 10, restore: 11, transform: 12, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75,
  beginGroup: 76, endGroup: 77, beginAnnotation: 80, endAnnotation: 81, paintImageXObject: 85,
  paintInlineImageXObject: 86, paintInlineImageXObjectGroup: 87, paintImageXObjectRepeat: 88 };
const page = [0, 0, 1224, 792];
const operatorList = entries => ({ fnArray: entries.map(([name]) => ops[name]), argsArray: entries.map(([, args]) => args) });
const draw = (x, y, w, h) => [['save'], ['transform', [w, 0, 0, h, x, y]], ['paintImageXObject', ['img', 800, 800]], ['restore']];

// Coordinates measured from two physical pages of a real bilingual Transformer PDF.
test('finds only the Chinese copy of a figure above its exact caption', () => {
  const image = operatorList([...draw(196.559, 397.582, 218.88, 322.416), ...draw(808.559, 397.582, 218.88, 322.416)]);
  const caption = [[822.13, 376.85, 963.84, 391.16]];
  assert.deepEqual(find(page, caption, image, ops, true).map(n => +n.toFixed(3)), [808.559, 397.582, 1027.439, 719.998]);
});

test('unites both side-by-side panels above a Chinese caption and ignores the English duplicate', () => {
  const image = operatorList([...draw(174.96, 570.679, 64.08, 127.296), ...draw(346.772, 524.705, 120.24, 184.608),
    ...draw(786.96, 570.679, 64.08, 127.296), ...draw(958.772, 524.705, 120.24, 184.608)]);
  const result = find(page, [[720.12, 507.13, 1086.88, 521.44]], image, ops, true);
  assert.deepEqual(result.map(n => +n.toFixed(3)), [786.96, 524.705, 1079.012, 709.313]);
});

test('composes nested form and image transforms, including flipped coordinates and restores', () => {
  const entries = [
    ['paintFormXObjectBegin', [[1, 0, 0, 1, 720, 100], [0, 0, 400, 600]]],
    ['save'], ['transform', [100, 0, 0, -140, 70, 510]], ['paintInlineImageXObject', [{}]], ['restore'],
    ['paintFormXObjectEnd'], ...draw(945, 550, 80, 125)
  ];
  const image = operatorList(entries);
  assert.deepEqual(find(page, [[790, 445, 890, 461]], image, ops, true), [790, 470, 890, 610]);
  assert.deepEqual(find(page, [[945, 525, 1025, 540]], image, ops, true), [945, 550, 1025, 675]);
});

test('supports PDF.js combined image operators', () => {
  const repeat = operatorList([['paintImageXObjectRepeat', ['img', 100, 100, new Float32Array([100, 250, 700, 250])]]]);
  assert.deepEqual(find(page, [[710, 230, 785, 245]], repeat, ops, true), [700, 250, 800, 350]);
  const group = operatorList([['paintInlineImageXObjectGroup', [{}, [{ transform: [75, 0, 0, 80, 750, 300] }]]]]);
  assert.deepEqual(find(page, [[745, 282, 825, 296]], group, ops, true), [750, 300, 825, 380]);
});

test('ignores distant or horizontally unrelated artwork', () => {
  const image = operatorList([...draw(850, 530, 150, 120), ...draw(630, 530, 80, 120), ...draw(845, 700, 100, 80)]);
  assert.deepEqual(find(page, [[830, 505, 1000, 518]], image, ops, true), [850, 530, 1000, 650]);
  assert.equal(find(page, [[830, 120, 1000, 134]], image, ops, true), null);
});

test('falls back on ambiguous rows or a vector-only page', () => {
  const image = operatorList([...draw(825, 530, 150, 120), ...draw(825, 385, 150, 100)]);
  const caption = [[830, 500, 965, 516]];
  assert.equal(find(page, caption, image, ops, true), null);
  assert.equal(find(page, caption, operatorList([['save'], ['restore']]), ops, true), null);
  assert.equal(find(page, caption, null, ops, true), null);
  assert.equal(find(page, [[600, 500, 630, 516]], image, ops, true), null);
});
