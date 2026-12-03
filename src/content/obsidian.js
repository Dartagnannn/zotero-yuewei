(function (global, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.YueweiObsidian = api;
})(this, function () {
  'use strict';

  const invalid = /[<>:"/\\|?*\x00-\x1f\x7f]/u;
  const deviceName = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;
  const fileKey = value => value.normalize('NFC').toLowerCase();

  function folderParts(subfolder) {
    if (typeof subfolder !== 'string') throw new Error('请输入有效的 Obsidian 笔记子目录。');
    if (!subfolder.trim()) return [];
    const parts = subfolder.trim().split(/[\\/]/);
    if (parts.some(part => !part || part === '.' || part === '..' || part.toLowerCase() === '.obsidian' ||
      invalid.test(part) || deviceName.test(part) || /[. ]$/.test(part))) {
      throw new Error('Obsidian 笔记子目录必须是库内的相对路径，不能包含无效的目录名称。');
    }
    return parts;
  }

  function safeTitle(title) {
    let stem = String(title || '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/gu, ' ').trim()
      .replace(/\s+/gu, ' ').replace(/^[. ]+|[. ]+$/g, '');
    if (!stem) stem = '阅读笔记';
    if (deviceName.test(stem)) stem = '_' + stem;
    // Leave room for the extension and any conflict suffix, including on file
    // systems that limit filename length by UTF-8 bytes rather than characters.
    let bytes = 0, end = 0;
    for (const char of stem) {
      const point = char.codePointAt(0);
      const size = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
      if (bytes + size > 180) break;
      bytes += size;
      end += char.length;
    }
    return stem.slice(0, end).replace(/[. ]+$/g, '');
  }

  async function existingStat(IOUtils, path) {
    if (!await IOUtils.exists(path)) return null;
    try { return await IOUtils.stat(path); }
    catch (error) { if (error.name === 'NotFoundError') return null; throw error; }
  }

  function checkDirectory(env, path, expected) {
    const normalized = env.PathUtils.normalize(path);
    if (fileKey(normalized) !== fileKey(expected)) {
      throw new Error('Obsidian 笔记子目录不能指向其他目录。');
    }
  }

  async function validateVault(env, vaultPath, subfolder = '', create = false) {
    const { IOUtils, PathUtils } = env;
    vaultPath = typeof vaultPath === 'string' ? vaultPath.trim() : '';
    if (!vaultPath || !PathUtils.isAbsolute(vaultPath)) {
      throw new Error('请先选择 Obsidian 库的绝对路径。');
    }
    if ((await existingStat(IOUtils, vaultPath))?.type !== 'directory' ||
      (await existingStat(IOUtils, PathUtils.join(vaultPath, '.obsidian')))?.type !== 'directory') {
      throw new Error('该目录不是有效的 Obsidian 库（缺少 .obsidian 目录）。请重新选择库根目录。');
    }
    const root = PathUtils.normalize(vaultPath);
    let directory = root, missingParent = false;
    for (const part of folderParts(subfolder)) {
      directory = PathUtils.join(directory, part);
      if (missingParent) continue;
      let info = await existingStat(IOUtils, directory);
      if (!info && create) {
        await IOUtils.makeDirectory(directory, { createAncestors: false, ignoreExisting: true });
        info = await IOUtils.stat(directory);
      }
      if (!info) { missingParent = true; continue; }
      if (info.type !== 'directory') throw new Error('Obsidian 笔记子目录与现有文件冲突。');
      checkDirectory(env, directory, directory);
    }
    return { vaultPath: root, directory };
  }

  async function resolveFolder(env, folder) {
    const { IOUtils, PathUtils } = env;
    if (!folder || !PathUtils.isAbsolute(folder) || (await existingStat(IOUtils, folder))?.type !== 'directory') {
      throw new Error('请选择现有的 Obsidian 库或库内笔记目录。');
    }
    let directory = PathUtils.normalize(folder);
    const parts = [];
    while (directory) {
      if ((await existingStat(IOUtils, PathUtils.join(directory, '.obsidian')))?.type === 'directory') {
        const subfolder = parts.join('/');
        await validateVault(env, directory, subfolder);
        return { vaultPath: directory, subfolder };
      }
      const parent = PathUtils.parent(directory);
      if (!parent || parent === directory) break;
      parts.unshift(PathUtils.filename(directory));
      directory = parent;
    }
    throw new Error('所选目录不在 Obsidian 库内，请选择包含 .obsidian 的库或其笔记子目录。');
  }

  async function discoverVault(env) {
    const { Zotero, Services, IOUtils, PathUtils } = env;
    const get = name => Services.env.get(name);
    let configDir;
    if (Zotero.isWin) configDir = get('APPDATA');
    else if (Zotero.isMac && get('HOME')) configDir = PathUtils.join(get('HOME'), 'Library', 'Application Support');
    else if (get('XDG_CONFIG_HOME')) configDir = get('XDG_CONFIG_HOME');
    else if (get('HOME')) configDir = PathUtils.join(get('HOME'), '.config');
    if (!configDir || !PathUtils.isAbsolute(configDir)) return null;
    const config = PathUtils.join(configDir, 'obsidian', 'obsidian.json');
    if (!await IOUtils.exists(config)) return null;
    const data = JSON.parse(await IOUtils.readUTF8(config));
    const vaults = new Map();
    for (const entry of Object.values(data.vaults || {})) {
      try {
        const { vaultPath } = await validateVault(env, entry?.path);
        vaults.set(fileKey(vaultPath), vaultPath);
      } catch (_) { /* Ignore vaults that have been moved or deleted. */ }
    }
    if (vaults.size !== 1) return null;
    const vaultPath = vaults.values().next().value;
    const subfolder = '10_文献';
    const directory = PathUtils.join(vaultPath, subfolder);
    if ((await existingStat(IOUtils, directory))?.type !== 'directory') return null;
    await validateVault(env, vaultPath, subfolder);
    return { vaultPath, subfolder };
  }

  async function sameMarkdown(env, path, markdown) {
    const info = await existingStat(env.IOUtils, path);
    // An unrelated large file or directory must never be modified or read as a note.
    if (info?.type !== 'regular' || info.size > markdown.length * 4 + 3) return false;
    try {
      return new env.TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await env.IOUtils.read(path)) === markdown;
    } catch (error) {
      if (error.name === 'NotFoundError' || error instanceof TypeError) return false;
      throw error;
    }
  }

  // Serialize writes from different reader windows so a retry cannot observe
  // another write from the plugin before the entire file has been written.
  let pending = Promise.resolve();

  function writeNote(env, options) {
    const task = pending.then(() => write(env, options));
    pending = task.catch(() => {});
    return task;
  }

  async function write(env, { vaultPath, subfolder = '', title, markdown }) {
    const { IOUtils, PathUtils } = env;
    if (typeof markdown !== 'string' || !markdown.trim()) throw new Error('没有可导出的 Markdown 笔记。');
    const { directory } = await validateVault(env, vaultPath, subfolder, true);
    const stem = safeTitle(title), stemKey = fileKey(stem);

    // Check all matching names first, including numbered filenames after a user
    // deletes or renames an earlier export.
    const matches = new Map();
    for (const path of await IOUtils.getChildren(directory)) {
      const filename = PathUtils.filename(path), key = fileKey(filename);
      if (!key.endsWith('.md')) continue;
      const base = key.slice(0, -3);
      let number = 1;
      if (base !== stemKey) {
        if (!base.startsWith(stemKey + ' (')) continue;
        const suffix = /^([1-9]\d*)\)$/.exec(base.slice(stemKey.length + 2));
        if (!suffix) continue;
        number = Number(suffix[1]);
        if (number < 2 || !Number.isSafeInteger(number)) continue;
      }
      if (!matches.has(number)) matches.set(number, path);
      if (await sameMarkdown(env, path, markdown)) return { path, filename, reused: true };
    }

    for (let number = 1; number <= 10000; number++) {
      if (matches.has(number)) continue;
      const filename = stem + (number === 1 ? '' : ` (${number})`) + '.md';
      const path = PathUtils.join(directory, filename);
      try {
        // IOUtils "create" uses exclusive creation and refuses existing files.
        // Do not use tmpPath: its final move may overwrite the destination.
        await IOUtils.writeUTF8(path, markdown, { mode: 'create', flush: true });
      } catch (error) {
        // A concurrent process may have created the destination after the list.
        if (error.name !== 'AlreadyExistsError' && error.name !== 'NoModificationAllowedError') throw error;
        if (!await IOUtils.exists(path)) throw error;
        if (await sameMarkdown(env, path, markdown)) return { path, filename, reused: true };
        continue;
      }
      return { path, filename, reused: false };
    }
    throw new Error('Obsidian 笔记文件名冲突过多，请修改笔记标题。');
  }

  return { validateVault, resolveFolder, discoverVault, writeNote };
});
