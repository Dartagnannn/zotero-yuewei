var app;
var chromeHandle;

async function startup({ id, rootURI }) {
  await Zotero.initializationPromise;
  const manifestURI = Services.io.newURI(rootURI + 'manifest.json');
  chromeHandle = Cc['@mozilla.org/addons/addon-manager-startup;1']
    .getService(Ci.amIAddonManagerStartup).registerChrome(manifestURI, [
      ['content', 'yuewei', 'content/'],
      ['locale', 'yuewei', 'zh-CN', 'locale/zh-CN/'],
      ['locale', 'yuewei', 'en-US', 'locale/en-US/']
    ]);
  const scope = { Zotero, Services, ChromeUtils, Cc, Ci, IOUtils, PathUtils, URL, TextDecoder,
    setTimeout, clearTimeout, rootURI };
  scope.globalThis = scope;
  scope.self = scope;
  const load = script => Services.scriptloader.loadSubScriptWithOptions(rootURI + 'content/' + script, { target: scope, ignoreCache: true });
  load('theme-default.js');
  if (scope.YueweiBuild.characters) load('character-themes.js');
  for (const script of ['vendor/markdown-it.min.js', 'vendor/katex.min.js', 'core.js', 'sources.js', 'markdown.js', 'obsidian.js', 'figure-position.js', 'model-picker.js', 'themes.js', 'voice-windows.js', 'voice.js', 'panel.js', 'dock.js', 'app.js']) load(script);
  app = new scope.YueweiApp(scope);
  Zotero.Yuewei = app;
  await app.startup();
}

async function shutdown() {
  if (app) await app.shutdown();
  delete Zotero.Yuewei;
  chromeHandle?.destruct();
  app = null;
  chromeHandle = null;
}

function install() {}
function uninstall() {}
function onMainWindowLoad({ window }) { app?.loadWindow(window); }
function onMainWindowUnload({ window }) { app?.unloadWindow(window); }
