const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const src = path.join(__dirname, '..', 'src', 'content');
function registry(full) {
  const scope = vm.createContext({ YueweiBuild: { characters: full } });
  if (full) vm.runInContext(fs.readFileSync(path.join(src, 'character-themes.js'), 'utf8'), scope);
  vm.runInContext(fs.readFileSync(path.join(src, 'themes.js'), 'utf8'), scope);
  return scope.YueweiThemes;
}

test('public build opens a saved full-edition preference using its bundled cover', () => {
  const themes = registry(false);
  assert.deepEqual(Array.from(themes.list, t => t.id), ['yuewei']);
  assert.equal(themes.has('asuka'), false);
  assert.equal(themes.get('asuka').id, 'yuewei');
  assert.equal(themes.get('').art, 'chrome://yuewei/content/assets/yuewei-cover.svg');
});

test('each installed character theme has its own local artwork and a stable ID',
  { skip: !fs.existsSync(path.join(src, 'character-themes.js')) && 'public source edition' }, () => {
    const themes = registry(true);
    assert.deepEqual(Array.from(themes.list, t => t.id), ['yuewei', 'asuka', 'shinji', 'rei', 'spider', 'strange']);
    for (const theme of themes.list.slice(1)) {
      assert.equal(themes.get(theme.id).art, 'chrome://yuewei/content/assets/characters/' + theme.id + '.webp');
    }
    assert.equal(themes.get('missing').id, 'asuka');
  });
