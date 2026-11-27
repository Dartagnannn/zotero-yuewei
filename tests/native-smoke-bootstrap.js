// Loaded only in a separate, disposable Zotero test profile.
const base = YUEWEI_FIXTURE_BASE;
const report = { stages: [], passed: false };
const reportPath = PathUtils.join(base, 'report.json');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function record(stage, value) { report.stages.push({ stage, value }); await IOUtils.writeUTF8(reportPath, JSON.stringify(report, null, 2)); }
function check(value, message) { if (!value) throw new Error(message); }
async function waitUntil(predicate, message) {
  for (let i = 0; i < 120; i++) { if (await predicate()) return; await pause(75); }
  throw new Error(message);
}
function inputValue(root, name, value) {
  const input = root.querySelector(`[name="${name}"]`); input.value = value;
  input.dispatchEvent(new root.ownerDocument.defaultView.Event('input', { bubbles: true }));
}
function chooseModel(root, value) {
  const select = root.querySelector('[name="model"]'); select.value = value;
  check(select.value === value, 'Model is not available in the upstream picker: ' + value);
  select.dispatchEvent(new root.ownerDocument.defaultView.Event('change', { bubbles: true }));
}
async function saveForm(root) {
  root.querySelector('.yw-toast').textContent = '';
  root.querySelector('[data-action="save-settings"]').click();
  await waitUntil(() => root.querySelector('.yw-toast').textContent === '设置已保存', 'Settings form did not save');
}
function selectTemplateFile(root, file) {
  const win = root.ownerDocument.defaultView, transfer = new win.DataTransfer();
  if (file) transfer.items.add(file);
  const input = root.querySelector('.yw-template-file'); input.files = transfer.files;
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
}

async function openSettings() {
  const win = Zotero.Utilities.Internal.openPreferences('yuewei-preferences');
  for (let i = 0; i < 100; i++) {
    const root = win.document.getElementById('yw-preferences');
    if (root?.querySelector('[name="endpoint"]')?.value && !root.querySelector('.yw-settings').hidden) return { win, root };
    await pause(100);
  }
  throw new Error('Native preferences page did not mount its API form');
}

async function checkInstalledThemes(pane, app) {
  const original = pane.dataset.theme;
  const preferences = await openSettings();
  const views = [pane, preferences.root];
  const ids = app.env.YueweiBuild.characters
    ? ['yuewei', 'asuka', 'shinji', 'rei', 'spider', 'strange'] : ['yuewei'];
  const selected = id => '[data-theme-id="' + id + '"]';
  const tested = [];
  try {
    check(views[0] !== views[1] && ids.includes(original), 'Expected separate views with an installed theme');
    for (const root of views) {
      const field = root.querySelector('.yw-appearance');
      const options = Array.from(field.querySelectorAll('[data-theme-id]'), option => option.value);
      check(field.hidden === (ids.length === 1), 'Theme picker visibility differs from the installed edition');
      const expected = ids.length === 1 ? [] : ids;
      check(JSON.stringify(options) === JSON.stringify(expected), 'Unexpected available theme choices');
    }
    for (const id of [...ids.filter(id => id !== original), original]) {
      if (ids.length > 1) {
        preferences.root.querySelector(selected(id)).click();
        await waitUntil(() => Zotero.Prefs.get('extensions.yuewei.theme', true) === id &&
          views.every(root => root.dataset.theme === id && root.querySelector(selected(id)).checked),
          'Theme preference or an open view failed to switch to ' + id);
      }
      const path = 'chrome://yuewei/content/assets/' + (id === 'yuewei' ? 'yuewei-cover.svg' : 'characters/' + id + '.webp');
      for (const root of views) {
        const win = root.ownerDocument.defaultView;
        const hero = root.querySelector('.yw-hero-art');
        check(root.dataset.theme === id && win.getComputedStyle(hero).backgroundImage.includes(path),
          'Displayed banner does not match the selected theme in both views: ' + id);
      }
      const image = new preferences.win.Image();
      image.src = path;
      await image.decode();
      check(image.naturalWidth > 0 && image.naturalHeight > 0, 'Cannot decode installed artwork for ' + id);
      tested.push({ id, width: image.naturalWidth, height: image.naturalHeight });
    }
    check(views.every(root => root.dataset.theme === original), 'Original theme was not restored');
    await record('installedThemes', { pickerHidden: ids.length === 1, restored: original, tested });
  } finally {
    preferences.win.close();
  }
}

async function run() {
  try {
    await Zotero.initializationPromise;
    await Zotero.uiReadyPromise;
    check(Zotero.DataDirectory.dir.toLowerCase() === PathUtils.join(base, 'data').toLowerCase(), 'Test refused: unexpected data directory');
    await record('dataDirectory', Zotero.DataDirectory.dir);
    for (let i = 0; i < 120 && !Zotero.Yuewei?.ready; i++) await pause(250);
    const app = Zotero.Yuewei;
    check(app?.ready, 'Yuewei did not finish startup');
    await record('pluginReady', { paneID: app.paneID, menus: app.menuIDs });
    const win = Zotero.getMainWindow();
    win.resizeTo(1460, 1000);
    await app.setKey('');
    app.setRuntimeSettings({ reasoningEffort: '' });
    Zotero.Prefs.set('extensions.yuewei.model', '', true);
    const settings = await openSettings();
    const form = settings.root;
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/v1');
    inputValue(form, 'apiKey', 'local-only-fixture-key');
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'success', 'Models did not load automatically with the unsaved API key');
    const ids = [...form.querySelector('[name="model"]').options].map(option => option.value).filter(Boolean);
    check(ids.length === 16 && new Set(ids).size === ids.length, 'Upstream models were lost or duplicated');
    check(!await app.getKey(), 'Model discovery unexpectedly saved the draft API key');
    chooseModel(form, 'local-integration-fixture');
    inputValue(form, 'modelFilter', 'fixture-other');
    check(form.querySelector('.yw-model-count').textContent.startsWith('2 /'), 'Model search did not filter the upstream list');
    inputValue(form, 'modelFilter', 'no-match-in-fixture');
    check(form.querySelector('[name="model"]').value === 'local-integration-fixture', 'Search lost the selected model');
    inputValue(form, 'modelFilter', '');
    inputValue(form, 'apiKey', 'invalid-fixture-key');
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'error', 'Invalid key did not report an authentication error');
    check(form.querySelector('.yw-model-status').textContent.includes('401'), 'Authentication error is unclear');
    inputValue(form, 'apiKey', 'local-only-fixture-key');
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'success', 'Valid draft key did not restore the model list');
    chooseModel(form, 'local-integration-fixture');
    await saveForm(form);
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/slow/v1');
    inputValue(form, 'apiKey', 'slow-fixture-key');
    form.querySelector('[data-model-action="refresh"]').click(); await pause(120);
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/v1');
    form.querySelector('[data-model-action="refresh"]').click();
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'success', 'Refresh with the new endpoint failed');
    await pause(800);
    check(![...form.querySelector('[name="model"]').options].some(option => option.value === 'stale-model-must-not-appear'), 'An old upstream response overwrote the current model list');
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/no-list/v1');
    inputValue(form, 'apiKey', 'unlisted-fixture-key');
    form.querySelector('[data-model-action="refresh"]').click();
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'error', 'Missing model route was not reported');
    check(form.querySelector('.yw-model-status').textContent.includes('手动输入'), 'Missing model route did not offer the manual fallback');
    form.querySelector('[data-model-action="manual"]').click();
    inputValue(form, 'customModel', 'manual-fixture-alias');
    await saveForm(form);
    check(app.getConfig().model === 'manual-fixture-alias', 'Manual model fallback was not saved');
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/empty/v1');
    form.querySelector('[data-model-action="refresh"]').click();
    await waitUntil(() => form.querySelector('.yw-model-status').textContent.includes('401'), 'A new upstream did not receive an anonymous request');
    inputValue(form, 'apiKey', 'empty-fixture-key');
    form.querySelector('[data-model-action="refresh"]').click();
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'error', 'Empty model list was not reported');
    check(form.querySelector('.yw-model-status').textContent.includes('列表为空'), 'Empty model list has no useful explanation');
    inputValue(form, 'endpoint', 'http://127.0.0.1:38591/v1/chat/completions');
    form.querySelector('[data-model-action="refresh"]').click();
    await waitUntil(() => form.querySelector('.yw-model-status').dataset.state === 'success', 'Full chat endpoint could not retrieve models with the saved key');
    form.querySelector('[data-model-action="manual"]').click();
    chooseModel(form, 'local-integration-fixture');
    await record('modelDiscovery', { autoFetch: true, unsavedKey: true, count: ids.length, search: true, authenticationError: true, staleResponseIgnored: true, manualFallback: true, emptyListError: true, fullChatEndpoint: true });
    form.querySelector('.yw-template-details').open = true;
    const templatePath = PathUtils.join(base, '阅读模板.md');
    const templateText = (await IOUtils.readUTF8(templatePath)).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    selectTemplateFile(form, await settings.win.File.createFromFileName(templatePath));
    await waitUntil(() => form.querySelector('.yw-template-status').dataset.state === 'imported', 'Markdown file was not imported through the native file input');
    check(form.querySelector('[name="template"]').value === templateText, 'Template import lost Chinese, YAML or indentation');
    selectTemplateFile(form, new settings.win.File(['invalid'], 'paper.pdf'));
    await waitUntil(() => form.querySelector('.yw-template-status').dataset.state === 'error', 'Invalid template extension was not reported');
    check(form.querySelector('[name="template"]').value === templateText, 'Failed import replaced the existing template');
    selectTemplateFile(form, null);
    check(form.querySelector('[name="template"]').value === templateText, 'Cancelling the picker cleared the existing template');
    const editedTemplate = templateText + '\n## 我的补充\n继续核对证据。\n';
    inputValue(form, 'template', editedTemplate);
    settings.root.querySelector('[name="motion"]').checked = false;
    await saveForm(form);
    check(app.getConfig().model === 'local-integration-fixture', 'Model was not saved by the preferences UI');
    check(!!await app.getKey(), 'Secret storage failed');
    settings.root.querySelector('[data-action="test"]').click();
    for (let i = 0; i < 100 && !/成功|失败/.test(settings.root.querySelector('.yw-test-result').textContent); i++) await pause(100);
    check(settings.root.querySelector('.yw-test-result').textContent.includes('连接成功'), 'Connection test failed through the native form');
    settings.win.close(); await pause(200);
    const reopened = await openSettings();
    check(reopened.root.querySelector('[name="endpoint"]').value === 'http://127.0.0.1:38591/v1/chat/completions', 'Saved endpoint was not restored');
    check(reopened.root.querySelector('[name="model"]').value === 'local-integration-fixture', 'Saved model was not restored');
    check(reopened.root.querySelector('[name="apiKey"]').value === '' && reopened.root.querySelector('[name="apiKey"]').placeholder.includes('已保存'), 'Saved key state was not restored safely');
    await waitUntil(() => reopened.root.querySelector('.yw-model-status').dataset.state === 'success', 'Saved key did not automatically refresh the upstream models after reopening');
    check(reopened.root.querySelector('[name="model"]').value === 'local-integration-fixture', 'Automatic refresh did not preserve the selected model');
    check(reopened.root.querySelector('[name="template"]').value === editedTemplate && app.getConfig().templateName === '阅读模板.md', 'Imported template or filename did not survive save and reopen');
    await record('templateImport', { nativeFileInput: true, diskFile: true, chineseAndYaml: true, editable: true, failedImportPreserved: true, cancellationPreserved: true, savedAndRestored: true });
    const field = reopened.root.querySelector('[name="endpoint"]').getBoundingClientRect();
    check(field.width > 100 && field.height > 20, 'API input is not visible in the native settings page');
    check(reopened.root.querySelectorAll('.yw-settings').length === 1, 'Preferences form mounted more than once');
    await record('apiSettings', { nativeForm: true, save: true, connectionTest: true, reopened: true, visibleInput: true });
    reopened.win.close(); await pause(200);
    const item = new Zotero.Item('journalArticle'); item.libraryID = Zotero.Libraries.userLibraryID;
    item.setField('title', '阅微集成测试：合成论文'); await item.saveTx();
    const attachment = await Zotero.Attachments.importFromFile({ file: PathUtils.join(base, 'fixture.pdf'), parentItemID: item.id });
    await win.ZoteroPane.selectItem(item.id);
    await pause(500);
    await record('attachment', { id: attachment.id, key: attachment.key });
    const toolbar = win.document.getElementById('yuewei-toolbar-button');
    check(toolbar?.parentElement.id === 'zotero-tabs-toolbar', 'Permanent top-right toolbar button is missing');
    toolbar.doCommand();
    await waitUntil(() => app.docks.get(win)?.open && app.docks.get(win).view.session?.id, 'Toolbar button did not open the discussion panel');
    toolbar.doCommand();
    await waitUntil(() => !app.docks.get(win).open, 'Toolbar button did not close the discussion panel');
    await record('toolbar', { topRight: true, opens: true, closes: true });
    await record('buildingMenu', 'Starting native menu construction');
    await win.ZoteroPane.buildItemContextMenu();
    const menu = win.document.querySelector('#zotero-itemmenu [data-l10n-id="yuewei-pre"]');
    check(menu, 'Native library context-menu entry missing');
    await win.document.l10n.translateElements([menu]);
    check(menu.getAttribute('label') === '论文预读', 'Native menu label not translated');
    await record('nativeMenu', { label: menu.getAttribute('label'), direct: menu.parentElement.id === 'zotero-itemmenu' });
    const session = await app.sessionFor(item);
    menu.doCommand();
    for (let i = 0; i < 150 && !session.turns.length && !session.error; i++) await pause(60);
    if (app.jobs.get(session.id)) await app.jobs.get(session.id).finished;
    check(session.turns.at(-1)?.status === 'complete', 'Pre-read failed: ' + session.error);
    check(session.turns.at(-1).answer.includes('这篇论文到底'), 'Pre-read answer missing');
    check(session.pages === 2, 'Full PDF was not extracted');
    await pause(250);
    const pane = win.document.querySelector('.yw-root');
    check(pane && pane.querySelector('.yw-prose')?.textContent.includes('合成论文'), 'Native panel did not render answer');
    check(pane.querySelector('math'), 'Formula was not rendered as MathML');
    check(app.docks.get(win).open && pane.getBoundingClientRect().height > 500, 'The discussion panel collapsed after answering');
    const taskToggle = pane.querySelector('[data-menu-toggle="tasks"]'), actionToggle = pane.querySelector('[data-menu-toggle="actions"]');
    const taskMenu = pane.querySelector('[data-menu="tasks"]'), actionMenu = pane.querySelector('[data-menu="actions"]');
    check(taskMenu.hidden && actionMenu.hidden, 'Tool groups should be collapsed by default');
    check(taskMenu.querySelectorAll('button').length === 4 && actionMenu.querySelectorAll('button').length === 4, 'Menu entries were lost');
    taskToggle.click(); check(!taskMenu.hidden && taskToggle.getAttribute('aria-expanded') === 'true', 'Reading menu did not open');
    check(taskMenu.getBoundingClientRect().width > 200, 'Reading menu is not visibly laid out');
    taskToggle.click(); check(taskMenu.hidden && taskToggle.getAttribute('aria-expanded') === 'false', 'Second click did not collapse reading menu');
    actionToggle.click(); check(!actionMenu.hidden, 'Notes menu did not open');
    actionToggle.click(); check(actionMenu.hidden, 'Second click did not collapse notes menu');
    taskToggle.click(); actionToggle.click();
    check(taskMenu.hidden && !actionMenu.hidden, 'Opening a second menu did not close the first');
    actionToggle.focus(); actionToggle.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check(actionMenu.hidden && win.document.activeElement === actionToggle, 'Escape did not close the menu and retain keyboard focus');
    taskToggle.click(); pane.querySelector('.yw-transcript').dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true }));
    check(taskMenu.hidden, 'Clicking outside a menu did not dismiss it');
    await checkInstalledThemes(pane, app);
    await record('collapsibleMenus', { initiallyClosed: true, readingCount: 4, actionCount: 4, repeatedClick: true, exclusiveOpening: true, escapeAndFocus: true, outsideDismissal: true, artworkLoaded: true });
    await record('preRead', { characters: session.characters, answerLength: session.turns.at(-1).answer.length, nativePanel: true, math: true });
    const relation = 'https://yuewei.invalid/conversations/' + attachment.key;
    const autoNotes = async () => (await Zotero.Items.getAsync(item.getNotes())).filter(note => note.getRelationsByPredicate('dc:source').includes(relation));
    let automatic = await autoNotes();
    check(automatic.length === 1 && automatic[0].getNoteTitle() === 'AI 精读', 'Automatic AI 精读 child note is missing or duplicated');
    const autoNoteID = automatic[0].id;
    check(automatic[0].getNote().includes(session.turns[0].question.slice(0, 20)) && automatic[0].getNote().includes('这篇论文到底'), 'Automatic note lost the user question or answer');
    check(pane.querySelector('.yw-save-state').textContent.includes('已自动保存'), 'Automatic saving status is not visible');
    const unrelated = new Zotero.Item('note'); unrelated.libraryID = item.libraryID; unrelated.parentID = item.id;
    unrelated.setNote('<h1>AI 精读</h1><p>USER_NOTE_MUST_SURVIVE</p>'); await unrelated.saveTx();
    delete session.conversationNoteKey; await app.save(session);
    check((await autoNotes()).length === 1 && (await autoNotes())[0].id === autoNoteID, 'Missing local note key created a duplicate child note');
    check(unrelated.getNote().includes('USER_NOTE_MUST_SURVIVE'), 'An unrelated note with the same title was overwritten');
    automatic[0].removeRelation('dc:source', relation); automatic[0].addRelation('dc:relation', relation); await automatic[0].saveTx();
    delete session.conversationNoteKey; await app.save(session);
    check((await autoNotes()).length === 1 && (await autoNotes())[0].id === autoNoteID && !automatic[0].getRelationsByPredicate('dc:relation').includes(relation), 'Legacy note migration lost its identity or kept an invalid related-item link');
    await record('automaticNote', { autoNoteID, allQuestionsAndAnswers: true, stableIdentity: true, sameTitleUserNotePreserved: true });
    const view = [...app.views].find(value => !value.settingsOnly && value.win === win);
    await view.ui.settings(true);
    await waitUntil(() => pane.querySelector('.yw-model-status').dataset.state === 'success', 'Sidebar settings did not retrieve the upstream models');
    chooseModel(pane, 'fixture-other-2');
    await saveForm(pane);
    check(pane.querySelector('.yw-settings').hidden && app.getConfig().model === 'fixture-other-2', 'Sidebar did not save the chosen model and return to the conversation');
    await record('sidebarModelPicker', { fetched: true, selected: true, saved: true });
    const footerModel = pane.querySelector('[name="chatModel"]');
    check(footerModel.options.length >= 16, 'Composer model selector has no upstream models');
    footerModel.value = 'fixture-other-10'; footerModel.dispatchEvent(new win.Event('change', { bubbles: true }));
    const effort = pane.querySelector('[name="reasoningEffort"]'); effort.value = 'high'; effort.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(app.getConfig().model === 'fixture-other-10' && app.getConfig().reasoningEffort === 'high', 'Composer controls did not save the runtime selection');
    await app.run(attachment, 'chat', win, '接着解释跳跃连接');
    check(session.turns.length === 2 && session.turns.at(-1).status === 'complete', 'Attachment follow-up did not reuse the discussion');
    await record('followUp', session.turns.length);
    const stop = app.run(item, 'chat', win, 'STOP_FIXTURE');
    for (let i = 0; i < 100 && !session.turns.at(-1)?.answer?.startsWith('用于检查'); i++) await pause(40);
    const transcript = pane.querySelector('.yw-transcript');
    const newest = transcript.querySelector('.yw-latest-turn');
    check(newest && Math.abs(newest.getBoundingClientRect().top - transcript.getBoundingClientRect().top) < 10, 'New answer was not aligned to its start');
    transcript.scrollTop = Math.max(0, transcript.scrollTop - 43);
    const readingPosition = transcript.scrollTop;
    let saveMutations = 0;
    const observer = new win.MutationObserver(records => { saveMutations += records.length; });
    observer.observe(pane.querySelector('.yw-save-state'), { attributes: true, childList: true, subtree: true });
    const checkpointPath = PathUtils.join(app.baseDir, session.id + '.json');
    await waitUntil(async () => {
      const value = JSON.parse(await IOUtils.readUTF8(checkpointPath));
      return value.turns.at(-1)?.status === 'pending' && value.turns.at(-1).answer.length > 0;
    }, 'Streaming answer was not checkpointed before completion');
    check(app.jobs.has(session.id), 'The checkpoint was saved only after generation finished');
    // A sustained response also updates the same child note while still streaming.
    for (let i = 0; i < 150 && !(await autoNotes())[0].getNote().includes('用于检查停止功能的回答'); i++) await pause(75);
    check((await autoNotes())[0].getNote().includes('用于检查停止功能的回答') && app.jobs.has(session.id), 'Child note was not updated during generation');
    await record('streamCheckpoint', { beforeCompletion: true, local: true, childNote: true });
    check(!footerModel.disabled && !effort.disabled, 'Runtime controls became unavailable while generating');
    footerModel.value = 'fixture-other-2'; footerModel.dispatchEvent(new win.Event('change', { bubbles: true }));
    effort.value = 'low'; effort.dispatchEvent(new win.Event('change', { bubbles: true }));
    await pause(100);
    check(Math.abs(transcript.scrollTop - readingPosition) < 2, 'Streaming or effort change moved the reading position');
    observer.disconnect();
    check(saveMutations === 0, 'Save status was unnecessarily rewritten during stream checkpoints or effort change');
    await record('stableReading', { firstAlignment: true, manualScrollRetained: true, saveStateMutations: saveMutations });
    app.jobs.get(session.id)?.controller.abort(); await stop;
    check(session.turns.at(-1).status === 'stopped' && session.turns.at(-1).answer.length > 0, 'Stop did not preserve partial content');
    await record('stop', 'Partial answer preserved');
    actionToggle.click(); pane.querySelector('[data-task="notes"]').click();
    await waitUntil(() => session.turns.length === 4, 'Notes menu did not dispatch its selected task');
    if (app.jobs.get(session.id)) await app.jobs.get(session.id).finished;
    check(actionMenu.hidden, 'Selecting an action did not collapse its menu');
    check(session.turns.at(-1).status === 'complete', 'Notes synthesis failed: ' + session.error);
    const noteID = await app.saveNote(session), note = await Zotero.Items.getAsync(noteID);
    check(note.parentID === item.id && note.getNote().includes('合成论文阅读笔记'), 'Zotero child note was not saved');
    await record('notes', { noteID, markdown: app.core.exportMarkdown(session).slice(0, 80) });
    await win.ZoteroPane.selectItem(noteID);
    await waitUntil(() => app.docks.get(win).view.item?.id === item.id && app.docks.get(win).view.session?.id === session.id, 'Selecting a saved child note lost the current discussion');
    check(app.docks.get(win).open && !app.docks.get(win).element.hidden, 'Saving or selecting a note collapsed the discussion');
    const savedPath = PathUtils.join(app.baseDir, session.id + '.json');
    const saved = JSON.parse(await IOUtils.readUTF8(savedPath)); check(saved.turns.length === 4, 'Discussion was not persisted');
    automatic = await autoNotes();
    check(automatic.length === 1 && automatic[0].id === autoNoteID, 'More than one automatic note was created during follow-up');
    check(automatic[0].getNote().includes('接着解释跳跃连接') && automatic[0].getNote().includes('合成论文阅读笔记') && automatic[0].getNote().includes('四个问题'), 'Automatic note contains only the last synthesized answer');
    check(!!await IOUtils.exists(savedPath + '.bak'), 'A recoverable local backup was not created');
    // Exercise actual damaged-file recovery without touching the user profile.
    await IOUtils.writeUTF8(savedPath, '{broken fixture');
    app.sessions.delete(session.id); const reloaded = await app.sessionFor(attachment);
    check(reloaded.turns.length === 4, 'Discussion did not survive reload');
    check(reloaded.pages === 2 && reloaded.characters > 20, 'Paper metadata was not restored');
    check((await autoNotes()).length === 1, 'Backup recovery duplicated the automatic note');
    await record('persistence', { turns: reloaded.turns.length, malformedPrimaryRecovered: true, metadataRestored: true });
    const requests = await (await win.fetch('http://127.0.0.1:38591/requests')).json();
    const byQuestion = question => requests.findLast(r => r.stream && r.messages.at(-1).content.endsWith('\n本轮问题：\n' + question));
    const pre = byQuestion(app.core.tasks.pre.prompt);
    const follow = byQuestion('接着解释跳跃连接');
    for (const request of [pre, follow]) {
      const current = request?.messages.at(-1);
      check(current?.role === 'user' && ['FULLTEXT_MARKER', 'END_OF_SYNTHETIC_FULL_PAPER'].every(marker => current.content.includes(marker)), 'Current question is missing first or last page');
    }
    check(follow?.messages.some(m => m.role === 'assistant' && m.content.includes('这篇论文到底')), 'Follow-up context lost history');
    check(follow.model === 'fixture-other-10' && follow.reasoning_effort === 'high', 'Chat request did not use the model and reasoning strength chosen in the composer');
    const stoppedRequest = byQuestion('STOP_FIXTURE');
    check(stoppedRequest.model === 'fixture-other-10' && stoppedRequest.reasoning_effort === 'high', 'Changing controls altered an already running request');
    const notesRequest = byQuestion(app.core.tasks.notes.prompt);
    check(notesRequest.model === 'fixture-other-2' && notesRequest.reasoning_effort === 'low', 'Next request did not use controls changed during generation');
    check(notesRequest.messages[0].content.includes(editedTemplate), 'Imported Markdown template was not sent to the notes model');
    await record('runtimeControls', { model: true, reasoningStrength: true, enabledDuringGeneration: true, nextRequestUsesChange: true, templateInNotes: true });
    const modelRequests = await (await win.fetch('http://127.0.0.1:38591/model-requests')).json();
    check(modelRequests.some(request => request.path === '/v1/models' && request.authenticated), 'Model retrieval did not reach the authenticated upstream');
    check(modelRequests.some(request => request.path === '/empty/v1/models' && request.anonymous), 'No anonymous request reached the new upstream');
    check(!modelRequests.some(request => request.foreignFixture), 'A model list was requested with a different upstream’s key');
    await record('requestContext', 'Last PDF page and previous assistant answer both present');
    const reader = await Zotero.Reader.open(attachment.id);
    await reader._initPromise;
    await waitUntil(() => reader._iframeWindow?.document.querySelector('.yuewei-reader-toggle'), 'PDF reader toolbar entry is missing');
    reader._iframeWindow.document.querySelector('.yuewei-reader-toggle').click();
    await waitUntil(() => !app.docks.get(win).open, 'PDF toolbar could not close the panel');
    reader._iframeWindow.document.querySelector('.yuewei-reader-toggle').click();
    await waitUntil(() => app.docks.get(win).open && app.docks.get(win).view.item?.id === attachment.id, 'PDF toolbar did not open the current paper discussion');
    check(app.docks.get(win).view.session.turns.length === 4, 'Reader view did not reuse the saved discussion');
    await record('readerToolbar', { opens: true, closes: true, reusesDiscussion: true });
    const separate = await Zotero.Reader.open(attachment.id, null, { openInWindow: true, allowDuplicate: true });
    await separate._initPromise;
    await waitUntil(() => separate._iframeWindow?.document.querySelector('.yuewei-reader-toggle'), 'Separate PDF window toolbar entry is missing');
    separate._iframeWindow.document.querySelector('.yuewei-reader-toggle').click();
    await waitUntil(() => app.docks.get(separate._window)?.open && app.docks.get(separate._window).view.session?.id === session.id, 'Separate PDF window did not open the current discussion');
    check(app.docks.get(separate._window).element.getBoundingClientRect().height > 400, 'Separate PDF window discussion is not visible');
    const separateWindow = separate._window; separateWindow.close();
    await waitUntil(() => !app.docks.has(separateWindow), 'Reader window close did not clean up its panel');
    await record('separateReader', { opens: true, reusesDiscussion: true, visible: true, cleanedUp: true });
    win.Zotero_Tabs.select('zotero-pane'); await pause(200);
    await app.showPane(win); await pause(350);
    const send = win.document.querySelector('.yw-send').getBoundingClientRect();
    check(send.bottom <= win.innerHeight && send.top >= 0, 'Composer is outside the visible Zotero window');
    await record('layout', 'Composer remains visible in the native sidebar');
    const originalIO = app.env.IOUtils;
    try {
      app.env.IOUtils = { makeDirectory: (...args) => originalIO.makeDirectory(...args), writeUTF8: async () => { throw new Error('Fixture: disk unavailable'); } };
      check(await app.save(reloaded, { note: false }) === false && reloaded.persistence.localError, 'Disk write failure was silently reported as saved');
    }
    finally { app.env.IOUtils = originalIO; }
    const originalSync = app.syncConversationNote;
    try {
      app.syncConversationNote = async () => { throw new Error('Fixture: note unavailable'); };
      await app.save(reloaded);
      check(!reloaded.persistence.localError && reloaded.persistence.noteError, 'Note failure hid the successful local checkpoint');
      check(JSON.parse(await IOUtils.readUTF8(savedPath)).turns.length === 4, 'Note failure prevented local conversation persistence');
    }
    finally { app.syncConversationNote = originalSync; }
    await app.save(reloaded);
    check(!reloaded.persistence.localError && !reloaded.persistence.noteError, 'A successful retry did not clear the saving error');
    await record('saveFailureRecovery', { diskFailureVisible: true, noteFailureKeepsLocalCopy: true, retryRecovered: true });
    const standalone = await Zotero.Attachments.importFromFile({ file: PathUtils.join(base, 'fixture.pdf'), libraryID: item.libraryID });
    await app.run(standalone, 'chat', win, '独立 PDF 保存测试');
    const independent = await app.sessionFor(standalone);
    check(independent.turns.length === 1 && independent.persistence.noteState === 'local' && !independent.conversationNoteKey, 'Standalone PDF did not retain a local discussion');
    const secondItem = new Zotero.Item('journalArticle'); secondItem.libraryID = item.libraryID; secondItem.setField('title', '独立 PDF 关联测试'); await secondItem.saveTx();
    standalone.parentID = secondItem.id; await standalone.saveTx();
    const attached = await app.sessionFor(standalone);
    const childNotes = await Zotero.Items.getAsync(secondItem.getNotes());
    check(attached.turns.length === 1 && childNotes.length === 1 && childNotes[0].getNoteTitle() === 'AI 精读' && childNotes[0].getNote().includes('独立 PDF 保存测试'), 'Attaching a standalone PDF lost its history or failed to create its child note');
    check((await autoNotes()).length === 1, 'A separate PDF contaminated the original conversation');
    await win.ZoteroPane.selectItem(item.id); await app.showPane(win, attachment);
    await record('standalonePDF', { locallySaved: true, associatedLater: true, historyKept: true, independentConversation: true });
    taskToggle.click(); pane.querySelector('[data-task="guide"]').click();
    await waitUntil(() => reloaded.turns.length === 5, 'Reading menu did not dispatch the guide task');
    if (app.jobs.get(session.id)) await app.jobs.get(session.id).finished;
    check(reloaded.turns.at(-1).task === 'guide' && reloaded.turns.at(-1).status === 'complete' && taskMenu.hidden, 'Reading task did not finish or dismiss its menu');
    // Enable motion and cover cancellation when menus are toggled rapidly.
    Zotero.Prefs.set('extensions.yuewei.motion', true, true); app.refresh();
    taskToggle.click(); taskToggle.click(); taskToggle.click(); await pause(200);
    check(!taskMenu.hidden && taskToggle.getAttribute('aria-expanded') === 'true', 'Rapid toggles left an open menu hidden');
    taskToggle.click(); await pause(200);
    check(taskMenu.hidden, 'Animated menu did not finish closing');
    await record('menuDispatchAndMotion', { notesTask: true, readingTask: true, autoDismiss: true, rapidToggleSafe: true });
    const voiceInput = pane.querySelector('.yw-composer textarea');
    voiceInput.value = '原有草稿';
    const mic = pane.querySelector('[data-action="voice"]');
    Zotero.Prefs.clear('extensions.yuewei.transcriptionEndpoint', true);
    const voiceEndpoint = 'http://127.0.0.1:38591/voice/v1';
    const voiceFixtureRealm = app.voiceRealm(voiceEndpoint);
    await app.setKey('', voiceFixtureRealm);
    mic.click();
    await waitUntil(() => pane.querySelector('.yw-voice-details').open && !pane.querySelector('.yw-settings').hidden, 'Unconfigured microphone did not open voice settings');
    const voiceAddressInput = pane.querySelector('[name="transcriptionEndpoint"]');
    const voiceModelInput = pane.querySelector('[name="transcriptionModel"]');
    const voiceKeyInput = pane.querySelector('[name="voiceKey"]');
    voiceAddressInput.value = voiceEndpoint;
    voiceModelInput.value = 'whisper-1';
    const voiceStatus = pane.querySelector('.yw-voice-test-result');
    const testVoiceButton = pane.querySelector('[data-action="test-voice"]');
    testVoiceButton.click();
    await waitUntil(() => voiceStatus.textContent.includes('401'), 'Voice settings test reused a chat key or did not show the auth failure');
    voiceKeyInput.value = 'voice-only-fixture-key';
    testVoiceButton.click();
    await waitUntil(() => voiceStatus.textContent.includes('转写成功'), 'Bundled sample did not transcribe via separate service: ' + voiceStatus.textContent);
    check(!app.getConfig().transcriptionEndpoint, 'Testing voice unexpectedly saved the draft endpoint');
    pane.querySelector('[data-action="save-voice"]').click();
    await waitUntil(() => voiceStatus.textContent === '语音设置已保存。', 'Voice settings did not save: ' + voiceStatus.textContent);
    check(app.getConfig().transcriptionEndpoint === voiceEndpoint && !!await app.getKey(voiceFixtureRealm), 'Independent voice settings were not persisted');
    check(await app.getKey() === 'local-only-fixture-key', 'Voice settings overwrote the chat key');
    pane.querySelector('[data-action="back"]').click();
    await waitUntil(() => pane.querySelector('.yw-settings').hidden, 'Voice settings did not close');
    // Use a synthetic WAV to exercise the entire UI and upload without recording
    // the user's real microphone from the isolated fixture.
    const actualOpenRecorder = app.env.YueweiWindowsVoice.open;
    try {
      app.env.YueweiWindowsVoice.open = async () => ({
        stop: async () => new win.Blob([await IOUtils.read(PathUtils.join(base, 'dictation-fixture.wav'))], { type: 'audio/wav' })
      });
      mic.click();
      await waitUntil(() => mic.dataset.state === 'recording', 'Voice control did not enter recording state');
      mic.click();
      await waitUntil(() => voiceInput.value.includes('这里是语音转写测试。'), 'Voice transcription was not filled into the draft: ' + pane.querySelector('.yw-voice-status').textContent);
    }
    finally { app.env.YueweiWindowsVoice.open = actualOpenRecorder; }
    check(voiceInput.value === '原有草稿\n这里是语音转写测试。' && reloaded.turns.length === 5, 'Voice overwrote the draft or sent it automatically');
    voiceInput.value = '';
    await app.setKey('', voiceFixtureRealm);
    Zotero.Prefs.clear('extensions.yuewei.transcriptionEndpoint', true);
    await record('voice', { syntheticAudio: true, sampleButton: true, independentEndpointAndKey: true, multipartTranscription: true, editableDraft: true });

    const comparison = await Zotero.Attachments.importFromFile({ file: PathUtils.join(base, 'fixture.compare.pdf'), parentItemID: item.id });
    await app.run(attachment, 'chat', win, 'CITATION_FIXTURE');
    check(reloaded.turns.at(-1).sourceKey === comparison.key, 'Verified bilingual PDF was not selected for the answer');
    const links = pane.querySelectorAll('.yw-latest-turn .yw-source-link');
    check(links.length === 2, 'Citations were not rendered as clickable links');
    links[0].click();
    await waitUntil(() => /已高亮中文原文/.test(pane.querySelector('.yw-toast').textContent), 'Chinese quote was not highlighted: ' + pane.querySelector('.yw-toast').textContent);
    const bilingualReader = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
    check(bilingualReader?.itemID === comparison.id && app.docks.get(win).view.session.id === session.id, 'Opening a citation changed paper or discussion');
    links[1].click();
    await waitUntil(() => /已定位第 1 页中文侧/.test(pane.querySelector('.yw-toast').textContent), 'Page-only citation did not move to the Chinese side: ' + pane.querySelector('.yw-toast').textContent);
    await record('citations', { originalToBilingual: true, leftChineseHighlight: true, rightChinesePage: true, discussionPreserved: true });
    await IOUtils.writeUTF8(PathUtils.join(base, 'restart-fixture.json'), JSON.stringify({ itemID: item.id, attachmentID: attachment.id, sessionID: session.id, autoNoteID, turns: reloaded.turns }));
    await app.setKey('');
    report.passed = true; await IOUtils.writeUTF8(reportPath, JSON.stringify(report, null, 2));
  }
  catch (error) { report.error = String(error) + '\n' + (error?.stack || ''); await IOUtils.writeUTF8(reportPath, JSON.stringify(report, null, 2)); }
}
function startup() { setTimeout(run, 2000); }
function shutdown() {}
function install() {}
function uninstall() {}
