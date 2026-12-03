const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { realpathSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const obsidian = require('../src/content/obsidian');
const { validateVault, resolveFolder, discoverVault, writeNote } = obsidian;
const { YueweiApp } = require('../src/content/app.js');
const core = require('../src/content/core.js');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yuewei-obsidian-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const vaultPath = path.join(root, '示例库');
  await fs.mkdir(path.join(vaultPath, '.obsidian'), { recursive: true });
  const appData = path.join(root, 'appdata');
  const configPath = path.join(appData, 'obsidian', 'obsidian.json');
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  const env = {
    TextDecoder,
    setTimeout, clearTimeout,
    YueweiObsidian: obsidian,
    Zotero: { isWin: true, Utilities: { randomString: () => 'new-turn' } },
    Services: { env: { get: name => name === 'APPDATA' ? appData : '' } },
    PathUtils: {
      isAbsolute: path.isAbsolute,
      join: path.join,
      filename: path.basename,
      parent: target => path.dirname(target) === target ? null : path.dirname(target),
      normalize: realpathSync,
    },
    IOUtils: {
      async exists(target) {
        try { await fs.stat(target); return true; }
        catch (error) { if (error.code === 'ENOENT') return false; throw error; }
      },
      async stat(target) {
        const info = await fs.stat(target);
        return { type: info.isDirectory() ? 'directory' : info.isFile() ? 'regular' : 'other', size: info.size };
      },
      async makeDirectory(target, options) {
        try { await fs.mkdir(target, { recursive: !!options.createAncestors }); }
        catch (error) { if (!options.ignoreExisting || error.code !== 'EEXIST') throw error; }
      },
      async getChildren(target) {
        return (await fs.readdir(target)).map(name => path.join(target, name));
      },
      read: target => fs.readFile(target),
      readUTF8: target => fs.readFile(target, 'utf8'),
      async writeUTF8(target, content, options) {
        assert.equal(options.flush, true);
        if (options.tmpPath) {
          await fs.writeFile(options.tmpPath, content, 'utf8');
          await fs.rename(options.tmpPath, target);
          return;
        }
        assert.equal(options.mode, 'create');
        try { await fs.writeFile(target, content, { flag: 'wx', encoding: 'utf8' }); }
        catch (error) {
          if (error.code === 'EEXIST') error.name = 'AlreadyExistsError';
          throw error;
        }
      },
    },
  };
  return { root, vaultPath, configPath, env };
}

function appFixture(env, root) {
  const prefs = new Map([['extensions.yuewei.model', 'fixture']]);
  env.Zotero.Prefs = { get: key => prefs.get(key), set: (key, value) => prefs.set(key, value) };
  const app = Object.create(YueweiApp.prototype);
  Object.assign(app, { env, core, views: new Set(), sessions: new Map(), loading: new Map(),
    jobs: new Map(), saves: new Map(), obsidianWrites: new Map(), activeModels: [], baseDir: path.join(root, 'conversations') });
  return { app, prefs };
}

test('only validates an absolute Obsidian vault with a real settings directory', async t => {
  const { root, vaultPath, env } = await fixture(t);
  assert.deepEqual(await validateVault(env, vaultPath), { vaultPath: realpathSync(vaultPath), directory: realpathSync(vaultPath) });
  await assert.rejects(validateVault(env, 'relative'), /绝对路径/);
  await assert.rejects(validateVault(env, root), /缺少 .obsidian/);
  const invalidVault = path.join(root, 'invalid');
  await fs.mkdir(invalidVault);
  await fs.writeFile(path.join(invalidVault, '.obsidian'), 'file');
  await assert.rejects(validateVault(env, invalidVault), /缺少 .obsidian/);
});

test('validates missing subfolders without creating them and rejects invalid or occupied paths', async t => {
  const { vaultPath, env } = await fixture(t);
  const expected = path.join(realpathSync(vaultPath), '笔记', '论文');
  assert.equal((await validateVault(env, vaultPath, '笔记/论文')).directory, expected);
  await assert.rejects(fs.stat(expected), { code: 'ENOENT' });
  for (const subfolder of ['../outside', 'notes/../outside', 'notes//child', 'C:\\Windows', '/absolute', '.obsidian', 'notes/.OBSIDIAN', 'notes/CON', 'note.', 'a?b']) {
    await assert.rejects(validateVault(env, vaultPath, subfolder), /相对路径/);
  }
  await fs.writeFile(path.join(vaultPath, 'existing'), 'file');
  await assert.rejects(validateVault(env, vaultPath, 'existing/child'), /现有文件冲突/);
});

test('creates nested folders and preserves Unicode Markdown including a BOM and line endings', async t => {
  const { vaultPath, env } = await fixture(t);
  const markdown = '\uFEFF# 阅读 🧪\r\n\r\n$$ E = mc^2 $$\r\n- 中文 **强调**\r\n';
  const options = { vaultPath, subfolder: '笔记/论文', title: '模型: 中文/公式?', markdown };
  const result = await writeNote(env, options);
  assert.equal(result.filename, '模型 中文 公式.md');
  assert.equal(result.reused, false);
  assert.equal(await fs.readFile(result.path, 'utf8'), markdown);
  assert.deepEqual(await writeNote(env, options), { ...result, reused: true });
});

test('serializes concurrent exports and creates only one file for identical content', async t => {
  const { vaultPath, env } = await fixture(t);
  const options = { vaultPath, subfolder: '读书笔记', title: '同一篇论文', markdown: '# 论文\n' };
  const results = await Promise.all(Array.from({ length: 5 }, () => writeNote(env, options)));
  assert.equal(results.filter(result => !result.reused).length, 1);
  assert.equal(new Set(results.map(result => result.path)).size, 1);
  assert.deepEqual(await fs.readdir(path.join(vaultPath, '读书笔记')), ['同一篇论文.md']);
});

test('preserves existing files when titles collide and reuses numbered copies even after earlier ones are removed', async t => {
  const { vaultPath, env } = await fixture(t);
  const original = path.join(vaultPath, '论文.md');
  await fs.writeFile(original, '用户原有的笔记');
  const options = { vaultPath, title: '论文', markdown: '# 第一份导出' };
  const second = await writeNote(env, options);
  assert.equal(second.filename, '论文 (2).md');
  const third = await writeNote(env, { ...options, markdown: '# 第二份导出' });
  assert.equal(third.filename, '论文 (3).md');
  assert.equal(await fs.readFile(original, 'utf8'), '用户原有的笔记');
  await fs.unlink(second.path);
  assert.deepEqual(await writeNote(env, { ...options, markdown: '# 第二份导出' }), { ...third, reused: true });
});

test('recovers from exclusive-create races and continues processing after a failed write', async t => {
  const { vaultPath, env } = await fixture(t);
  const originalWrite = env.IOUtils.writeUTF8;
  let raced = false;
  env.IOUtils.writeUTF8 = async (target, content, options) => {
    if (!raced) {
      raced = true;
      await fs.writeFile(target, '另一个程序写入的笔记', { flag: 'wx' });
    }
    return originalWrite(target, content, options);
  };
  const options = { vaultPath, title: '并发', markdown: '# 结果' };
  const result = await writeNote(env, options);
  assert.equal(result.filename, '并发 (2).md');
  assert.equal(await fs.readFile(path.join(vaultPath, '并发.md'), 'utf8'), '另一个程序写入的笔记');
  env.IOUtils.writeUTF8 = async () => { throw new Error('disk error'); };
  await assert.rejects(writeNote(env, { ...options, title: '失败' }), /disk error/);
  env.IOUtils.writeUTF8 = originalWrite;
  const recovery = await writeNote(env, { ...options, title: '恢复' });
  assert.equal(await fs.readFile(recovery.path, 'utf8'), '# 结果');
});

test('discovers the existing literature directory only if one valid vault is configured', async t => {
  const { root, vaultPath, configPath, env } = await fixture(t);
  const literature = path.join(vaultPath, '10_文献');
  const missing = path.join(root, '已移动');
  const configure = async (...paths) => fs.writeFile(configPath, JSON.stringify({ vaults: Object.fromEntries(paths.map((path, index) => [index, { path }])) }));
  await configure(vaultPath, missing);
  assert.equal(await discoverVault(env), null);
  await fs.mkdir(literature);
  assert.deepEqual(await discoverVault(env), { vaultPath: realpathSync(vaultPath), subfolder: '10_文献' });
  const second = path.join(root, '另一个库');
  await fs.mkdir(path.join(second, '.obsidian'), { recursive: true });
  await configure(vaultPath, second);
  assert.equal(await discoverVault(env), null);
});

test('selects a vault or its nested note directory and leaves the configured target on cancellation', async t => {
  const { root, vaultPath, env } = await fixture(t);
  const directory = path.join(vaultPath, '文献', '方向');
  await fs.mkdir(directory, { recursive: true });
  assert.deepEqual(await resolveFolder(env, vaultPath), { vaultPath: realpathSync(vaultPath), subfolder: '' });
  const target = { vaultPath: realpathSync(vaultPath), subfolder: '文献/方向' };
  assert.deepEqual(await resolveFolder(env, directory), target);
  await assert.rejects(resolveFolder(env, root), /不在 Obsidian 库内/);
  await assert.rejects(resolveFolder(env, path.join(vaultPath, '.obsidian')), /相对路径/);
  const { app } = appFixture(env, root);
  const win = {};
  let cancel = false;
  env.ChromeUtils = { importESModule() { return { FilePicker: class {
    modeGetFolder = 2;
    returnOK = 0;
    init(parent, title, mode) { assert.equal(parent, win); assert.equal(mode, this.modeGetFolder); }
    show() { return Promise.resolve(cancel ? 1 : 0); }
    get file() { assert.equal(cancel, false); return directory; }
  } }; } };
  assert.deepEqual(await app.chooseObsidianVault(win), target);
  cancel = true;
  assert.equal(await app.chooseObsidianVault(win), null);
  assert.equal(app.getConfig().obsidianVault, target.vaultPath);
  assert.equal(app.getConfig().obsidianSubfolder, target.subfolder);
});

test('initializes the vault preference once, preserving the choice to disconnect', async t => {
  const { root, vaultPath, configPath, env } = await fixture(t);
  await fs.mkdir(path.join(vaultPath, '10_文献'));
  await fs.writeFile(configPath, JSON.stringify({ vaults: { fixture: { path: vaultPath } } }));
  const { app, prefs } = appFixture(env, root);
  await app.initializeObsidian();
  assert.equal(app.getConfig().obsidianVault, realpathSync(vaultPath));
  assert.equal(app.getConfig().obsidianSubfolder, '10_文献');
  app.disconnectObsidianVault();
  await app.initializeObsidian();
  assert.equal(prefs.get('extensions.yuewei.obsidianInitialized'), true);
  assert.equal(app.getConfig().obsidianVault, '');
  assert.equal(app.getConfig().obsidianSubfolder, '');
});

test('stores a retryable error and persists one successful concurrent export across session reloads', async t => {
  const { root, vaultPath, env } = await fixture(t);
  const { app } = appFixture(env, root);
  app.setObsidianTarget({ vaultPath });
  const attachment = { libraryID: 1, key: 'PAPER', id: 2, getField: () => '测试论文', isPDFAttachment: () => true };
  const session = await app.sessionFor(attachment);
  const turn = { id: 'turn', task: 'notes', status: 'complete', question: '整理', answer: '# 原样保留\n', finishReason: 'stop' };
  session.turns.push(turn);
  const original = env.IOUtils.writeUTF8;
  env.IOUtils.writeUTF8 = async (target, content, options) => {
    if (options.mode === 'create') throw new Error('磁盘故障');
    return original(target, content, options);
  };
  await assert.rejects(app.writeObsidianNote(session.id, turn.id), /磁盘故障/);
  assert.deepEqual(turn.obsidian, { state: 'error', error: '磁盘故障' });
  app.sessions.clear();
  const restored = await app.sessionFor(attachment);
  const restoredTurn = restored.turns[0];
  assert.deepEqual(restoredTurn.obsidian, turn.obsidian);
  env.IOUtils.writeUTF8 = original;
  const paths = await Promise.all([app.writeObsidianNote(session.id, turn.id), app.writeObsidianNote(session.id, turn.id)]);
  assert.equal(paths[0], paths[1]);
  assert.deepEqual(await fs.readdir(vaultPath), ['.obsidian', '测试论文.md']);
  assert.equal(await fs.readFile(paths[0], 'utf8'), turn.answer);
  app.sessions.clear();
  const reloaded = await app.sessionFor(attachment);
  assert.deepEqual(reloaded.turns[0].obsidian, { state: 'saved', path: paths[0] });
  assert.equal(await app.writeObsidianNote(session.id, turn.id), paths[0]);
  reloaded.turns[0].obsidian = { state: 'writing' };
  await app.save(reloaded);
  app.sessions.clear();
  const interrupted = await app.sessionFor(attachment);
  assert.deepEqual(interrupted.turns[0].obsidian, { state: 'error', error: '上次写入中断，请重试。' });
  assert.equal(await app.writeObsidianNote(session.id, turn.id), paths[0]);
});

test('automatically writes only complete reading-note answers without changing returned Markdown', async t => {
  const { root, vaultPath, env } = await fixture(t);
  const { app } = appFixture(env, root);
  app.setObsidianTarget({ vaultPath, subfolder: '笔记' });
  app.getKey = async () => '';
  app.showPane = async () => {};
  app.preparePaper = async () => ({ pages: 1, text: 'paper' });
  let id = 0;
  env.Zotero.Utilities.randomString = () => 'turn-' + ++id;
  const markdown = '# 论文笔记\n\n**公式** $x^2$\n';
  let status = 'stop';
  let fail = false;
  app.core = { ...core, chat: async () => {
    if (fail) throw new Error('API error');
    return { answer: markdown, finishReason: status };
  } };
  const win = { AbortController, TextDecoder, fetch };
  const attachment = { libraryID: 1, key: 'PAPER', id: 2, getField: () => '自动导出', isPDFAttachment: () => true };
  const session = await app.run(attachment, 'notes', win);
  const [first] = session.turns;
  assert.equal(first.answer, markdown);
  assert.equal(first.obsidian.state, 'saved');
  assert.equal(await fs.readFile(first.obsidian.path, 'utf8'), markdown);
  await app.run(attachment, 'chat', win, '问题');
  for (const reason of ['length', 'content_filter', 'tool_calls']) {
    status = reason;
    await app.run(attachment, 'notes', win);
  }
  fail = true;
  await app.run(attachment, 'notes', win);
  assert.ok(session.turns.slice(1).every(turn => !turn.obsidian));
  assert.deepEqual(await fs.readdir(path.join(vaultPath, '笔记')), ['自动导出.md']);
  assert.equal(app.jobs.size, 0);
});
