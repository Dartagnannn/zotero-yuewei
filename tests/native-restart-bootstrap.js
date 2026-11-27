// Runs only in the disposable native-smoke profile, across real process restarts.
const base = YUEWEI_FIXTURE_BASE;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(value, message) { if (!value) throw new Error(message); }
async function run() {
  const report = { passed: false };
  let stage = 'startup';
  try {
    await Zotero.initializationPromise; await Zotero.uiReadyPromise;
    check(Zotero.DataDirectory.dir.toLowerCase() === PathUtils.join(base, 'data').toLowerCase(), 'Unexpected data directory');
    stage = (await IOUtils.readUTF8(PathUtils.join(base, 'restart-stage.txt'))).trim();
    for (let i = 0; i < 120 && !Zotero.Yuewei?.ready; i++) await pause(250);
    const app = Zotero.Yuewei, win = Zotero.getMainWindow();
    check(app?.ready, 'Plugin did not start');
    const fixture = JSON.parse(await IOUtils.readUTF8(PathUtils.join(base, 'restart-fixture.json')));
    const attachment = await Zotero.Items.getAsync(fixture.attachmentID);
    const item = await Zotero.Items.getAsync(fixture.itemID);
    const session = await app.sessionFor(attachment);
    const relation = 'https://yuewei.invalid/conversations/' + attachment.key;
    const notes = () => Zotero.Items.getAsync(item.getNotes()).then(values => values.filter(value => value.getRelationsByPredicate('dc:source').includes(relation)));
    check((await notes()).length === 1 && (await notes())[0].id === fixture.autoNoteID, 'Restart duplicated or lost the automatic note');
    await win.ZoteroPane.selectItem(item.id); await app.showPane(win, attachment);
    await app.setKey('local-only-fixture-key');
    if (stage === 'normal') {
      check(JSON.stringify(session.turns) === JSON.stringify(fixture.turns), 'Actual process restart changed or lost conversation');
      await app.run(attachment, 'chat', win, 'RESTART_FOLLOWUP_FIXTURE');
      const requests = await (await win.fetch('http://127.0.0.1:38591/requests')).json();
      const request = requests.findLast(value => value.messages.at(-1).content.endsWith('\n本轮问题：\nRESTART_FOLLOWUP_FIXTURE'));
      for (const turn of fixture.turns) if (turn.answer) check(request.messages.some(message => message.role === 'assistant' && message.content.includes(turn.answer)), 'Restarted follow-up lost a historical answer');
      check(request.messages.at(-1).content.includes('END_OF_SYNTHETIC_FULL_PAPER'), 'Restarted follow-up lost full PDF context');
      report.normalRestart = true; report.allHistoryInNextRequest = true;
      // Leave a pending response on disk. The host test will terminate this process.
      app.run(attachment, 'chat', win, 'STOP_FIXTURE_CRASH');
      const path = PathUtils.join(app.baseDir, session.id + '.json');
      let checkpoint;
      for (let i = 0; i < 120; i++) {
        checkpoint = JSON.parse(await IOUtils.readUTF8(path));
        if (checkpoint.turns.at(-1)?.question === 'STOP_FIXTURE_CRASH' && checkpoint.turns.at(-1).answer.length > 40 && checkpoint.turns.at(-1).status === 'pending') break;
        await pause(75);
      }
      check(app.jobs.has(session.id) && checkpoint.turns.at(-1).status === 'pending' && checkpoint.turns.at(-1).answer.length > 40, 'No pending checkpoint to test an abrupt process exit');
      await IOUtils.writeUTF8(PathUtils.join(base, 'crash-fixture.json'), JSON.stringify(checkpoint));
      report.readyForCrash = true;
    }
    else if (stage === 'crash') {
      const checkpoint = JSON.parse(await IOUtils.readUTF8(PathUtils.join(base, 'crash-fixture.json')));
      const last = session.turns.at(-1), previous = checkpoint.turns.at(-1);
      check(last.question === 'STOP_FIXTURE_CRASH' && last.answer.startsWith(previous.answer) && last.status === 'stopped' && last.interrupted, 'Pending answer did not recover safely after process termination');
      check(session.turns.length === checkpoint.turns.length, 'Process termination lost older turns');
      check((await notes())[0].getNote().includes('上次生成中断') && (await notes())[0].getNote().includes('用于检查停止功能'), 'Recovered child note was not updated');
      await app.run(attachment, 'chat', win, 'CRASH_RECOVERY_FOLLOWUP');
      const requests = await (await win.fetch('http://127.0.0.1:38591/requests')).json();
      const request = requests.findLast(value => value.messages.at(-1).content.endsWith('\n本轮问题：\nCRASH_RECOVERY_FOLLOWUP'));
      check(request.messages.some(message => message.role === 'assistant' && message.content.includes(last.answer) && message.content.includes('未完整结束')), 'Follow-up did not carry recovered partial context');
      check((await notes()).length === 1, 'Recovery created duplicate child notes');
      report.abruptExitRecovered = true; report.partialHistoryInNextRequest = true;
      await app.setKey('');
    }
    else throw new Error('Unknown restart stage');
    report.passed = true;
  }
  catch (error) { report.error = String(error) + '\n' + (error.stack || ''); }
  await IOUtils.writeUTF8(PathUtils.join(base, 'restart-' + stage + '-report.json'), JSON.stringify(report, null, 2));
}
function startup() { setTimeout(run, 2000); }
function shutdown() {}
function install() {}
function uninstall() {}
