(function (global) {
  'use strict';

  async function open(env, win, signal) {
    const { IOUtils, PathUtils, Zotero, Services, Ci, ChromeUtils } = env;
    const { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
    const script = await Zotero.File.getContentsFromURLAsync('chrome://yuewei/content/record-windows.ps1');
    const encoded = win.btoa(Array.from(script, char => String.fromCharCode(char.charCodeAt(0) & 255, char.charCodeAt(0) >> 8)).join(''));
    const dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir, 'yuewei-voice');
    const path = PathUtils.join(dir, 'question.wav');
    const command = PathUtils.join(Services.dirsvc.get('WinD', Ci.nsIFile).path, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let process, done, timeout;
    async function cleanup() {
      await IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {});
      await IOUtils.remove(dir, { ignoreAbsent: true }).catch(() => {});
    }
    async function finish(save) {
      if (done) return null;
      done = true;
      try {
        if (!process) return null;
        await process.stdin.write(save ? 'save\n' : 'cancel\n').catch(() => {});
        await process.stdin.close().catch(() => {});
        // Bound shutdown even if an audio driver hangs.
        const timer = win.setTimeout(() => process.kill(), 10000);
        let result;
        try { result = await process.wait(); } finally { win.clearTimeout(timer); }
        if (!save) return null;
        if (result.exitCode || !await IOUtils.exists(path)) throw new Error('录音没有保存成功，请检查 Windows 的默认麦克风。');
        return new win.Blob([await IOUtils.read(path)], { type: 'audio/wav' });
      }
      finally {
        signal.removeEventListener('abort', abort);
        await cleanup();
      }
    }
    const abort = () => { if (process) finish(false).catch(() => {}); };
    try {
      process = await Subprocess.call({ command, arguments: ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        environment: { YUEWEI_VOICE_FILE: path }, environmentAppend: true, stderr: 'pipe' });
      // Zotero launched from the Windows desktop has no console stderr for PowerShell to inherit.
      // Keep the dedicated pipe drained so diagnostic output cannot block the recorder.
      const drainStderr = async () => { while (await process.stderr.readString()) {} };
      drainStderr().catch(() => {});
      if (signal.aborted) throw new Error('已取消录音');
      signal.addEventListener('abort', abort, { once: true });
      const ready = await Promise.race([
        process.stdout.readString(5).catch(error => {
          if (error.errorCode !== Subprocess.ERROR_END_OF_FILE) throw error;
          return '';
        }),
        new Promise(resolve => { timeout = win.setTimeout(() => resolve(null), 8000); })
      ]);
      if (signal.aborted) throw new Error('已取消录音');
      if (ready === null) throw new Error('打开 Windows 麦克风超时，请重试。');
      if (ready !== 'READY') throw new Error('Windows 录音进程提前退出，请检查默认麦克风。也可按 Win + H 听写。');
      return { stop: () => finish(true) };
    }
    catch (error) {
      await finish(false);
      throw error;
    }
    finally { win.clearTimeout(timeout); }
  }
  global.YueweiWindowsVoice = { open };
})(this);
