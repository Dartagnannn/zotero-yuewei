(() => {
  // Zotero runs pane scripts before inserting their XHTML fragment, then
  // dispatches a non-bubbling load event on each top-level fragment element.
  const mount = event => {
    if (event && event.target.id !== 'yw-preferences-pane') return;
    Zotero.Yuewei.attachPreferences(document.getElementById('yw-preferences'));
  };
  document.addEventListener('load', mount, true);
  mount();
})();
