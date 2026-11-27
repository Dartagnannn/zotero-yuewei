(function (global) {
  'use strict';
  function create(win, bridge, onState, onText) {
    let current = null;
    function release(job) {
      win.clearTimeout(job.timer);
      job.stream?.getTracks().forEach(track => track.stop());
    }
    function finish(job, message = '') {
      release(job);
      if (current !== job) return;
      current = null;
      onState('', message);
    }
    function cancel() {
      const job = current;
      if (!job) return;
      current = null;
      job.controller.abort();
      if (job.recorder?.state === 'recording') job.recorder.stop();
      release(job);
      onState('');
    }
    async function transcribe(job, audio, extension) {
      release(job);
      if (current !== job) return;
      if (!audio || audio.size < 200) { finish(job, '录音太短，请再说一次。'); return; }
      const form = new win.FormData();
      form.set('file', audio, 'question.' + extension);
      onState('transcribing', '正在转成文字…');
      job.timer = win.setTimeout(() => job.controller.abort(), 60000);
      try {
        const text = await bridge.transcribe(job.config, form, job.controller.signal);
        if (current === job) onText(text);
        finish(job);
      }
      catch (error) {
        finish(job, job.controller.signal.aborted ? '语音转写超时，请重试。' : error.message);
      }
    }
    async function stopNative(job) {
      if (current !== job || job.stopping) return;
      job.stopping = true;
      win.clearTimeout(job.timer);
      onState('transcribing', '正在转成文字…');
      try {
        const audio = await job.nativeRecorder.stop();
        await transcribe(job, audio, 'wav');
      }
      catch (error) { finish(job, error.message); }
    }
    async function toggle() {
      if (current) {
        if (current.nativeRecorder && !current.stopping) await stopNative(current);
        else if (current.recorder?.state === 'recording') current.recorder.stop();
        else cancel();
        return;
      }
      if (!bridge.openRecorder && (!win.navigator.mediaDevices?.getUserMedia || !win.MediaRecorder)) {
        onState('', '当前 Zotero 不支持麦克风录音。Windows 可在输入框按 Win + H 听写。');
        return;
      }
      const job = { controller: new win.AbortController(), config: bridge.voiceConfig(), chunks: [] };
      if (!job.config.transcriptionEndpoint) {
        onState('', '请先配置语音转写服务。');
        return;
      }
      const deepSeek = bridge.usesDeepSeekASR(job.config.transcriptionEndpoint);
      const recordingLimit = deepSeek || job.config.transcriptionModel === 'deepseek-asr' ? 119000 : 120000;
      if (!bridge.openRecorder && deepSeek && !win.MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
        onState('', '当前系统的录音不支持 DeepSeek 所需的 Ogg Opus 格式。');
        return;
      }
      current = job;
      onState('opening', '正在打开麦克风…');
      try {
        if (bridge.openRecorder) {
          job.nativeRecorder = await bridge.openRecorder(job.controller.signal);
          if (current !== job) return;
          onState('recording', '正在录音，点麦克风结束');
          job.timer = win.setTimeout(() => stopNative(job), recordingLimit);
          return;
        }
        job.timer = win.setTimeout(() => finish(job, '无法打开麦克风，请检查系统输入设备和权限。'), 8000);
        job.stream = await win.navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (current !== job) { release(job); return; }
        win.clearTimeout(job.timer);
        const mimeType = (deepSeek ? ['audio/ogg;codecs=opus'] : ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'])
          .find(type => win.MediaRecorder.isTypeSupported(type));
        const recorder = job.recorder = new win.MediaRecorder(job.stream, mimeType ? { mimeType } : undefined);
        recorder.ondataavailable = event => { if (event.data.size) job.chunks.push(event.data); };
        recorder.onerror = () => finish(job, '录音中断，请检查麦克风后再试。');
        recorder.onstop = async () => {
          if (current !== job) return;
          const type = recorder.mimeType || mimeType || 'audio/webm';
          const audio = new win.Blob(job.chunks, { type });
          const extension = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm';
          await transcribe(job, audio, extension);
        };
        recorder.start();
        onState('recording', '正在录音，点麦克风结束');
        job.timer = win.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, recordingLimit);
      }
      catch (error) {
        finish(job, error.name === 'NotAllowedError' ? '麦克风权限未开启，请检查系统麦克风权限。'
          : error.name === 'NotFoundError' ? '没有找到麦克风。Windows 可在输入框按 Win + H 听写。'
          : '无法开始录音：' + error.message);
      }
    }
    return { toggle, cancel };
  }
  global.YueweiVoice = { create };
})(this);
