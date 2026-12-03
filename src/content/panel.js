(function (global) {
  'use strict';
  // Use a shared coordinate system so chrome controls stay aligned across host fonts.
  const paths = {
    settings: '<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    book: '<path d="M12 6c-3-2-6.4-2.3-9-1.2v13c2.7-1.1 6.3-.7 9 1.2 2.7-1.9 6.3-2.3 9-1.2v-13C18.4 3.7 15 4 12 6Zm0 0v13"/>',
    notes: '<path d="M13 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-7M9 14l1-3L18.3 2.7l3 3L13 14l-4 1Z"/>',
    mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6"/>',
    send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    refresh: '<path d="M20 5v5h-5M4 19v-5h5m10.6-4A8 8 0 0 0 6 6.3m-1.6 7.7A8 8 0 0 0 18 17.7"/>',
    back: '<path d="m11.5 5-7 7 7 7M5 12h15"/>',
    check: '<path d="m5 12 4.5 5L19 7"/>'
  };
  const icon = name => `<svg class="yw-glyph" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  function mount(root, bridge) {
    const doc = root.ownerDocument, win = doc.defaultView;
    const registry = global.YueweiThemes;
    root.classList.add('yw-root');
    const setHTML = (target, html) => {
      const parsed = new win.DOMParser().parseFromString(html, 'text/html');
      target.replaceChildren(...[...parsed.body.childNodes].map(node => doc.importNode(node, true)));
    };
    const emptyView = `<div class="yw-empty"><div class="yw-empty-symbol" aria-hidden="true">${icon('book')}</div><h2></h2><p></p></div>`;
    setHTML(root, `<div class="yw-ambient" aria-hidden="true"><div class="yw-ambient-wash"></div><div class="yw-ambient-orb yw-orb-a"></div><div class="yw-ambient-orb yw-orb-b"></div><div class="yw-ambient-motif"></div></div>
      <header class="yw-header">
      <div class="yw-hero-art" aria-hidden="true"></div><div class="yw-hero-shade" aria-hidden="true"></div><div class="yw-hero-glint" aria-hidden="true"></div>
      <div class="yw-brand"><span class="yw-dedication"></span><strong>阅微</strong><small></small></div>
      <div class="yw-header-actions"><button type="button" data-action="settings" class="yw-icon" aria-label="设置" title="设置" aria-expanded="false">${icon('settings')}</button><button type="button" data-action="close-pane" class="yw-icon" aria-label="收起阅微" title="收起阅微">${icon('close')}</button></div>
      </header>
      <div class="yw-reading"><div class="yw-context"><span class="yw-paper-title">选择一篇带 PDF 的论文</span><div class="yw-context-meta"><span class="yw-source"></span><div class="yw-save-state" role="status" aria-live="polite"></div></div></div>
      <div class="yw-menu yw-task-menu"><button type="button" class="yw-menu-trigger" data-menu-toggle="tasks" aria-expanded="false">${icon('book')}阅读任务<span class="yw-menu-chevron" aria-hidden="true"></span></button>
        <nav class="yw-menu-content yw-tasks" data-menu="tasks" aria-label="论文阅读任务" hidden><button type="button" data-task="pre">论文预读</button><button type="button" data-task="guide">精读导航</button><button type="button" data-task="experiment">实验分析</button><button type="button" data-task="review">审稿视角</button></nav></div>
      <div class="yw-transcript" role="log" aria-label="论文讨论" tabindex="0"></div>
      <div class="yw-status" role="status" aria-live="polite"></div><div class="yw-error" role="alert" hidden></div>
      <div class="yw-bottom"><div class="yw-menu yw-action-menu"><button type="button" class="yw-menu-trigger" data-menu-toggle="actions" aria-expanded="false">${icon('notes')}笔记与导出<span class="yw-menu-chevron" aria-hidden="true"></span></button>
        <div class="yw-menu-content yw-result-actions" data-menu="actions" role="group" aria-label="笔记与导出" hidden><button type="button" data-task="notes">整理笔记</button><button type="button" data-action="copy">复制回答</button><button type="button" data-action="save-note" title="将当前整理结果另存为一篇子笔记，完整对话已自动保存到 AI 精读">另存笔记</button><button type="button" data-action="export">导出 .md</button></div></div>
      <div class="yw-composer"><label class="yw-sr" for="yw-question">继续讨论这篇论文</label><textarea id="yw-question" rows="2" placeholder="就这篇论文提问…" maxlength="20000"></textarea>
        <div class="yw-composer-footer"><div class="yw-runtime-controls"><select name="chatModel" class="yw-model" aria-label="当前模型" title="选择模型，应用于下一次回答"><option value="">先设置你的 API</option></select><select name="reasoningEffort" class="yw-reasoning" aria-label="推理强度" title="推理强度，应用于下一次回答；模型不支持时选自动"><option value="">推理：自动</option><option value="none">推理：关闭</option><option value="minimal">推理：极低</option><option value="low">推理：低</option><option value="medium">推理：中</option><option value="high">推理：高</option><option value="xhigh">推理：超高</option></select><button type="button" data-action="refresh-chat-models" class="yw-refresh-models" title="刷新上游模型列表" aria-label="刷新上游模型列表">${icon('refresh')}</button></div>
          <button type="button" class="yw-mic" data-action="voice" aria-label="开始语音输入" title="开始语音输入" aria-pressed="false">${icon('mic')}${icon('stop')}</button><button type="button" class="yw-send" data-action="send" aria-label="发送追问" title="发送追问">${icon('send')}</button><button type="button" class="yw-stop" data-action="stop" aria-label="停止生成" title="停止生成" hidden>${icon('stop')}</button></div></div>
      <div class="yw-voice-status" role="status" hidden></div><div class="yw-hint">Enter 发送 <span aria-hidden="true">·</span> Shift+Enter 换行</div></div></div>
      <section class="yw-settings" aria-label="阅微设置" hidden>
      <div class="yw-settings-title"><h2 tabindex="-1">设置</h2><button type="button" data-action="back" class="yw-back">${icon('back')} 返回讨论</button></div>
      <fieldset class="yw-appearance"><legend>主题外观</legend><div class="yw-theme-options"></div></fieldset>
      <label class="yw-check"><input name="motion" type="checkbox"/>启用界面动效</label>
      <div class="yw-connection"><h3>模型连接</h3><p class="yw-settings-intro">支持兼容 OpenAI Chat Completions 的接口。</p>
      <label>API 地址<input name="endpoint" type="url" placeholder="https://api.example.com/v1" autocomplete="off"/></label>
      <label>API Key<input name="apiKey" type="password" placeholder="输入你的 API Key" autocomplete="off"/></label>
      <div class="yw-model-field"><div class="yw-model-heading"><span>模型</span><button type="button" data-model-action="refresh">获取模型</button></div>
      <div class="yw-model-search" hidden><input name="modelFilter" type="search" aria-label="搜索上游模型" placeholder="搜索模型名称…" autocomplete="off"/></div>
      <select name="model" aria-label="选择上游模型"><option value="">先获取上游模型列表</option></select>
      <div class="yw-manual-model" hidden><input name="customModel" type="text" aria-label="手动输入模型 ID" placeholder="输入上游支持的模型 ID 或别名" autocomplete="off"/></div>
      <div class="yw-model-meta"><span class="yw-model-count"></span><button type="button" data-model-action="manual">手动输入模型 ID</button></div>
      <div class="yw-model-status" role="status" aria-live="polite"></div></div>
      <div class="yw-settings-actions"><button type="button" data-action="test">测试连接</button><button type="button" data-action="remove-key" class="yw-remove-key" hidden>移除密钥</button></div><div class="yw-test-result" role="status" aria-live="polite"></div><p class="yw-key-hint">密钥存入本机密码管理器。连接测试不包含论文内容。</p></div>
      <div class="yw-connection yw-obsidian-connection"><h3>Obsidian 连接</h3><p class="yw-settings-intro">连接本地 Obsidian 库后，整理笔记完成时将自动写入 Markdown 文件。</p>
      <p class="yw-obsidian-status" role="status" aria-live="polite">未连接</p>
      <dl class="yw-obsidian-paths" hidden><dt>Obsidian 库</dt><dd class="yw-obsidian-vault-path"></dd><dt>写入目录</dt><dd class="yw-obsidian-target-path"></dd></dl>
      <div class="yw-settings-actions"><button type="button" data-action="choose-obsidian">选择 Obsidian 库或子目录</button><button type="button" data-action="disconnect-obsidian" hidden>断开连接</button></div>
      <p class="yw-obsidian-result" role="status" aria-live="polite"></p></div>
      <details class="yw-voice-details"><summary>语音输入</summary>
      <label>转写服务预设<select name="voicePreset"><option value="">自定义</option><option value="deepseek">DeepSeek 官方</option><option value="deepseekBridge">DeepSeek（Codex++ 本机转发）</option><option value="groq">Groq</option><option value="openai">OpenAI</option><option value="local">本地兼容服务</option></select></label>
      <label>语音转写地址<input name="transcriptionEndpoint" type="url" placeholder="https://api.groq.com/openai/v1" autocomplete="off"/></label>
      <label class="yw-voice-model">语音转写模型<input name="transcriptionModel" type="text" placeholder="whisper-large-v3-turbo" autocomplete="off"/></label>
      <label>语音转写 Key<input name="voiceKey" type="password" autocomplete="off"/></label>
      <div class="yw-settings-actions"><button type="button" data-action="save-voice" class="yw-primary">保存语音设置</button><button type="button" data-action="test-voice">用内置样音测试</button><button type="button" data-action="remove-voice-key" class="yw-remove-key" hidden>移除语音 Key</button></div>
      <p class="yw-voice-test-result" role="status"></p><p class="yw-key-hint yw-voice-hint">录音发送到这里配置的转写服务。内置样音测试无需使用麦克风。</p></details>
      <details class="yw-template-details"><summary>阅读偏好与笔记模板</summary><label>补充阅读偏好<textarea name="instructions" rows="3" placeholder="例如：优先解释医学图像处理相关的直觉与适用边界。"></textarea></label>
      <div class="yw-template-heading"><span>Obsidian 笔记模板</span><div><button type="button" data-action="import-template">导入 .md</button><button type="button" data-action="clear-template" hidden>清空</button></div></div>
      <input class="yw-template-file" type="file" accept=".md,.markdown" aria-label="选择 Markdown 笔记模板" hidden/>
      <textarea name="template" aria-label="笔记模板内容" rows="6" placeholder="导入 .md 文件，或在这里粘贴、编辑模板；留空使用默认结构。"></textarea>
      <p class="yw-template-status" role="status" aria-live="polite"></p></details>
      <div class="yw-settings-actions yw-save-actions"><button type="button" data-action="save-settings" class="yw-primary">保存设置</button></div></section><div class="yw-toast" role="status" aria-live="polite" hidden></div>`);
    // A native item pane may contain several plugin instances, so IDs are unique per mount.
    const input = root.querySelector('#yw-question');
    input.id = 'yw-question-' + Math.random().toString(36).slice(2);
    root.querySelector('.yw-sr').htmlFor = input.id;
    const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
    const create = tag => doc.createElementNS('http://www.w3.org/1999/xhtml', tag);
    const options = $('.yw-theme-options');
    const choices = registry.list.length > 1 ? registry.list : [];
    $('.yw-appearance').hidden = !choices.length;
    options.dataset.count = String(choices.length);
    options.style.setProperty('--yw-theme-count', String(choices.length || 1));
    for (const entry of choices) {
      const theme = registry.get(entry.id);
      const label = create('label'), radio = create('input'), tile = create('span'), caption = create('span');
      label.className = 'yw-choice'; label.title = entry.name;
      radio.type = 'radio'; radio.name = input.id + '-theme'; radio.value = theme.id;
      radio.dataset.themeId = theme.id; radio.setAttribute('aria-label', entry.name);
      tile.className = 'yw-swatch'; tile.setAttribute('aria-hidden', 'true');
      tile.style.setProperty('--yw-swatch-color', theme.accent);
      tile.style.setProperty('--yw-swatch-art', 'url("' + theme.art + '")');
      setHTML(tile, icon('check'));
      caption.className = 'yw-choice-name'; caption.textContent = entry.name;
      label.append(radio, tile, caption); options.append(label);
    }
    const systemMotion = win.matchMedia('(prefers-reduced-motion: reduce)');
    const reducedMotion = () => root.classList.contains('yw-reduced-motion') || systemMotion.matches;
    const activeFX = new Set();
    function playFX(node, frames, timing) {
      if (!node || reducedMotion() || typeof node.animate !== 'function') return null;
      const fx = node.animate(frames, timing);
      activeFX.add(fx);
      const done = () => activeFX.delete(fx);
      fx.finished.then(done, done);
      return fx;
    }
    function cancelFX() {
      for (const fx of activeFX) fx.cancel();
      activeFX.clear();
    }
    let leavingArt;
    function setTheme(theme) {
      if (!theme) return;
      const switched = root.dataset.theme && root.dataset.theme !== theme.id;
      if (switched && !reducedMotion()) {
        const art = $('.yw-hero-art');
        leavingArt?.remove();
        leavingArt = create('div');
        leavingArt.className = 'yw-hero-art yw-art-leaving';
        leavingArt.setAttribute('aria-hidden', 'true');
        leavingArt.style.animation = 'none';
        leavingArt.style.backgroundImage = root.style.getPropertyValue('--yw-hero-art');
        art.after(leavingArt);
        const outgoing = leavingArt;
        const leave = playFX(outgoing, [
          { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
          { opacity: 0, transform: 'scale(1.06)', filter: 'blur(6px)' }
        ], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' });
        if (leave) leave.finished.then(() => outgoing.remove(), () => outgoing.remove());
        else outgoing.remove();
        playFX(art, [
          { opacity: .72, transform: 'scale(1.05)' },
          { opacity: 1, transform: 'scale(1)' }
        ], { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' });
        playFX($('.yw-hero-glint'), [
          { opacity: 0, transform: 'translateX(-130%)' },
          { opacity: .85, offset: .35 },
          { opacity: 0, transform: 'translateX(140%)' }
        ], { duration: 640, easing: 'cubic-bezier(.22, 1, .36, 1)' });
        playFX($('.yw-brand'), [
          { opacity: .65, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      }
      root.dataset.theme = theme.id;
      root.style.setProperty('--yw-accent', theme.accent);
      root.style.setProperty('--yw-hero-ink', theme.ink);
      root.style.setProperty('--yw-hero-wash', theme.wash);
      root.style.setProperty('--yw-aura', theme.aura || theme.accent);
      root.style.setProperty('--yw-glow', theme.glow || theme.wash);
      root.style.setProperty('--yw-bg-light', theme.bgLight || '#F7F8FA');
      root.style.setProperty('--yw-bg-dark', theme.bgDark || '#15171E');
      root.style.setProperty('--yw-hero-art', 'url("' + theme.art + '")');
      $('.yw-dedication').textContent = theme.signature || '';
      $('.yw-dedication').hidden = !theme.signature;
      $('.yw-brand small').textContent = theme.subtitle || '';
      $('.yw-brand small').hidden = !theme.subtitle;
      for (const radio of options.querySelectorAll('input')) radio.checked = radio.value === theme.id;
    }
    setTheme(bridge.getTheme());
    options.addEventListener('change', async event => {
      if (!event.target.dataset.themeId) return;
      try { await bridge.setTheme(event.target.value); }
      catch (error) { setTheme(bridge.getTheme()); toast(error.message); }
    });
    $('.yw-settings').id = input.id + '-settings';
    $('[data-action="settings"]').setAttribute('aria-controls', $('.yw-settings').id);
    const menus = ['tasks', 'actions'].map(name => {
      const trigger = $(`[data-menu-toggle="${name}"]`), panel = $(`[data-menu="${name}"]`);
      panel.id = input.id + '-' + name; trigger.setAttribute('aria-controls', panel.id);
      return { name, trigger, panel, animation: null, itemFX: [] };
    });
    function setMenu(menu, open) {
      const { trigger, panel } = menu;
      if ((trigger.getAttribute('aria-expanded') === 'true') === open) return;
      menu.animation?.cancel(); menu.animation = null;
      for (const fx of menu.itemFX) fx.cancel();
      menu.itemFX = [];
      trigger.setAttribute('aria-expanded', String(open)); panel.inert = !open;
      if (!open && panel.contains(doc.activeElement)) trigger.focus({ preventScroll: true });
      if (reducedMotion()) { panel.hidden = !open; return; }
      panel.hidden = false;
      const dy = menu.name === 'actions' ? '8px' : '-8px';
      const frames = open
        ? [{ opacity: 0, transform: `translateY(${dy}) scale(.92)`, filter: 'blur(5px)' },
           { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' }]
        : [{ opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' },
           { opacity: 0, transform: `translateY(${dy}) scale(.95)`, filter: 'blur(3px)' }];
      const timing = open
        ? { duration: 220, easing: 'cubic-bezier(.2, 1.15, .32, 1)' }
        : { duration: 140, easing: 'cubic-bezier(.32, 0, .24, 1)' };
      const animation = panel.animate(frames, timing);
      menu.animation = animation;
      if (open) {
        const items = [...panel.querySelectorAll('button')];
        items.forEach((btn, idx) => {
          const itemAnim = btn.animate(
            [{ opacity: 0, transform: 'translateY(4px) scale(.97)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }],
            { duration: 180, delay: idx * 20, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }
          );
          menu.itemFX.push(itemAnim);
        });
      }
      animation.finished.then(() => {
        if (menu.animation !== animation) return;
        menu.animation = null; menu.itemFX = [];
        panel.hidden = trigger.getAttribute('aria-expanded') !== 'true';
      }).catch(() => {});
    }
    function closeMenus() { for (const menu of menus) setMenu(menu, false); }
    function finishReducedMotion() {
      if (!reducedMotion()) return;
      cancelFX();
      leavingArt?.remove();
      for (const menu of menus) {
        menu.animation?.cancel(); menu.animation = null;
        for (const fx of menu.itemFX) fx.cancel();
        menu.itemFX = [];
        menu.panel.hidden = menu.trigger.getAttribute('aria-expanded') !== 'true';
      }
    }
    let savedMotion = true;
    function applyMotion(enabled) {
      root.classList.toggle('yw-reduced-motion', !enabled);
      finishReducedMotion();
    }
    systemMotion.addEventListener('change', finishReducedMotion);
    $('[name="motion"]').addEventListener('change', event => applyMotion(event.target.checked));
    for (const details of $$('.yw-settings details')) {
      details.addEventListener('toggle', () => {
        if (!details.open || reducedMotion()) return;
        const bodyNodes = [...details.children].filter(node => node.tagName !== 'SUMMARY');
        bodyNodes.forEach((node, idx) => playFX(node, [
          { opacity: 0, transform: 'translateY(-4px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], { duration: 220, delay: idx * 18, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
      });
    }
    const outsideMenu = event => { if (!event.target.closest?.('.yw-menu') || !root.contains(event.target)) closeMenus(); };
    const menuKeys = event => {
      const active = menus.find(menu => menu.trigger.getAttribute('aria-expanded') === 'true');
      if (event.key === 'Escape' && active) {
        event.preventDefault(); event.stopPropagation(); closeMenus(); active.trigger.focus(); return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const menu = menus.find(item => item.trigger === event.target || item.panel.contains(event.target));
      if (!menu) return;
      event.preventDefault();
      for (const item of menus) setMenu(item, item === menu);
      const enabled = [...menu.panel.querySelectorAll('button:not(:disabled)')];
      if (!enabled.length) return;
      const index = enabled.indexOf(event.target);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % enabled.length : (index <= 0 ? enabled.length - 1 : index - 1);
      enabled[next].focus();
    };
    const leaveMenu = event => {
      const menu = event.target.closest?.('.yw-menu');
      if (menu && !menu.contains(event.relatedTarget)) closeMenus();
    };
    doc.addEventListener('pointerdown', outsideMenu);
    root.addEventListener('keydown', menuKeys); root.addEventListener('focusout', leaveMenu);
    const modelPicker = global.YueweiModelPicker.mount($('.yw-settings'), bridge);
    const transcript = $('.yw-transcript');
    const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
    const attr = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
    const flag = (node, name, value) => { if (node[name] !== value) node[name] = value; };
    const mic = $('.yw-mic'), voiceStatus = $('.yw-voice-status');
    let voiceState = '', voiceTest, savedVoiceEndpoint = '', hasSavedVoiceKey = false;
    const voicePresets = {
      deepseek: ['https://api.deepseek.com/v1/tools/asr', ''],
      deepseekBridge: ['http://127.0.0.1:8077/v1', 'deepseek-asr'],
      groq: ['https://api.groq.com/openai/v1', 'whisper-large-v3-turbo'],
      openai: ['https://api.openai.com/v1', 'whisper-1'],
      local: ['http://127.0.0.1:8000/v1', 'whisper-1']
    };
    function voiceForm() {
      return Object.fromEntries(['transcriptionEndpoint', 'transcriptionModel', 'voiceKey']
        .map(name => [name, $(`[name="${name}"]`).value.trim()]));
    }
    function updateVoiceFields() {
      const { transcriptionEndpoint, transcriptionModel } = voiceForm();
      const deepSeek = bridge.usesDeepSeekASR(transcriptionEndpoint);
      $('.yw-voice-model').hidden = deepSeek;
      $('[name="voicePreset"]').value = deepSeek && transcriptionEndpoint.startsWith('https://api.deepseek.com/')
        ? 'deepseek' : Object.entries(voicePresets)
        .find(([, [endpoint, model]]) => endpoint === transcriptionEndpoint && model === transcriptionModel)?.[0] || '';
      const bridgeSelected = $('[name="voicePreset"]').value === 'deepseekBridge';
      text($('.yw-voice-hint'), bridgeSelected
        ? '语音 Key 留空即可。本机转发会使用已有的 DeepSeek Key，按音频时长计费。'
        : '录音发送到这里配置的转写服务。内置样音测试无需使用麦克风。');
      const hasKey = hasSavedVoiceKey && transcriptionEndpoint === savedVoiceEndpoint;
      $('[name="voiceKey"]').placeholder = hasKey ? '已保存，留空保持' : '填写语音服务的 Key';
      $('[data-action="remove-voice-key"]').hidden = !hasKey;
    }
    $('[name="voicePreset"]').addEventListener('change', event => {
      const preset = voicePresets[event.target.value];
      if (!preset) return;
      $('[name="transcriptionEndpoint"]').value = preset[0];
      $('[name="transcriptionModel"]').value = preset[1];
      $('[name="voiceKey"]').value = '';
      updateVoiceFields();
    });
    $('[name="transcriptionEndpoint"]').addEventListener('change', event => {
      if (event.target.value.trim() !== savedVoiceEndpoint) $('[name="voiceKey"]').value = '';
      updateVoiceFields();
    });
    $('[name="transcriptionModel"]').addEventListener('input', updateVoiceFields);
    const voice = global.YueweiVoice.create(win, bridge, (state, message = '') => {
      voiceState = state;
      attr(mic, 'data-state', state);
      attr(mic, 'aria-pressed', String(!!state));
      const label = state === 'recording' ? '结束录音并转写' : state ? '取消语音输入' : '开始语音输入';
      attr(mic, 'aria-label', label); attr(mic, 'title', label);
      text(voiceStatus, message); flag(voiceStatus, 'hidden', !message);
    }, result => {
      const draft = input.value;
      const separator = draft && !/\s$/.test(draft) ? '\n' : '';
      input.value = (draft + separator + result).slice(0, input.maxLength);
      syncSend();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    let latestTurn = null;
    const scrollPositions = new Map();
    function showTurnStart(node) {
      const bounds = transcript.getBoundingClientRect();
      transcript.scrollTo({ top: transcript.scrollTop + node.getBoundingClientRect().top - bounds.top - 4, behavior: 'instant' });
    }
    function patchAnswer(node, fragment) {
      // Keep unchanged Markdown blocks mounted during streaming.
      let previous = node.firstChild;
      while (previous && fragment.firstChild?.isEqualNode(previous)) {
        previous = previous.nextSibling; fragment.firstChild.remove();
      }
      while (previous) {
        const next = previous.nextSibling;
        previous.remove(); previous = next;
      }
      node.append(fragment);
    }
    let data = { session: null, busy: false }, currentKey = '', toastTimer, toastFX, destroyed = false, layoutFrame, templateName = '';
    const send = $('.yw-send');
    function syncSend() {
      flag(send, 'disabled', !data.session || !input.value.trim());
    }
    input.addEventListener('input', syncSend);
    const fit = () => {
      layoutFrame = null;
      if (destroyed || bridge.settingsOnly || root.closest('.yw-dock') || !root.isConnected) return;
      const available = win.innerHeight - root.getBoundingClientRect().top - $('.yw-header').offsetHeight - 18;
      const height = Math.max(320, Math.min(1200, Math.floor(available))) + 'px';
      if ($('.yw-reading').style.height !== height) $('.yw-reading').style.height = height;
    };
    const scheduleFit = () => { if (!layoutFrame) layoutFrame = win.requestAnimationFrame(fit); };
    win.addEventListener('resize', scheduleFit);
    doc.addEventListener('scroll', scheduleFit, true);
    const observer = new win.ResizeObserver(scheduleFit); observer.observe(root); scheduleFit();
    const rendered = new Map();
    function toast(message) {
      if (destroyed) return;
      const el = $('.yw-toast');
      win.clearTimeout(toastTimer);
      toastFX?.cancel(); toastFX = null;
      el.textContent = message; el.hidden = false;
      toastFX = playFX(el, [
        { opacity: 0, transform: 'translateX(-50%) translateY(10px) scale(.92)' },
        { opacity: 1, transform: 'translateX(-50%) translateY(0) scale(1)' }
      ], { duration: 260, easing: 'cubic-bezier(.2, 1.15, .32, 1)' });
      toastTimer = win.setTimeout(() => {
        if (destroyed) return;
        const out = playFX(el, [
          { opacity: 1, transform: 'translateX(-50%) translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateX(-50%) translateY(6px) scale(.96)' }
        ], { duration: 180, easing: 'cubic-bezier(.32, 0, .24, 1)' });
        toastFX = out;
        if (out) out.finished.then(() => { if (!destroyed && toastFX === out) { toastFX = null; el.hidden = true; } }, () => {});
        else el.hidden = true;
      }, 2800);
    }
    function templateStatus(state = 'saved') {
      const hasTemplate = !!$('[name="template"]').value;
      $('[data-action="clear-template"]').hidden = !hasTemplate;
      const label = templateName || (hasTemplate ? '自定义模板' : '默认模板');
      $('.yw-template-status').textContent = label + (state === 'saved' ? (hasTemplate ? ' · 已保存，可继续编辑' : ' · 整理笔记时使用默认结构') : ' · 点击“保存设置”后生效');
      $('.yw-template-status').dataset.state = state;
    }
    let settingsRequest = 0;
    async function settings(open) {
      const request = ++settingsRequest;
      closeMenus();
      if (open) voice.cancel();
      const settingsEl = $('.yw-settings'), readingEl = $('.yw-reading');
      const changed = settingsEl.hidden === open;
      settingsEl.hidden = !open; readingEl.hidden = open;
      $('[data-action="settings"]').setAttribute('aria-expanded', String(open));
      if (!bridge.settingsOnly) {
        if (changed && !reducedMotion()) {
          const target = open ? settingsEl : readingEl;
          playFX(target, [
            { opacity: 0, transform: open ? 'translateY(10px) scale(.988)' : 'translateY(-6px) scale(.99)', filter: 'blur(4px)' },
            { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' }
          ], { duration: 280, easing: 'cubic-bezier(.22, 1, .36, 1)' });
          if (open) {
            $$('.yw-settings > .yw-appearance, .yw-settings > .yw-connection, .yw-settings > details').forEach((card, idx) => {
              if (!card.hidden) playFX(card, [
                { opacity: 0, transform: 'translateY(10px)' },
                { opacity: 1, transform: 'translateY(0)' }
              ], { duration: 300, delay: 35 + idx * 35, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
            });
          }
        }
        if (open) { settingsEl.scrollTop = 0; $('.yw-settings h2').focus({ preventScroll: true }); }
        else $('[data-action="settings"]').focus({ preventScroll: true });
      }
      if (!open) { voiceTest?.abort(); modelPicker.close(); applyMotion(savedMotion); }
      if (open) {
        try {
          const config = await bridge.getSettings();
          if (destroyed || request !== settingsRequest) return;
          for (const field of ['endpoint', 'instructions', 'template', 'transcriptionEndpoint', 'transcriptionModel']) $(`[name="${field}"]`).value = config[field] || '';
          savedVoiceEndpoint = config.transcriptionEndpoint;
          hasSavedVoiceKey = config.hasVoiceKey;
          $('[name="voiceKey"]').value = '';
          $('.yw-voice-test-result').textContent = '';
          updateVoiceFields();
          templateName = config.templateName || ''; templateStatus();
          savedMotion = config.motion !== false;
          $('[name="motion"]').checked = savedMotion;
          $('.yw-test-result').textContent = '';
          applyMotion(savedMotion);
          renderObsidianConfig(config);
          modelPicker.open(config);
        }
        catch (error) { if (request === settingsRequest) toast(error.message); }
      }
    }
    function configFromForm() {
      return {
        ...modelPicker.config(), model: modelPicker.value,
        instructions: $('[name="instructions"]').value, template: $('[name="template"]').value,
        templateName, motion: $('[name="motion"]').checked
      };
    }
    let previousModels, previousModel, modelSignature = '';
    let obsidianVault = '', obsidianSubfolder = '', obsidianConnecting = false;
    function renderObsidianConfig(config) {
      obsidianVault = config.obsidianVault || '';
      obsidianSubfolder = config.obsidianSubfolder || '';
      const connected = !!obsidianVault;
      const status = $('.yw-obsidian-status');
      text(status, connected ? '已连接' : '未连接');
      attr(status, 'data-state', connected ? 'saved' : 'ready');
      flag($('.yw-obsidian-paths'), 'hidden', !connected);
      text($('.yw-obsidian-vault-path'), obsidianVault);
      const separator = obsidianVault.includes('\\') ? '\\' : '/';
      const vault = obsidianVault.replace(/[\\/]+$/, '');
      const subfolder = obsidianSubfolder.replace(/[\\/]+/g, separator);
      text($('.yw-obsidian-target-path'), subfolder ? vault + separator + subfolder : obsidianVault);
      const choose = $('[data-action="choose-obsidian"]'), disconnect = $('[data-action="disconnect-obsidian"]');
      text(choose, connected ? '切换写入目录' : '选择 Obsidian 库或子目录');
      flag(choose, 'disabled', obsidianConnecting);
      flag(disconnect, 'hidden', !connected);
      flag(disconnect, 'disabled', obsidianConnecting);
      for (const turn of data.session?.turns || []) {
        const record = rendered.get(turn.id);
        if (record) renderObsidianTurn(record, turn);
      }
    }
    function renderObsidianTurn(record, turn) {
      const { obsidian, obsidianStatus, obsidianButton } = record;
      const ready = turn.task === 'notes' && turn.status === 'complete' && !!turn.answer?.trim() &&
        !['length', 'content_filter', 'tool_calls'].includes(turn.finishReason);
      flag(obsidian, 'hidden', !ready);
      if (!ready) return;
      const state = turn.obsidian?.state;
      let label = '', action = 'write-obsidian', buttonLabel = '写入 Obsidian';
      if (state === 'saved') label = '已写入 Obsidian' + (turn.obsidian.path ? ' · ' + turn.obsidian.path : '');
      else if (state === 'writing') { label = '正在写入 Obsidian…'; buttonLabel = '写入中…'; }
      else if (state === 'error') { label = 'Obsidian 写入失败：' + (turn.obsidian.error || '请重试'); buttonLabel = '重试写入'; }
      if (!obsidianVault && state !== 'saved' && state !== 'writing') {
        label = label || '尚未连接 Obsidian';
        action = 'obsidian-settings'; buttonLabel = '连接 Obsidian';
      }
      text(obsidianStatus, label);
      attr(obsidianStatus, 'data-state', state || 'ready');
      attr(obsidianButton, 'data-action', action);
      text(obsidianButton, buttonLabel);
      flag(obsidianButton, 'hidden', state === 'saved');
      flag(obsidianButton, 'disabled', state === 'writing');
    }
    function renderConfig(config) {
      const select = $('[name="chatModel"]');
      if (config.models !== previousModels || config.model !== previousModel) {
        previousModels = config.models; previousModel = config.model;
        const models = [...new Set([config.model, ...(config.models || [])].filter(Boolean))];
        const signature = JSON.stringify(models);
        if (signature !== modelSignature) {
          modelSignature = signature; select.replaceChildren();
          for (const id of models.length ? models : ['']) {
            const option = doc.createElementNS('http://www.w3.org/1999/xhtml', 'option');
            option.value = id; option.textContent = id || '先设置你的 API'; select.append(option);
          }
        }
        flag(select, 'disabled', !models.length);
      }
      flag(select, 'value', config.model || '');
      attr(select, 'title', (config.model || '先设置你的 API') + ' · 应用于下一次回答');
      flag($('[name="reasoningEffort"]'), 'value', config.reasoningEffort || '');
      savedMotion = config.motion !== false;
      if ($('.yw-settings').hidden && root.classList.contains('yw-reduced-motion') === savedMotion) applyMotion(savedMotion);
      renderObsidianConfig(config);
    }
    function renderSaveState(session) {
      const persistence = session?.persistence || {}, saveState = $('.yw-save-state');
      const saveError = persistence.localError || persistence.noteError;
      let label = '';
      if (session) {
        if (saveError) label = saveError;
        else if (persistence.noteState === 'saved') label = 'AI 精读 · 已自动保存';
        else if (persistence.localSavedAt) label = '对话已保存到本机';
        else label = '对话将自动保存';
      }
      text(saveState, label);
      attr(saveState, 'data-state', saveError ? 'error' : persistence.localSavedAt ? 'saved' : 'ready');
      attr(saveState, 'title', saveError || '每篇 PDF 独立保存对话，重新打开后自动恢复上下文。');
    }
    function render(next) {
      if (destroyed) return;
      data = next;
      const { session, busy, status = '', error = '', config = {} } = data;
      const key = session?.id || '';
      const changed = key !== currentKey;
      if (changed) {
        if (currentKey && transcript.clientHeight) scrollPositions.set(currentKey, transcript.scrollTop);
        voice.cancel(); text(voiceStatus, ''); flag(voiceStatus, 'hidden', true);
        closeMenus(); rendered.clear(); transcript.replaceChildren(); latestTurn = null;
        currentKey = key; input.value = '';
      }
      text($('.yw-paper-title'), session?.title || '选择一篇带 PDF 的论文');
      attr($('.yw-paper-title'), 'title', session?.title || '');
      text($('.yw-source'), session?.pages ? `本地已提取 ${session.pages} 页 · ${session.characters?.toLocaleString() || 0} 字符` : session?.attachmentTitle || '');
      renderSaveState(session);
      renderConfig(config);
      attr(root, 'aria-busy', String(!!busy));
      syncSend();
      flag(send, 'hidden', !!busy); flag($('.yw-stop'), 'hidden', !busy);
      flag(mic, 'disabled', !session);
      $$('.yw-tasks button,[data-task="notes"]').forEach(button => flag(button, 'disabled', !!busy || !session));
      text($('.yw-status'), status);
      $('.yw-status').classList.toggle('is-working', !!busy);
      text($('.yw-error'), error); flag($('.yw-error'), 'hidden', !error);
      const hasAnswer = session?.turns.some(turn => turn.answer);
      $$('[data-action="copy"],[data-action="save-note"],[data-action="export"]').forEach(button => flag(button, 'disabled', !hasAnswer || !!busy));
      const turns = session?.turns || [];
      if (!turns.length) {
        if (!transcript.querySelector('.yw-empty')) setHTML(transcript, emptyView);
        text($('.yw-empty h2'), session ? '从一个问题开始' : '在这里读懂论文');
        text($('.yw-empty p'), session ? '展开阅读任务开始预读，也可以直接在下方提问。' : '在 Zotero 中选中一篇带 PDF 的文献，或打开它的 PDF。');
      }
      if (turns.length) transcript.querySelector('.yw-empty')?.remove();
      let newTurn = null;
      for (const turn of turns) {
        let record = rendered.get(turn.id);
        if (!record) {
          const wrapper = doc.createElementNS('http://www.w3.org/1999/xhtml', 'section');
          wrapper.className = 'yw-turn'; wrapper.dataset.turnId = turn.id;
          const question = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div'); question.className = 'yw-question';
          const answer = doc.createElementNS('http://www.w3.org/1999/xhtml', 'article'); answer.className = 'yw-prose'; answer.setAttribute('aria-label', '模型回答');
          const label = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div'); label.className = 'yw-answer-label'; label.textContent = '阅微' + (turn.model ? ' · ' + turn.model : '');
          const ending = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div'); ending.className = 'yw-ending';
          const obsidian = create('div'); obsidian.className = 'yw-obsidian-turn'; obsidian.hidden = true;
          const obsidianStatus = create('div'); obsidianStatus.className = 'yw-obsidian-turn-status'; obsidianStatus.setAttribute('role', 'status'); obsidianStatus.setAttribute('aria-live', 'polite');
          const obsidianButton = create('button'); obsidianButton.type = 'button';
          obsidian.append(obsidianStatus, obsidianButton);
          wrapper.append(question, label, answer, ending, obsidian); transcript.append(wrapper);
          record = { wrapper, question, answer, ending, obsidian, obsidianStatus, obsidianButton, previous: null }; rendered.set(turn.id, record);
          newTurn = wrapper;
          question.textContent = turn.task === 'chat' ? turn.question : bridge.tasks[turn.task]?.title || turn.question;
        }
        const source = bridge.sourceContext?.(turn) || { sourcePages: turn.sourcePages || 0 };
        if (record.previous !== turn.answer || record.sections !== source.sections || record.figures !== source.figures || record.sourcePages !== source.sourcePages) {
          if (turn.answer) patchAnswer(record.answer, bridge.markdown(turn.answer, doc, source));
          else if (turn.status === 'pending') setHTML(record.answer, '<div class="yw-waiting" aria-label="等待模型回答"><span></span><span></span><span></span></div>');
          record.previous = turn.answer;
          record.sections = source.sections;
          record.figures = source.figures;
          record.sourcePages = source.sourcePages;
        }
        if (!turn.answer && turn.status !== 'pending' && record.answer.firstChild) record.answer.replaceChildren();
        text(record.ending, turn.status === 'stopped' ? (turn.interrupted ? '上次生成中断 · 已恢复保存的内容，可继续追问' : '已停止 · 已生成内容已保留') : turn.status === 'error' ? '本次生成未完成 · 已有内容已保留' : turn.finishReason === 'length' ? '模型达到输出上限，可继续追问“接着讲”' : '');
        renderObsidianTurn(record, turn);
      }
      if (newTurn) {
        latestTurn?.classList.remove('yw-latest-turn');
        latestTurn = newTurn;
        latestTurn.classList.add('yw-latest-turn');
        if (changed && scrollPositions.has(key)) transcript.scrollTo({ top: scrollPositions.get(key), behavior: 'instant' });
        else showTurnStart(latestTurn);
      }
    }
    async function clickPanel(event) {
      const link = event.target.closest('a');
      if (link && root.contains(link)) {
        event.preventDefault();
        if (link.dataset.sourcePage) {
          try {
            const notice = await bridge.openSource(link.closest('.yw-turn')?.dataset.turnId, Number(link.dataset.sourcePage), link.dataset.sourceQuote, link.dataset.sourceSection, link.dataset.sourceFigure, link.dataset.sourceTopic);
            if (notice) toast(notice);
          }
          catch (error) { toast(error.message); }
        }
        else bridge.openLink?.(link.href);
        return;
      }
      const button = event.target.closest('button'); if (!button || button.disabled) return;
      try {
        if (button.dataset.menuToggle) {
          const selected = menus.find(menu => menu.name === button.dataset.menuToggle);
          const open = selected.trigger.getAttribute('aria-expanded') !== 'true';
          for (const menu of menus) setMenu(menu, menu === selected && open);
          return;
        }
        if (button.closest('.yw-menu-content')) closeMenus();
        if (button.dataset.task) { await bridge.run(button.dataset.task); return; }
        switch (button.dataset.action) {
          case 'voice':
            if (!bridge.voiceConfig().transcriptionEndpoint) {
              await settings(true);
              $('.yw-voice-details').open = true;
              $('[name="transcriptionEndpoint"]').focus();
            }
            else await voice.toggle();
            break;
          case 'save-voice': {
            button.disabled = true;
            try {
              const config = voiceForm();
              const result = await bridge.saveVoiceSettings(config);
              savedVoiceEndpoint = config.transcriptionEndpoint;
              hasSavedVoiceKey = result.hasVoiceKey;
              $('[name="voiceKey"]').value = '';
              updateVoiceFields();
              text($('.yw-voice-test-result'), '语音设置已保存。');
            }
            catch (error) { text($('.yw-voice-test-result'), error.message); }
            finally { button.disabled = false; }
            break;
          }
          case 'test-voice': {
            button.disabled = true;
            const controller = voiceTest = new win.AbortController();
            const timer = win.setTimeout(() => controller.abort(), 30000);
            const status = $('.yw-voice-test-result');
            text(status, '正在发送内置样音…');
            try {
              const transcript = await bridge.testVoice(voiceForm(), controller.signal);
              text(status, '转写成功 · ' + transcript.slice(0, 150));
            }
            catch (error) {
              text(status, controller.signal.aborted ? '转写测试超时或已取消。' : error.message);
            }
            finally {
              if (voiceTest === controller) voiceTest = null;
              win.clearTimeout(timer);
              button.disabled = false;
            }
            break;
          }
          case 'remove-voice-key':
            await bridge.removeVoiceKey(savedVoiceEndpoint);
            hasSavedVoiceKey = false; updateVoiceFields();
            text($('.yw-voice-test-result'), '已移除语音 Key。');
            break;
          case 'send': {
            const draft = input.value, key = currentKey;
            if (!draft.trim() || data.busy || !data.session) break;
            if (voiceState) voice.cancel();
            if (!$('[name="chatModel"]').value) {
              await settings(true); toast('先连接模型，草稿已保留。'); break;
            }
            input.value = ''; syncSend(); input.focus({ preventScroll: true });
            try { await bridge.ask(draft.trim()); }
            catch (error) {
              if (!destroyed && currentKey === key && !input.value) { input.value = draft; syncSend(); }
              throw error;
            }
            break;
          }
          case 'stop': bridge.stop(); break;
          case 'settings': await settings($('.yw-settings').hidden); break;
          case 'close-pane': bridge.close(); break;
          case 'back': await settings(false); break;
          case 'obsidian-settings':
            await settings(true);
            if (!destroyed && !$('.yw-settings').hidden) $('[data-action="choose-obsidian"]').focus();
            break;
          case 'choose-obsidian':
          case 'disconnect-obsidian': {
            if (obsidianConnecting) break;
            const result = $('.yw-obsidian-result');
            obsidianConnecting = true;
            flag($('[data-action="choose-obsidian"]'), 'disabled', true);
            flag($('[data-action="disconnect-obsidian"]'), 'disabled', true);
            text(result, '');
            attr(result, 'data-state', 'ready');
            try {
              if (button.dataset.action === 'choose-obsidian') {
                const target = await bridge.chooseObsidianVault();
                if (target) text(result, '连接成功，后续整理笔记将自动写入。');
              }
              else {
                await bridge.disconnectObsidianVault();
                text(result, '已断开连接。');
              }
              const config = await bridge.getSettings();
              if (!destroyed) renderObsidianConfig(config);
            }
            catch (error) {
              text(result, error.message);
              attr(result, 'data-state', 'error');
            }
            finally {
              obsidianConnecting = false;
              flag($('[data-action="choose-obsidian"]'), 'disabled', false);
              flag($('[data-action="disconnect-obsidian"]'), 'disabled', false);
            }
            break;
          }
          case 'write-obsidian': {
            const sessionID = data.session?.id, turnID = button.closest('.yw-turn')?.dataset.turnId;
            if (!sessionID || !turnID) break;
            button.disabled = true;
            try { await bridge.writeObsidianNote(sessionID, turnID); }
            finally {
              const turn = data.session?.id === sessionID && data.session.turns.find(item => item.id === turnID);
              const record = turn && rendered.get(turnID);
              if (record) renderObsidianTurn(record, turn);
            }
            break;
          }
          case 'save-settings': {
            button.disabled = true;
            try {
              const submitted = configFromForm();
              await bridge.saveSettings(submitted);
              const saved = await bridge.getSettings();
              modelPicker.saved(saved, submitted);
              savedMotion = saved.motion !== false; applyMotion(savedMotion);
              templateStatus();
              toast('设置已保存'); if (!bridge.settingsOnly) await settings(false);
            }
            finally { button.disabled = false; }
            break;
          }
          case 'test': {
            button.disabled = true; $('.yw-test-result').textContent = '正在测试连接…';
            try { await bridge.test(configFromForm()); $('.yw-test-result').textContent = '连接成功，模型已返回正文。'; }
            catch (error) { $('.yw-test-result').textContent = '连接失败：' + error.message; }
            finally { button.disabled = false; }
            break;
          }
          case 'remove-key': {
            const address = modelPicker.keyEndpoint;
            if (!address) break;
            await bridge.removeKey(address);
            modelPicker.removed(address); toast('已移除保存的密钥');
            break;
          }
          case 'import-template': $('.yw-template-file').click(); break;
          case 'clear-template': $('[name="template"]').value = ''; templateName = ''; $('.yw-template-file').value = ''; templateStatus('edited'); break;
          case 'refresh-chat-models': {
            button.disabled = true;
            try { await bridge.refreshModels(); toast('上游模型列表已刷新'); }
            finally { button.disabled = false; }
            break;
          }
          case 'copy': await bridge.copy(); toast('已复制'); break;
          case 'save-note': await bridge.saveNote(); toast('已保存为当前文献的子笔记'); break;
          case 'export': if (await bridge.export()) toast('Markdown 已导出'); break;
        }
      }
      catch (error) { toast(error.message); }
    }
    root.addEventListener('click', clickPanel);
    for (const [name, key] of [['chatModel', 'model'], ['reasoningEffort', 'reasoningEffort']]) {
      $(`[name="${name}"]`).addEventListener('change', async event => {
        try { await bridge.setRuntimeSettings({ [key]: event.target.value }); toast('已切换，将用于下一次回答'); }
        catch (error) { toast(error.message); }
      });
    }
    $('[name="template"]').addEventListener('input', () => templateStatus('edited'));
    $('.yw-template-file').addEventListener('change', async () => {
      const file = $('.yw-template-file').files?.[0];
      if (!file) return;
      const button = $('[data-action="import-template"]'); button.disabled = true;
      try {
        if (file.size > bridge.templateLimit) throw new Error('模板超过 1 MB，请选择较小的 Markdown 模板。');
        const imported = bridge.decodeTemplate({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
        if (destroyed) return;
        $('[name="template"]').value = imported.text; templateName = imported.name; templateStatus('imported');
        toast('模板已导入，保存设置后生效');
      }
      catch (error) {
        if (destroyed) return;
        $('.yw-template-status').textContent = error.message; $('.yw-template-status').dataset.state = 'error';
      }
      finally { if (!destroyed) { button.disabled = false; $('.yw-template-file').value = ''; } }
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!data.busy) $('[data-action="send"]').click(); }
    });
    if (bridge.settingsOnly) { root.classList.add('yw-preferences'); $('[data-action="back"]').hidden = true; $('[data-action="settings"]').hidden = true; $('[data-action="close-pane"]').hidden = true; settings(true); }
    return {
      root, render, renderConfig, renderSaveState, settings, setTheme, toast, cancelVoice: voice.cancel,
      get currentKey() { return currentKey; },
      destroy() {
        destroyed = true;
        cancelFX(); leavingArt?.remove();
        voiceTest?.abort(); voice.cancel(); modelPicker.destroy();
        for (const menu of menus) { menu.animation?.cancel(); for (const fx of menu.itemFX) fx.cancel(); }
        doc.removeEventListener('pointerdown', outsideMenu);
        root.removeEventListener('keydown', menuKeys);
        root.removeEventListener('focusout', leaveMenu);
        root.removeEventListener('click', clickPanel);
        systemMotion.removeEventListener('change', finishReducedMotion);
        win.clearTimeout(toastTimer);
        if (layoutFrame) win.cancelAnimationFrame(layoutFrame);
        observer.disconnect();
        win.removeEventListener('resize', scheduleFit);
        doc.removeEventListener('scroll', scheduleFit, true);
        rendered.clear(); root.replaceChildren();
      }
    };
  }
  global.YueweiPanel = { mount };
})(this);
