(function (global) {
  'use strict';
  class YueweiApp {
    constructor(env) {
      this.env = env; this.core = env.YueweiCore;
      this.pluginID = 'yuewei@paper.local'; this.paneID = 'yuewei-dock';
      this.sessions = new Map(); this.loading = new Map(); this.views = new Set();
      this.jobs = new Map(); this.extractions = new Map(); this.saves = new Map(); this.windows = new Set();
      this.obsidianWrites = new Map();
      this.disposed = false; this.menuIDs = [];
      this.docks = new Map(); this.readerButtons = new Set(); this.activeModels = []; this.modelCatalog = null;
      this.markdown = env.YueweiMarkdown.create(env.markdownit, env.katex);
      this.baseDir = env.PathUtils.join(env.Zotero.DataDirectory.dir, 'yuewei', 'conversations');
    }
    async startup() {
      const { Zotero } = this.env;
      try { await this.migrateAutomaticUpdates(); }
      catch (error) { Zotero.logError(error); }
      try { await this.initializeObsidian(); }
      catch (error) { Zotero.logError(error); }
      for (const win of Zotero.getMainWindows()) this.loadWindow(win);
      const icon = 'chrome://yuewei/content/icon.svg';
      this.notifierID = Zotero.Notifier.registerObserver({ notify: (event, type) => {
        if (type === 'tab') for (const dock of this.docks.values()) if (dock.open) dock.sync();
      } }, ['tab'], 'yuewei');
      this.readerToolbar = event => {
        const { reader, doc, append } = event;
        const button = doc.createElement('button'); button.className = 'toolbar-button yuewei-reader-toggle';
        button.title = '阅微 · 论文助手'; button.setAttribute('aria-label', button.title);
        const image = doc.createElement('img');
        image.src = icon; image.alt = ''; image.width = 16; image.height = 16;
        button.append(image);
        button.addEventListener('click', () => this.togglePane(reader._window, reader._item).catch(error => this.showError(reader._window, error)));
        append(button); this.readerButtons.add(button);
      };
      Zotero.Reader.registerEventListener('renderToolbar', this.readerToolbar, this.pluginID);
      this.menuIDs.push(Zotero.MenuManager.registerMenu({
        menuID: 'yuewei-paper-tasks', pluginID: this.pluginID, target: 'main/library/item',
        menus: Object.keys(this.core.tasks).map(task => ({
          menuType: 'menuitem', l10nID: 'yuewei-' + task, icon,
          onShowing: (event, context) => {
            const items = context.items || [];
            context.setVisible(items.length === 1 && (items[0].isRegularItem() || items[0].isPDFAttachment()));
          },
          onCommand: (event, context) => {
            const win = event.target.ownerDocument.defaultView;
            this.run(context.items?.[0], task, win).catch(error => this.showError(win, error));
          }
        }))
      }));
      this.menuIDs.push(Zotero.MenuManager.registerMenu({
        menuID: 'yuewei-api-settings', pluginID: this.pluginID, target: 'main/menubar/tools',
        menus: [{ menuType: 'menuitem', l10nID: 'yuewei-settings', icon,
          onCommand: () => Zotero.Utilities.Internal.openPreferences('yuewei-preferences') }]
      }));
      await Zotero.PreferencePanes.register({ pluginID: this.pluginID, id: 'yuewei-preferences', label: '阅微',
        src: 'content/preferences.xhtml', scripts: ['content/preferences.js'], stylesheets: ['content/panel.css'], image: icon });
      this.ready = true;
    }
    async migrateAutomaticUpdates() {
      const { Zotero, ChromeUtils } = this.env;
      const pref = 'extensions.yuewei.nativeUpdateMigrationDone';
      if (Zotero.Prefs.get(pref, true) === true) return;
      const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs');
      const addon = await AddonManager.getAddonByID(this.pluginID);
      if (!addon) return;

      // Pre-0.2.2 versions forced automatic updates off on every startup.
      // Zotero preserves this setting on upgrade and records no source for it.
      // On an upgraded install, restore its global default once, then respect
      // all future choices. Fresh installs already have the native default.
      if (addon.applyBackgroundUpdates === AddonManager.AUTOUPDATE_DISABLE && addon.updateDate > addon.installDate) {
        addon.applyBackgroundUpdates = AddonManager.AUTOUPDATE_DEFAULT;
      }
      Zotero.Prefs.set(pref, true, true);
    }
    loadWindow(win) {
      if (this.disposed || this.windows.has(win)) return;
      this.windows.add(win);
      const doc = win.document;
      const css = doc.createElementNS('http://www.w3.org/1999/xhtml', 'link'); css.rel = 'stylesheet'; css.href = 'chrome://yuewei/content/panel.css'; css.id = 'yuewei-styles'; doc.documentElement.append(css);
      const l10n = doc.createElementNS('http://www.w3.org/1999/xhtml', 'link'); l10n.rel = 'localization'; l10n.href = 'yuewei.ftl'; l10n.id = 'yuewei-l10n'; doc.documentElement.append(l10n);
      doc.l10n?.addResourceIds?.(['yuewei.ftl']);
      const dock = this.env.YueweiDock.create(this, win);
      if (dock) this.docks.set(win, dock);
    }
    unloadWindow(win) {
      if (!this.windows.has(win)) return;
      for (const job of this.jobs.values()) if (job.win === win) job.controller.abort();
      for (const view of [...this.views]) if (view.win === win) this.destroyView(view);
      this.docks.get(win)?.destroy(); this.docks.delete(win);
      win.document.getElementById('yuewei-styles')?.remove(); win.document.getElementById('yuewei-l10n')?.remove();
      this.windows.delete(win);
    }
    getConfig() {
      const read = name => this.env.Zotero.Prefs.get('extensions.yuewei.' + name, true);
      return { endpoint: read('endpoint') || 'https://api.openai.com/v1', model: read('model') || '',
        instructions: read('instructions') || '', template: read('template') || '', templateName: read('templateName') || '', motion: read('motion') !== false,
        reasoningEffort: read('reasoningEffort') || '', transcriptionEndpoint: read('transcriptionEndpoint') || '',
        transcriptionModel: read('transcriptionModel') || 'whisper-1', models: this.activeModels,
        obsidianVault: read('obsidianVault') || '', obsidianSubfolder: read('obsidianSubfolder') || '' };
    }
    async initializeObsidian() {
      const { Zotero, YueweiObsidian } = this.env;
      const { Prefs } = Zotero;
      if (Prefs.get('extensions.yuewei.obsidianInitialized', true) === true) return;
      if (!this.getConfig().obsidianVault) {
        const target = await YueweiObsidian.discoverVault(this.env);
        if (target) this.setObsidianTarget(target);
      }
      Prefs.set('extensions.yuewei.obsidianInitialized', true, true);
    }
    setObsidianTarget({ vaultPath = '', subfolder = '' } = {}) {
      const { Prefs } = this.env.Zotero;
      Prefs.set('extensions.yuewei.obsidianVault', vaultPath, true);
      Prefs.set('extensions.yuewei.obsidianSubfolder', subfolder, true);
      Prefs.set('extensions.yuewei.obsidianInitialized', true, true);
      this.refreshConfig();
    }
    async chooseObsidianVault(win) {
      const { FilePicker } = this.env.ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
      const picker = new FilePicker(); picker.init(win, '选择 Obsidian 库或笔记子目录', picker.modeGetFolder);
      const result = await picker.show();
      if (result !== picker.returnOK) return null;
      const target = await this.env.YueweiObsidian.resolveFolder(this.env, picker.file);
      this.setObsidianTarget(target);
      return target;
    }
    disconnectObsidianVault() { this.setObsidianTarget(); }
    canWriteObsidian(turn) {
      return turn?.task === 'notes' && turn.status === 'complete' && !!turn.answer?.trim() &&
        !['length', 'content_filter', 'tool_calls'].includes(turn.finishReason);
    }
    async writeObsidianNote(sessionID, turnID) {
      const session = this.sessions.get(sessionID);
      const turn = session?.turns.find(value => value.id === turnID);
      if (!this.canWriteObsidian(turn)) throw new Error('请先完成整理笔记，再写入 Obsidian。');
      const key = JSON.stringify([sessionID, turnID]);
      if (this.obsidianWrites.has(key)) return this.obsidianWrites.get(key);
      if (turn.obsidian?.state === 'saved') return turn.obsidian.path;
      const { obsidianVault, obsidianSubfolder } = this.getConfig();
      if (!obsidianVault) throw new Error('请先连接 Obsidian 库。');
      const pending = Promise.resolve().then(async () => {
        turn.obsidian = { state: 'writing' };
        this.refresh(sessionID);
        try {
          await this.save(session, { note: false });
          const result = await this.env.YueweiObsidian.writeNote(this.env, { vaultPath: obsidianVault,
            subfolder: obsidianSubfolder, title: session.title, markdown: turn.answer });
          turn.obsidian = { state: 'saved', path: result.path };
          return result.path;
        } catch (error) {
          turn.obsidian = { state: 'error', error: error.message || String(error) };
          throw error;
        } finally {
          await this.save(session, { note: false });
          this.refresh(sessionID);
        }
      });
      this.obsidianWrites.set(key, pending);
      try { return await pending; }
      finally { if (this.obsidianWrites.get(key) === pending) this.obsidianWrites.delete(key); }
    }
    getTheme() {
      return this.env.YueweiThemes.get(this.env.Zotero.Prefs.get('extensions.yuewei.theme', true));
    }
    setTheme(id) {
      if (!this.env.YueweiThemes.has(id)) throw new Error('这个主题在当前安装包中不可用。');
      this.env.Zotero.Prefs.set('extensions.yuewei.theme', id, true);
      const theme = this.getTheme();
      for (const view of this.views) view.ui.setTheme(theme);
      return theme;
    }
    chatRealm(endpoint = this.getConfig().endpoint) {
      return 'Yuewei chat ' + this.core.endpointURL(endpoint);
    }
    async migrateChatKey() {
      if (!this.chatKeyMigration) {
        this.chatKeyMigration = (async () => {
          const store = this.env.Services.logins;
          const legacy = store.findLogins('chrome://yuewei', null, 'Yuewei API');
          if (!legacy.length) return;
          const realm = this.chatRealm();
          if (!store.findLogins('chrome://yuewei', null, realm).length) await this.setKey(legacy[0].password, realm);
          for (const login of legacy) store.removeLogin(login);
        })().catch(error => { this.chatKeyMigration = null; throw error; });
      }
      await this.chatKeyMigration;
    }
    async getKey(realm = this.chatRealm()) {
      if (realm.startsWith('Yuewei chat ')) await this.migrateChatKey();
      const logins = this.env.Services.logins.findLogins('chrome://yuewei', null, realm);
      return logins[0]?.password || '';
    }
    async setKey(key, realm) {
      if (!realm) { await this.migrateChatKey(); realm = this.chatRealm(); }
      const { Services, Cc, Ci } = this.env;
      const previous = Services.logins.findLogins('chrome://yuewei', null, realm);
      if (!key) { for (const login of previous) Services.logins.removeLogin(login); return; }
      const login = Cc['@mozilla.org/login-manager/loginInfo;1'].createInstance(Ci.nsILoginInfo);
      login.init('chrome://yuewei', null, realm, 'api', key, '', '');
      if (previous.length) Services.logins.modifyLogin(previous[0], login);
      else if (Services.logins.addLoginAsync) await Services.logins.addLoginAsync(login);
      else Services.logins.addLogin(login);
    }
    async saveSettings(config) {
      this.core.endpointURL(config.endpoint);
      if (!config.model.trim()) throw new Error('请先获取并选择一个模型，或手动输入模型 ID。');
      // Bind a legacy key to the currently saved endpoint before changing that preference.
      await this.migrateChatKey();
      if (config.apiKey) await this.setKey(config.apiKey, this.chatRealm(config.endpoint));
      for (const name of ['endpoint', 'model', 'instructions', 'template', 'templateName', 'motion']) this.env.Zotero.Prefs.set('extensions.yuewei.' + name, name === 'templateName' ? config[name] || '' : config[name], true);
      const catalog = this.modelCatalog;
      this.activeModels = catalog?.url === this.core.modelsURL(config.endpoint) && catalog.key === await this.getKey() ? catalog.ids : [];
      this.refreshConfig();
    }
    voiceRealm(endpoint) { return 'Yuewei voice ' + this.core.transcriptionURL(endpoint); }
    async saveVoiceSettings({ transcriptionEndpoint, transcriptionModel, voiceKey }) {
      const realm = this.voiceRealm(transcriptionEndpoint);
      if (!this.core.usesDeepSeekASR(transcriptionEndpoint) && !transcriptionModel) throw new Error('请填写语音转写模型。');
      if (voiceKey) await this.setKey(voiceKey, realm);
      const { Prefs } = this.env.Zotero;
      Prefs.set('extensions.yuewei.transcriptionEndpoint', transcriptionEndpoint, true);
      Prefs.set('extensions.yuewei.transcriptionModel', transcriptionModel, true);
      return { hasVoiceKey: !!await this.getKey(realm) };
    }
    async transcribe(config, form, signal, win) {
      const endpoint = config.transcriptionEndpoint;
      const key = config.voiceKey || await this.getKey(this.voiceRealm(endpoint));
      return this.core.transcribe({ endpoint, key, model: config.transcriptionModel, form, signal, fetchImpl: win.fetch.bind(win) });
    }
    async testVoice(config, win, signal) {
      this.core.transcriptionURL(config.transcriptionEndpoint);
      if (!this.core.usesDeepSeekASR(config.transcriptionEndpoint) && !config.transcriptionModel) throw new Error('请填写语音转写模型。');
      const sample = await win.fetch('chrome://yuewei/content/voice-test.wav', { signal });
      if (!sample.ok) throw new Error('无法读取内置转写样音。');
      const form = new win.FormData();
      form.set('file', new win.Blob([await sample.arrayBuffer()], { type: 'audio/wav' }), 'sample.wav');
      return this.transcribe(config, form, signal, win);
    }
    setRuntimeSettings(patch) {
      if (patch.model !== undefined) {
        if (!patch.model.trim()) throw new Error('请选择模型。');
        this.env.Zotero.Prefs.set('extensions.yuewei.model', patch.model.trim(), true);
      }
      if (patch.reasoningEffort !== undefined) {
        if (patch.reasoningEffort && !this.core.reasoningLevels.includes(patch.reasoningEffort)) throw new Error('请选择有效的推理强度。');
        this.env.Zotero.Prefs.set('extensions.yuewei.reasoningEffort', patch.reasoningEffort, true);
      }
      this.refreshConfig();
    }
    async test(config, win) {
      const key = config.apiKey || await this.getKey(this.chatRealm(config.endpoint));
      const controller = new win.AbortController();
      const timer = win.setTimeout(() => controller.abort(), 20000);
      try {
        await this.core.chat({ ...this.getConfig(), ...config, key, stream: false, signal: controller.signal,
          messages: [{ role: 'user', content: '仅回复 OK。' }], fetchImpl: win.fetch.bind(win), Decoder: win.TextDecoder });
      }
      catch (error) { if (controller.signal.aborted) throw new Error('连接测试超过20秒，请检查地址、网络或模型。'); throw error; }
      finally { win.clearTimeout(timer); }
    }
    async fetchModels(config, win, signal) {
      const key = config.apiKey || await this.getKey(this.chatRealm(config.endpoint));
      const controller = new win.AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) controller.abort();
      const timer = win.setTimeout(() => controller.abort(), 20000);
      try {
        const ids = await this.core.listModels({ endpoint: config.endpoint, key, signal: controller.signal, fetchImpl: win.fetch.bind(win) });
        if (signal?.aborted) throw new win.DOMException('已取消', 'AbortError');
        this.modelCatalog = { url: this.core.modelsURL(config.endpoint), key, ids };
        if (this.modelCatalog.url === this.core.modelsURL(this.getConfig().endpoint) && key === await this.getKey()) { this.activeModels = ids; this.refreshConfig(); }
        return ids;
      }
      catch (error) {
        if (controller.signal.aborted && !signal?.aborted) throw new Error('获取模型超过20秒，请检查地址和网络后刷新。');
        throw error;
      }
      finally { win.clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    }
    makeView(root, win, settingsOnly = false) {
      const view = { root, win, item: null, session: null, request: 0, sourceRequest: 0, settingsOnly, error: '' };
      const bridge = {
        tasks: this.core.tasks, markdown: this.markdown, settingsOnly,
        sourceContext: turn => this.sourceContext(view.session, turn),
        getTheme: () => this.getTheme(), setTheme: id => this.setTheme(id),
        chatEndpointKey: address => { try { return this.core.endpointURL(address); } catch (_) { return ''; } },
        getSettings: async () => {
          const config = this.getConfig();
          return { ...config, hasKey: !!await this.getKey(), hasVoiceKey: !!config.transcriptionEndpoint &&
            !!await this.getKey(this.voiceRealm(config.transcriptionEndpoint)) };
        },
        saveSettings: config => this.saveSettings(config), removeKey: async endpoint => {
          await this.migrateChatKey();
          await this.setKey('', this.chatRealm(endpoint));
        }, test: config => this.test(config, win),
        fetchModels: (config, signal) => this.fetchModels(config, win, signal),
        templateLimit: this.core.templateLimit, decodeTemplate: file => this.core.decodeTemplate(file, this.env.TextDecoder),
        setRuntimeSettings: patch => this.setRuntimeSettings(patch), refreshModels: () => this.fetchModels(this.getConfig(), win), close: () => this.hidePane(win),
        run: task => this.run(view.item, task, win), ask: text => this.run(view.item, 'chat', win, text),
        stop: () => this.jobs.get(view.session?.id)?.controller.abort(),
        copy: () => { if (!view.session) throw new Error('请先选择论文。'); const text = [...view.session.turns].reverse().find(turn => turn.answer)?.answer || ''; this.env.Cc['@mozilla.org/widget/clipboardhelper;1'].getService(this.env.Ci.nsIClipboardHelper).copyString(text); },
        saveNote: async () => { const id = await this.saveNote(view.session); await this.showPane(win); return id; }, export: () => this.export(view.session, win),
        chooseObsidianVault: () => this.chooseObsidianVault(win), disconnectObsidianVault: () => this.disconnectObsidianVault(),
        writeObsidianNote: (sessionID, turnID) => this.writeObsidianNote(sessionID, turnID),
        openSource: (turnID, page, quote, section, figure, topic) => this.openSource(view, turnID, page, quote, section, figure, topic),
        voiceConfig: () => this.getConfig(),
        openRecorder: this.env.Zotero.isWin ? signal => this.env.YueweiWindowsVoice.open(this.env, win, signal) : null,
        transcribe: (config, form, signal) => this.transcribe(config, form, signal, win),
        usesDeepSeekASR: endpoint => this.core.usesDeepSeekASR(endpoint),
        saveVoiceSettings: config => this.saveVoiceSettings(config),
        removeVoiceKey: endpoint => this.setKey('', this.voiceRealm(endpoint)),
        testVoice: (config, signal) => this.testVoice(config, win, signal),
        openLink: url => { if (/^https?:\/\//i.test(url)) this.env.Zotero.launchURL(url); }
      };
      view.ui = this.env.YueweiPanel.mount(root, bridge); this.views.add(view); return view;
    }
    attachPreferences(root) {
      if (!root) return;
      if (root._yueweiView) return;
      const view = this.makeView(root, root.ownerDocument.defaultView, true); root._yueweiView = view;
      view.win.addEventListener('unload', () => this.destroyView(view), { once: true });
    }
    async bindItem(view, item) {
      const noteParent = item?.isNote() && item.parentID;
      if (view.session && view.item?.id === (noteParent || item?.id)) return;
      const request = ++view.request;
      view.session = null; view.item = null; view.error = '';
      this.update(view);
      if (!item) return;
      try {
        if (noteParent) item = await this.env.Zotero.Items.getAsync(noteParent);
        if (request !== view.request || this.disposed || !this.views.has(view)) return;
        view.item = item;
        const session = await this.sessionFor(item);
        if (request !== view.request || this.disposed || !this.views.has(view)) return;
        view.session = session; view.error = ''; this.update(view);
        this.restoreSourceLinks(view, session, request).catch(error => this.env.Zotero.debug('Yuewei: could not index saved references: ' + error.message));
      }
      catch (error) { if (request === view.request && this.views.has(view)) { view.session = null; view.error = error.message; this.update(view); } }
    }
    destroyView(view) { if (!view || !this.views.has(view)) return; view.request++; view.ui.destroy(); this.views.delete(view); }
    update(view) {
      if (view.settingsOnly) return;
      const job = this.jobs.get(view.session?.id);
      view.ui.render({ session: view.session, busy: !!job, status: job?.status || '', error: view.error || view.session?.error || '', config: this.getConfig() });
    }
    refresh(key) { for (const view of this.views) if (!key || view.session?.id === key) this.update(view); }
    refreshConfig() {
      const config = this.getConfig();
      for (const view of this.views) view.ui.renderConfig(config);
    }
    async resolveAttachment(item) {
      if (!item) throw new Error('请先选择一篇论文或 PDF 附件。');
      if (item.isPDFAttachment()) return item;
      if (!item.isRegularItem()) throw new Error('请选择文献条目或 PDF 附件。');
      const best = await item.getBestAttachment();
      if (best?.isPDFAttachment()) return best;
      const attachments = await this.env.Zotero.Items.getAsync(item.getAttachments());
      const pdf = attachments.find(value => value.isPDFAttachment());
      if (!pdf) throw new Error('这篇文献没有 PDF 附件。请先添加或下载全文。');
      return pdf;
    }
    async sessionFor(item) {
      const attachment = await this.resolveAttachment(item), id = this.core.sessionKey(attachment);
      if (this.loading.has(id)) return this.loading.get(id);
      if (this.sessions.has(id)) {
        const session = this.sessions.get(id);
        if (session.parentID !== (attachment.parentID || null)) {
          const promise = (async () => {
            const parent = attachment.parentID ? await this.env.Zotero.Items.getAsync(attachment.parentID) : attachment;
            session.parentID = attachment.parentID || null; session.title = parent.getField('title') || attachment.getField('title');
            session.conversationNoteKey = undefined;
            if (session.turns.length) await this.save(session);
            return session;
          })();
          this.loading.set(id, promise);
          try { return await promise; } finally { this.loading.delete(id); }
        }
        return session;
      }
      const promise = (async () => {
        const parent = attachment.parentID ? await this.env.Zotero.Items.getAsync(attachment.parentID) : attachment;
        const path = this.env.PathUtils.join(this.baseDir, id + '.json');
        let loaded, foundFile = false;
        // Keep the latest valid checkpoint, including an interrupted atomic write.
        for (const candidate of [path, path + '.tmp', path + '.bak']) {
          if (!await this.env.IOUtils.exists(candidate)) continue;
          foundFile = true;
          try {
            const value = JSON.parse(await this.env.IOUtils.readUTF8(candidate));
            if (value?.id === id && Array.isArray(value.turns) && (!loaded || (value.updatedAt || '') > (loaded.updatedAt || ''))) loaded = value;
          } catch (_) {}
        }
        if (foundFile && !loaded) throw new Error('这篇论文的本地讨论文件无法读取，备份也未能恢复。原文件已保留，请检查 Zotero 数据目录下的 yuewei/conversations。');
        const session = { version: 2, id, attachmentID: attachment.id, attachmentKey: attachment.key, libraryID: attachment.libraryID,
          parentID: attachment.parentID || null, title: parent.getField('title') || attachment.getField('title'), attachmentTitle: attachment.getField('title'), turns: [] };
        if (loaded) {
          session.turns = loaded.turns.filter(turn => turn && typeof turn.question === 'string' && typeof turn.answer === 'string').map(turn => ({ ...turn,
            id: turn.id || this.env.Zotero.Utilities.randomString(16), status: turn.status === 'pending' ? 'stopped' : turn.status,
            ...(turn.status === 'pending' ? { interrupted: true } : {}),
            ...(turn.obsidian?.state === 'writing' ? { obsidian: { state: 'error', error: '上次写入中断，请重试。' } } : {}) }));
          session.pages = loaded.pages; session.characters = loaded.characters;
          session.conversationNoteKey = loaded.conversationNoteKey;
        }
        this.sessions.set(id, session);
        // Migrate older discussions and restore the interrupted state in the child note.
        if (session.turns.length) await this.save(session);
        return session;
      })();
      this.loading.set(id, promise);
      try { return await promise; } finally { this.loading.delete(id); }
    }
    async save(session, { note = true } = {}) {
      const { IOUtils, PathUtils } = this.env;
      const snapshot = JSON.parse(JSON.stringify({ ...session, updatedAt: new Date().toISOString(), error: undefined, persistence: undefined }));
      const path = PathUtils.join(this.baseDir, session.id + '.json');
      const previous = this.saves.get(session.id) || Promise.resolve();
      const pending = previous.catch(() => {}).then(async () => {
        const state = session.persistence ||= {};
        const previousState = this.persistenceLabel(state);
        snapshot.conversationNoteKey = session.conversationNoteKey;
        const write = () => IOUtils.writeUTF8(path, JSON.stringify(snapshot), { tmpPath: path + '.tmp', backupFile: path + '.bak', flush: true });
        try {
          await IOUtils.makeDirectory(this.baseDir, { createAncestors: true }); await write();
          session.persistence.localSavedAt = snapshot.updatedAt; session.persistence.localError = '';
          if (note && snapshot.turns.length) {
            try {
              // A prior queued write may have created the note after this snapshot was taken.
              snapshot.conversationNoteKey = session.conversationNoteKey;
              const key = await this.syncConversationNote(snapshot);
              if (key) {
                session.conversationNoteKey = snapshot.conversationNoteKey = key;
                session.persistence.noteState = 'saved'; session.persistence.noteError = '';
                session.persistence.noteSavedAt = snapshot.updatedAt;
                await write();
              }
              else { session.persistence.noteState = 'local'; session.persistence.noteError = ''; }
            }
            catch (_) { session.persistence.noteState = 'error'; session.persistence.noteError = '本地已保存，AI 精读笔记更新失败；下次保存时会重试。'; }
          }
          return true;
        }
        catch (_) { session.persistence.localError = '本地保存失败，请检查 Zotero 数据目录的可写权限和剩余空间。'; return false; }
        finally {
          if (previousState !== this.persistenceLabel(state)) {
            for (const view of this.views) if (view.session === session) view.ui.renderSaveState(session);
          }
        }
      });
      this.saves.set(session.id, pending);
      try { return await pending; } finally { if (this.saves.get(session.id) === pending) this.saves.delete(session.id); }
    }
    persistenceLabel(state) {
      return state.localError || state.noteError || state.noteState || (state.localSavedAt ? 'local' : 'new');
    }
    async syncConversationNote(session) {
      if (!session.parentID) return null;
      const { Zotero } = this.env;
      const parent = await Zotero.Items.getAsync(session.parentID);
      if (!parent || parent.deleted || !Zotero.Libraries.get(parent.libraryID).editable) return null;
      // A stable Zotero relation survives renaming, a missing local note key, and a crash
      // between saving a new child note and writing its key to JSON.
      const relation = 'https://yuewei.invalid/conversations/' + session.attachmentKey;
      // dc:source records provenance without exposing the private session URI as
      // a Zotero related-item link. Accept and migrate the older relation format.
      const owns = item => item?.isNote() && !item.deleted && item.parentID === parent.id && item.libraryID === parent.libraryID &&
        ['dc:source', 'dc:relation'].some(predicate => item.getRelationsByPredicate(predicate).includes(relation));
      let note = session.conversationNoteKey ? await Zotero.Items.getByLibraryAndKeyAsync(parent.libraryID, session.conversationNoteKey) : null;
      if (!owns(note)) note = (await Zotero.Items.getAsync(parent.getNotes())).find(owns);
      if (!note) {
        note = new Zotero.Item('note'); note.libraryID = parent.libraryID; note.parentID = parent.id;
      }
      if (note.getRelationsByPredicate('dc:relation').includes(relation)) note.removeRelation('dc:relation', relation);
      note.addRelation('dc:source', relation);
      const doc = Zotero.getMainWindow().document;
      const body = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
      body.append(this.markdown(this.core.conversationMarkdown(session), doc));
      note.setNote(body.innerHTML); await note.saveTx();
      return note.key;
    }
    sourceContext(session, turn) {
      if (!session) return null;
      const key = turn.sourceKey || session.attachmentKey;
      const paper = this.extractions.get(session.libraryID + '-' + key)?.paper;
      if (!paper) return { sourcePages: turn.sourcePages || 0 };
      if (!paper.pageTexts || (turn.sourcePages && paper.pages !== turn.sourcePages)) return { sourcePages: 0 };
      return { sourcePages: paper.pages, sections: paper.sections, figures: paper.figures };
    }
    async citationAttachment(session, sourceKey) {
      const item = await this.env.Zotero.Items.getByLibraryAndKeyAsync(session.libraryID, sourceKey || session.attachmentKey);
      if (!item?.isPDFAttachment() || item.deleted ||
          (item.id !== session.attachmentID && (!session.parentID || item.parentID !== session.parentID))) {
        throw new Error('这条引用对应的 PDF 附件已移动或不可用。');
      }
      return item;
    }
    async restoreSourceLinks(view, session, request) {
      const keys = new Set(session.turns.filter(t => t.answer).map(t => t.sourceKey || session.attachmentKey));
      for (const key of keys) {
        if (view.request !== request || view.session !== session || this.disposed) return;
        try {
          const item = await this.citationAttachment(session, key);
          await this.extract({ attachmentID: item.id, title: session.title });
        } catch (error) {
          this.env.Zotero.debug('Yuewei: reference index unavailable for attachment ' + key + ': ' + error.message);
          continue;
        }
        if (view.request === request && view.session === session && !this.disposed) this.update(view);
      }
    }
    async extract(session, onStatus) {
      const attachment = await this.env.Zotero.Items.getAsync(session.attachmentID), path = await attachment.getFilePathAsync();
      if (!path || !await this.env.IOUtils.exists(path)) throw new Error('PDF 尚未下载到本机，或文件路径已失效。请先在 Zotero 中下载或重新定位附件。');
      const stat = await this.env.IOUtils.stat(path), fingerprint = path + ':' + stat.lastModified + ':' + stat.size;
      const cacheKey = this.core.sessionKey(attachment);
      const cached = this.extractions.get(cacheKey);
      if (cached?.fingerprint === fingerprint) return cached.paper || cached.pending;
      onStatus?.('正在提取 PDF 全文…');
      const entry = { fingerprint };
      entry.pending = this.extractPaper(attachment, session.title);
      this.extractions.set(cacheKey, entry);
      try {
        entry.paper = await entry.pending;
        return entry.paper;
      } catch (error) {
        if (this.extractions.get(cacheKey) === entry) this.extractions.delete(cacheKey);
        throw error;
      } finally { delete entry.pending; }
    }
    async extractPaper(attachment, title) {
      const result = await this.env.Zotero.PDFWorker.getFullText(attachment.id, null, true);
      if (!result?.text || result.text.trim().length < 20) throw new Error('这个 PDF 没有可提取的正文，可能是扫描件。请先进行 OCR，再重新分析。');
      if (result.totalPages && result.extractedPages < result.totalPages) throw new Error(`只提取到 ${result.extractedPages}/${result.totalPages} 页，未发送不完整正文。请检查 PDF。`);
      const pageTexts = this.env.YueweiSources.splitPages(result);
      return { title, text: result.text, pages: result.totalPages || result.extractedPages || null,
        pageTexts, sections: pageTexts ? this.env.YueweiSources.buildSectionIndex(pageTexts) : null,
        figures: pageTexts ? this.env.YueweiSources.buildFigureIndex(pageTexts) : null, attachmentKey: attachment.key,
        compare: this.isCompare(attachment) };
    }
    isCompare(attachment) {
      const pattern = this.env.YueweiSources.compareFile;
      return pattern.test(attachment.attachmentFilename || '') || pattern.test(attachment.getField('title') || '');
    }
    async preparePaper(session, onStatus) {
      const source = await this.extract(session, onStatus);
      if (!source.compare && session.parentID && source.pageTexts) {
        const { Items } = this.env.Zotero;
        const parent = await Items.getAsync(session.parentID);
        const candidates = await Items.getAsync(parent?.getAttachments() || []);
        const comparisons = candidates.filter(item => !item.deleted && item.isPDFAttachment() && this.isCompare(item));
        for (const candidate of comparisons) {
          try {
            const paper = await this.extract({ attachmentID: candidate.id, title: session.title });
            if (this.env.YueweiSources.sameEdition(source.pageTexts, paper.pageTexts)) return paper;
          }
          catch (_) { /* A missing or unreadable translation must not prevent reading the original. */ }
        }
      }
      return source;
    }
    async openSource(view, turnID, pageNumber, quote, section, figure, topic) {
      const { session, win, request } = view;
      const click = ++view.sourceRequest;
      const current = () => click === view.sourceRequest && request === view.request && view.session === session && this.views.has(view) && !this.disposed;
      const turn = session?.turns.find(value => value.id === turnID);
      if (!turn || !Number.isInteger(pageNumber) || pageNumber < 1 || (turn.sourcePages && pageNumber > turn.sourcePages)) {
        throw new Error('这条引用的 PDF 页码无法核验。');
      }
      const { Zotero, YueweiSources } = this.env;
      const source = await this.citationAttachment(session, turn.sourceKey);
      const paper = await this.preparePaper({ ...session, attachmentID: source.id });
      if (!current()) return '';
      if (turn.sourcePages && paper.pages !== turn.sourcePages) throw new Error('附件的页数已变化，请重新生成引用。');
      if (!paper.pageTexts || pageNumber > paper.pages) throw new Error('这条引用的 PDF 页码无法核验。');
      if (section && !paper.sections?.[section]) throw new Error('当前 PDF 无法唯一确定 §' + section + ' 的位置。');
      if (figure && !paper.figures?.[figure]) throw new Error('当前 PDF 无法唯一确定这条图表引用的位置。');
      const ref = YueweiSources.resolveReference(paper, { page: pageNumber, quote, section, figure, topic });
      const pageIndex = ref.page - 1;
      const target = await this.citationAttachment(session, paper.attachmentKey);
      if (!current()) return '';
      const main = Zotero.getMainWindow();
      this.docks.get(main)?.keepDiscussion(target.id, view.item?.id || session.attachmentID);
      const activeReader = win.reader || Zotero.Reader.getByTabID(win.Zotero_Tabs?.selectedID);
      let reader = activeReader?.itemID === target.id ? activeReader : await Zotero.Reader.open(target.id, { pageIndex });
      for (let attempt = 0; !reader && current() && attempt < 30; attempt++) {
        await new Promise(resolve => this.env.setTimeout(resolve, 100));
        reader = Zotero.Reader.getByTabID(main.Zotero_Tabs?.selectedID);
        if (reader?.itemID !== target.id) reader = null;
      }
      if (!current()) return '';
      if (!reader) throw new Error('未能打开引用对应的 PDF。');
      await reader._initPromise;
      const pdfView = reader._internalReader?._primaryView;
      await pdfView?.initializedPromise;
      if (!current()) return '';
      const resolved = await this.sourcePosition(pdfView, ref, figure, paper.compare);
      if (!current()) return '';
      await reader.navigate(resolved.location);
      return current() ? resolved.notice : '';
    }
    async sourcePosition(pdfView, ref, figure, compare) {
      const pageIndex = ref.page - 1;
      const label = '第 ' + ref.page + ' 页';
      const fallback = { location: { pageIndex }, notice: '已定位到' + label };
      let pageData = pdfView?._pdfPages?.[pageIndex];
      if (!pageData?.chars || !pageData.viewBox) {
        try { await pdfView?._ensureBasicPageData?.(pageIndex); }
        catch (_) { return fallback; }
        pageData = pdfView?._pdfPages?.[pageIndex];
      }
      if (!pageData?.chars || !pageData.viewBox) return fallback;
      const box = Array.from(pageData.viewBox);
      const chars = Array.from(pageData.chars, char => ({ c: char.c, ignorable: char.ignorable, rect: char.rect && Array.from(char.rect) }));
      const result = this.env.YueweiSources.locate({ view: box, pageNumber: ref.page }, chars, ref.quote, compare);
      if (!result.exact) {
        return result.destination ? { location: { dest: result.destination }, notice: label + ' · 已定位到中文栏' } : fallback;
      }
      let rects = result.rects;
      let detail = ref.kind === 'section' ? '已定位章节标题' : ref.kind === 'caption' ? '已定位图表标题' :
        result.chinese ? '已高亮相关中文段落' : '已高亮相关正文';
      if (ref.kind === 'caption' && figure?.startsWith('figure:')) {
        try {
          const frame = pdfView._iframeWindow;
          const ops = frame?.pdfjsLib?.OPS;
          if (ops) {
            const page = await frame.PDFViewerApplication.pdfDocument.getPage(ref.page);
            const image = this.env.YueweiFigurePosition.find(box, rects, await page.getOperatorList(), ops, compare);
            if (image) { rects = [image]; detail = '已定位到图像'; }
          }
        } catch (_) { /* Keep the verified caption when image bounds are unavailable. */ }
      }
      return { location: { position: { pageIndex, rects } }, notice: label + ' · ' + detail };
    }
    async showPane(win, item) {
      if (!this.docks.has(win)) this.loadWindow(win);
      const dock = this.docks.get(win);
      if (!dock) throw new Error('当前窗口暂不支持阅微面板，请在 Zotero 主窗口打开。');
      await dock.show(item);
      if (this.getConfig().model && !this.activeModels.length && !dock.loadingModels) {
        dock.loadingModels = this.fetchModels(this.getConfig(), win).catch(error => dock.view.ui.toast(error.message)).finally(() => { dock.loadingModels = null; });
      }
    }
    hidePane(win) { this.docks.get(win)?.hide(); }
    async togglePane(win, item) {
      if (this.docks.get(win)?.open) this.hidePane(win);
      else await this.showPane(win, item);
    }
    async run(item, task, win, question) {
      const session = await this.sessionFor(item);
      await this.showPane(win, item);
      // Zotero may skip onRender when an attachment was added to the same item.
      // Bind the resolved PDF explicitly when a context-menu command starts.
      for (const view of this.views) {
        if (!view.settingsOnly && view.win === win &&
          (view.item?.id === session.attachmentID || view.item?.id === session.parentID)) {
          if (view.session !== session) view.request++;
          view.session = session; view.error = ''; this.update(view);
        }
      }
      if (this.jobs.has(session.id)) { this.refresh(session.id); throw new Error('这篇论文正在生成回答。可以先停止，再选择另一个任务。'); }
      const config = this.getConfig();
      if (!config.model) {
        const view = [...this.views].find(value => value.session?.id === session.id && value.win === win);
        if (view) { await view.ui.settings(true); view.ui.toast('先填写 API 地址和模型，再选择阅读任务。'); }
        else this.env.Zotero.Utilities.Internal.openPreferences('yuewei-preferences');
        return;
      }
      question = task === 'chat' ? question?.trim() : this.core.tasks[task]?.prompt;
      if (!question) throw new Error('请输入问题或选择阅读任务。');
      let key = '';
      const controller = new win.AbortController();
      const job = { controller, win, status: '正在准备论文上下文…', timer: null, saveTimer: null, lastNoteSave: Date.now() };
      job.finished = new Promise(resolve => { job.resolve = resolve; });
      this.jobs.set(session.id, job); session.error = ''; this.refresh(session.id);
      for (const view of this.views) if (view.session?.id === session.id) view.error = '';
      let turn;
      const checkpoint = () => { this.refresh(session.id); job.timer = null; };
      try {
        turn = { id: this.env.Zotero.Utilities.randomString(16), task, question, answer: '', status: 'pending', model: config.model, reasoningEffort: config.reasoningEffort, createdAt: new Date().toISOString() };
        session.turns.push(turn); await this.save(session);
        key = await this.getKey(this.chatRealm(config.endpoint));
        const paper = await this.preparePaper(session, status => { job.status = status; this.refresh(session.id); });
        session.pages = paper.pages; session.characters = paper.text.length;
        if (paper.pageTexts) { turn.sourcePages = paper.pages; turn.sourceKey = paper.attachmentKey; }
        if (controller.signal.aborted) throw new win.DOMException('已停止', 'AbortError');
        const messages = this.core.buildMessages({ paper, history: session.turns.slice(0, -1), question, instructions: config.instructions, template: config.template });
        job.status = '模型正在阅读与组织回答…'; this.refresh(session.id);
        const result = await this.core.chat({ ...config, key, messages, signal: controller.signal, Decoder: win.TextDecoder, fetchImpl: win.fetch.bind(win),
          onDelta: (delta, answer) => {
            turn.answer = answer; job.status = '正在回答…';
            if (!job.timer) job.timer = this.env.setTimeout(checkpoint, 240);
            if (!job.saveTimer) job.saveTimer = this.env.setTimeout(() => {
              job.saveTimer = null;
              const note = Date.now() - job.lastNoteSave >= 8000;
              if (note) job.lastNoteSave = Date.now();
              this.save(session, { note });
            }, 1200);
          }
        });
        turn.answer = result.answer; turn.status = 'complete'; turn.finishReason = result.finishReason;
      }
      catch (error) {
        if (turn) turn.status = controller.signal.aborted ? 'stopped' : 'error';
        if (!controller.signal.aborted) session.error = key ? error.message.split(key).join('[密钥已隐藏]') : error.message;
      }
      finally {
        if (job.timer) this.env.clearTimeout(job.timer);
        if (job.saveTimer) this.env.clearTimeout(job.saveTimer);
        try {
          await this.save(session);
          if (this.canWriteObsidian(turn) && this.getConfig().obsidianVault) {
            try { await this.writeObsidianNote(session.id, turn.id); }
            catch (_) { /* The answer stays available and its export error can be retried. */ }
          }
        } finally {
          this.jobs.delete(session.id);
          job.resolve();
          this.refresh(session.id);
        }
      }
      return session;
    }
    async saveNote(session) {
      if (!session?.parentID) throw new Error('请先将独立 PDF 关联到文献条目，再保存子笔记；也可以直接导出 Markdown。');
      const parent = await this.env.Zotero.Items.getAsync(session.parentID);
      const library = this.env.Zotero.Libraries.get(parent.libraryID);
      if (!library.editable) throw new Error('当前文献库没有写入权限，可以改为导出 Markdown。');
      const markdown = this.core.exportMarkdown(session), doc = this.env.Zotero.getMainWindow().document;
      const body = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div'); body.append(this.markdown(markdown, doc));
      const note = new this.env.Zotero.Item('note'); note.libraryID = parent.libraryID; note.parentID = parent.id;
      note.setNote(body.innerHTML); await note.saveTx();
      return note.id;
    }
    async export(session, win) {
      if (!session) throw new Error('请先选择论文。');
      const { FilePicker } = this.env.ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');
      const picker = new FilePicker(); picker.init(win, '导出阅读笔记', picker.modeSave);
      picker.defaultString = session.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 100) + '.md';
      picker.appendFilter('Markdown', '*.md');
      const result = await picker.show();
      if (result !== picker.returnOK && result !== picker.returnReplace) return false;
      await this.env.IOUtils.writeUTF8(picker.file, this.core.exportMarkdown(session)); return true;
    }
    showError(win, error) {
      const active = [...this.views].find(view => view.win === win && !view.settingsOnly);
      if (active) { active.error = error.message; this.update(active); active.ui.toast(error.message); }
      else this.env.Services.prompt.alert(win, '阅微', error.message);
    }
    async shutdown() {
      this.disposed = true;
      const running = [...this.jobs.values()];
      for (const job of running) job.controller.abort();
      await Promise.allSettled(running.map(job => job.finished));
      for (const view of [...this.views]) this.destroyView(view);
      for (const win of [...this.windows]) this.unloadWindow(win);
      for (const id of this.menuIDs) if (id) this.env.Zotero.MenuManager.unregisterMenu(id);
      if (this.notifierID) this.env.Zotero.Notifier.unregisterObserver(this.notifierID);
      this.env.Zotero.Reader.unregisterEventListener('renderToolbar', this.readerToolbar);
      for (const button of this.readerButtons) button.remove(); this.readerButtons.clear();
      this.env.Zotero.PreferencePanes.unregister('yuewei-preferences');
      await Promise.allSettled([...this.obsidianWrites.values()]);
      await Promise.allSettled([...this.saves.values()]);
    }
  }
  global.YueweiApp = YueweiApp;
})(this);
