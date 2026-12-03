(function (global) {
  'use strict';
  function create(app, win) {
    const doc = win.document;
    const parent = doc.getElementById('browser') || doc.getElementById('zotero-reader')?.parentElement;
    if (!parent) return null;
    const dock = doc.createXULElement('vbox'); dock.id = 'yuewei-dock'; dock.className = 'yw-dock'; dock.hidden = true;
    const width = app.env.Zotero.Prefs.get('extensions.yuewei.panelWidth', true) || 440;
    dock.style.width = Math.max(320, Math.min(720, width)) + 'px';
    const splitter = doc.createXULElement('splitter'); splitter.id = 'yuewei-splitter'; splitter.hidden = true;
    splitter.setAttribute('resizebefore', 'closest'); splitter.setAttribute('resizeafter', 'closest'); splitter.setAttribute('orient', 'horizontal');
    const root = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div'); dock.append(root);
    parent.append(splitter, dock);
    const view = app.makeView(root, win); app.update(view);
    let selectedTree, open = false, destroyed = false, nativeCollapsed, citation;
    const toolbar = doc.getElementById('zotero-tabs-toolbar');
    let toggle;
    if (toolbar) {
      toggle = doc.createXULElement('toolbarbutton'); toggle.id = 'yuewei-toolbar-button'; toggle.className = 'zotero-tb-button';
      toggle.setAttribute('label', '阅微'); toggle.setAttribute('tooltiptext', '阅微 · 论文助手');
      toggle.setAttribute('image', 'chrome://yuewei/content/icon.svg'); toggle.setAttribute('aria-label', '阅微 · 论文助手');
      toggle.setAttribute('aria-controls', 'yuewei-dock'); toggle.setAttribute('aria-expanded', 'false');
      toggle.addEventListener('command', () => app.togglePane(win).catch(error => app.showError(win, error)));
      toolbar.append(toggle);
    }
    function currentItem() {
      const reader = win.reader || app.env.Zotero.Reader.getByTabID(win.Zotero_Tabs?.selectedID);
      if (reader?.itemID) return app.env.Zotero.Items.get(reader.itemID);
      const selected = win.ZoteroPane?.getSelectedItems() || [];
      return selected.length === 1 ? selected[0] : null;
    }
    function bindSelection() {
      const tree = win.ZoteroPane?.itemsView;
      if (!tree?.onSelect || tree === selectedTree) return;
      selectedTree?.onSelect.removeListener(sync); selectedTree = tree; tree.onSelect.addListener(sync);
    }
    async function sync() {
      if (!open || destroyed) return;
      bindSelection(); await app.bindItem(view, discussionItem());
    }
    function discussionItem() {
      const item = currentItem();
      if (citation && item?.id === citation.targetID) return app.env.Zotero.Items.get(citation.discussionID) || item;
      if (item?.id !== citation?.discussionID) citation = null;
      return item;
    }
    function saveWidth() {
      if (open && !destroyed) app.env.Zotero.Prefs.set('extensions.yuewei.panelWidth', Math.round(dock.getBoundingClientRect().width), true);
    }
    function hide() {
      const returnToToolbar = !destroyed && dock.contains(doc.activeElement);
      view.sourceRequest++; view.ui.cancelVoice(); open = false; dock.hidden = true; splitter.hidden = true; toggle?.setAttribute('aria-expanded', 'false');
      if (nativeCollapsed !== undefined && win.ZoteroPane?.itemPane) win.ZoteroPane.itemPane.collapsed = nativeCollapsed;
      nativeCollapsed = undefined;
      if (returnToToolbar) toggle?.focus({ preventScroll: true });
    }
    const onUnload = event => { if (event.target === doc) app.unloadWindow(win); };
    win.addEventListener('mouseup', saveWidth); win.addEventListener('unload', onUnload); bindSelection();
    return {
      view, element: dock, get open() { return open; }, sync,
      keepDiscussion(targetID, discussionID) { citation = { targetID, discussionID }; },
      async show(item) {
        if (!open && win.ZoteroPane?.itemPane) { nativeCollapsed = win.ZoteroPane.itemPane.collapsed; win.ZoteroPane.itemPane.collapsed = true; }
        open = true; dock.hidden = false; splitter.hidden = false; toggle?.setAttribute('aria-expanded', 'true');
        root.classList.toggle('yw-reduced-motion', app.getConfig().motion === false);
        bindSelection(); await app.bindItem(view, item?.id === citation?.targetID ? discussionItem() : (item || discussionItem()));
      },
      hide,
      destroy() {
        saveWidth(); destroyed = true; hide(); win.removeEventListener('mouseup', saveWidth); win.removeEventListener('unload', onUnload);
        selectedTree?.onSelect.removeListener(sync); dock.remove(); splitter.remove(); toggle?.remove();
      }
    };
  }
  global.YueweiDock = { create };
})(this);
