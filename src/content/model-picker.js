(function (global) {
  'use strict';
  function mount(root, bridge) {
    const win = root.ownerDocument.defaultView, doc = root.ownerDocument;
    const $ = selector => root.querySelector(selector);
    const field = $('.yw-model-field'), select = $('[name="model"]'), custom = $('[name="customModel"]');
    const search = $('[name="modelFilter"]'), refresh = $('[data-model-action="refresh"]');
    const toggle = $('[data-model-action="manual"]'), message = $('.yw-model-status');
    const endpoint = $('[name="endpoint"]'), password = $('[name="apiKey"]'), remove = $('[data-action="remove-key"]');
    let models = [], selected = '', manual = false, opened = false, destroyed = false;
    let request = 0, controller, timer, source = '', savedKeySource = '', addressEdit;

    const value = () => manual ? custom.value.trim() : selected;
    const ownsSavedKey = () => !!source && source === savedKeySource;
    function keyHint() {
      password.placeholder = ownsSavedKey() ? '已保存，留空保持；填写可替换' : '输入密钥（本地无鉴权服务可留空）';
      remove.hidden = !ownsSavedKey();
    }
    // A typed change can pass through several different paths before finishing
    // at an equivalent URL. Keep the original draft off the form while editing;
    // it may only reappear for its original canonical endpoint.
    function startAddressEdit() {
      addressEdit = source ? { source, password: password.value, selected, custom: custom.value } : null;
    }
    function finishAddressEdit() { addressEdit = null; }
    function syncEndpoint() {
      const next = bridge.chatEndpointKey(endpoint.value);
      if (source === next) return false;
      cancel();
      source = next;
      const original = addressEdit && addressEdit.source === next ? addressEdit : null;
      password.value = original?.password || ''; selected = original?.selected || ''; custom.value = original?.custom || '';
      models = []; search.value = ''; renderOptions(); keyHint();
      return true;
    }
    function config() {
      syncEndpoint();
      return { endpoint: endpoint.value.trim(), apiKey: source ? password.value.trim() : '' };
    }
    function status(text, state = '') { message.textContent = text; message.dataset.state = state; }
    function busy(active) {
      field.setAttribute('aria-busy', String(active)); refresh.disabled = active;
      refresh.textContent = active ? '正在获取…' : models.length ? '↻ 刷新列表' : '获取模型';
    }
    function cancel() {
      request++; win.clearTimeout(timer); controller?.abort(); controller = null; busy(false);
    }
    function autoAllowed() {
      const current = config();
      try {
        const url = new URL(current.endpoint);
        return !!source && (!!current.apiKey || ownsSavedKey() || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
      }
      catch (_) { return false; }
    }
    function renderOptions() {
      const query = search.value.trim().toLocaleLowerCase();
      const filtered = models.filter(id => id.toLocaleLowerCase().includes(query));
      select.replaceChildren();
      const option = (id, text) => {
        const node = doc.createElementNS('http://www.w3.org/1999/xhtml', 'option');
        node.value = id; node.textContent = text; select.append(node);
      };
      option('', models.length ? (filtered.length ? '请选择一个模型' : '没有匹配的模型，试试其他关键词') : '先获取上游模型列表');
      if (selected && !filtered.includes(selected)) option(selected, selected + (models.includes(selected) ? '（当前选择）' : models.length ? '（未在本次列表中）' : '（当前配置）'));
      for (const id of filtered) option(id, id);
      select.value = selected;
      select.disabled = !models.length && !selected;
      select.hidden = manual;
      $('.yw-model-search').hidden = manual || models.length < 9;
      $('.yw-manual-model').hidden = !manual;
      toggle.textContent = manual ? '从列表选择' : '手动输入模型 ID';
      $('.yw-model-count').textContent = models.length ? (query ? `${filtered.length} / ${models.length} 个模型` : `${models.length} 个上游模型`) : '';
    }
    async function load() {
      const current = config();
      cancel();
      const id = request;
      controller = new win.AbortController(); const signal = controller.signal;
      busy(true); status('正在向上游获取可用模型…', 'loading');
      try {
        const result = await bridge.fetchModels(current, signal);
        if (destroyed || !opened || id !== request) return;
        models = result; renderOptions();
        status(selected && !models.includes(selected)
          ? '列表已更新。当前配置未出现在列表中，可重新选择或保留原模型。'
          : '已从上游获取。选择模型后保存设置。', 'success');
      }
      catch (error) {
        if (destroyed || !opened || id !== request || signal.aborted) return;
        status(error.message || '获取失败，请检查地址和 Key 后刷新。', 'error');
      }
      finally { if (!destroyed && id === request) { controller = null; busy(false); } }
    }
    function schedule(delay = 650) {
      if (autoAllowed()) timer = win.setTimeout(load, delay);
      else status('填好地址和 Key 后自动获取；无鉴权接口可直接点击“获取模型”。');
    }
    function onInput(event) {
      if (event.target === search) { renderOptions(); return; }
      if (!['endpoint', 'apiKey'].includes(event.target.name)) return;
      cancel();
      syncEndpoint();
      models = []; search.value = ''; renderOptions();
      if (autoAllowed()) status('地址或 Key 已更新，准备获取模型…', 'loading');
      schedule();
    }
    function onChange(event) {
      if (event.target === select) selected = select.value;
      if (event.target === endpoint && syncEndpoint()) { cancel(); schedule(); }
    }
    function onClick(event) {
      const button = event.target.closest('[data-model-action]');
      if (!button || button.disabled) return;
      event.preventDefault();
      if (button === refresh) { load(); return; }
      if (button === toggle) {
        if (manual) selected = custom.value.trim();
        else custom.value = selected;
        manual = !manual; renderOptions();
        (manual ? custom : select).focus();
      }
    }
    endpoint.addEventListener('focus', startAddressEdit);
    endpoint.addEventListener('blur', finishAddressEdit);
    root.addEventListener('input', onInput); root.addEventListener('change', onChange); root.addEventListener('click', onClick);
    return {
      get value() { return value(); },
      config,
      get keyEndpoint() { syncEndpoint(); return ownsSavedKey() ? endpoint.value.trim() : ''; },
      open(saved) {
        cancel(); opened = true; models = []; selected = saved.model || '';
        addressEdit = null; password.value = ''; source = bridge.chatEndpointKey(endpoint.value);
        savedKeySource = saved.hasKey ? bridge.chatEndpointKey(saved.endpoint) : '';
        custom.value = selected; manual = false; search.value = ''; keyHint();
        renderOptions(); busy(false); status('填好地址和 Key 后自动获取模型列表。'); schedule(0);
      },
      saved(saved, submitted) {
        syncEndpoint();
        if (source === bridge.chatEndpointKey(submitted.endpoint) && password.value.trim() === submitted.apiKey) password.value = '';
        savedKeySource = saved.hasKey ? bridge.chatEndpointKey(saved.endpoint) : '';
        addressEdit = null; keyHint();
      },
      removed(address) {
        if (savedKeySource === bridge.chatEndpointKey(address)) savedKeySource = '';
        addressEdit = null; keyHint();
      },
      close() { opened = false; addressEdit = null; password.value = ''; cancel(); },
      destroy() {
        destroyed = true; opened = false; addressEdit = null; password.value = ''; cancel();
        endpoint.removeEventListener('focus', startAddressEdit); endpoint.removeEventListener('blur', finishAddressEdit);
        root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); root.removeEventListener('click', onClick);
      }
    };
  }
  global.YueweiModelPicker = { mount };
})(this);
