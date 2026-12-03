const { test } = require('node:test');
const assert = require('node:assert/strict');
const { YueweiApp } = require('../src/content/app');
const sources = require('../src/content/sources');
const figurePosition = require('../src/content/figure-position');

function glyphs(text, y) {
  return [...text].map((c, i) => ({ c, rect: [10 + 5 * i, y, 15 + 5 * i, y + 8] }));
}
function setup() {
  const app = Object.create(YueweiApp.prototype);
  const coordinates = [], discussion = [], prepared = [];
  const pageTexts = ['3.4 参数表示\n两个嵌入层共享同一个权重矩阵。', '图 2：模型结构。'];
  const paper = { pages: 2, pageTexts, sections: sources.buildSectionIndex(pageTexts),
    figures: sources.buildFigureIndex(pageTexts), compare: false, attachmentKey: 'cited' };
  const pdfView = { _pdfPages: [{ chars: [...glyphs('3.4 参数表示', 180), ...glyphs('两个嵌入层共享同一个权重矩阵。', 80)], viewBox: [0, 0, 200, 200] },
    { chars: glyphs('图 2：模型结构。', 60), viewBox: [0, 0, 200, 200] }] };
  const items = [{ id: 1, key: 'original' }, { id: 2, key: 'cited' }, { id: 5, key: 'foreign', parentID: 77 }]
    .map(item => ({ parentID: 3, libraryID: 1, isPDFAttachment: () => true, ...item }));
  const session = { attachmentID: 1, attachmentKey: 'original', parentID: 3, libraryID: 1,
    turns: [{ id: 'reply', sourceKey: 'cited', sourcePages: 2 }] };
  const reader = { itemID: 2, _internalReader: { _primaryView: pdfView }, navigate: async loc => { coordinates.push(loc); } };
  const win = { reader };
  let bridge;
  Object.assign(app, { core: {}, views: new Set(), docks: new Map([[win, { keepDiscussion(...pair) { discussion.push(pair); } }]]),
    env: { YueweiFigurePosition: figurePosition, YueweiSources: sources,
      YueweiPanel: { mount(_, callbacks) { bridge = callbacks; return {}; } },
      Zotero: { Items: { getByLibraryAndKeyAsync: async (_, key) => items.find(item => item.key === key) }, getMainWindow: () => win } } });
  app.preparePaper = async s => { prepared.push(s.attachmentID); return paper; };
  const view = app.makeView({}, win);
  Object.assign(view, { session, item: { id: 3 } });
  return { app, view, bridge, pdfView, coordinates, discussion, prepared, paper };
}

test('a saved Chinese topic reaches body glyphs through the panel bridge even without a PDF.js window', async () => {
  const { bridge, coordinates, prepared, discussion, paper } = setup();
  const message = await bridge.openSource('reply', 1, paper.sections['3.4'].quote, '3.4', undefined, '权重共享');
  assert.deepEqual(prepared, [2]);
  assert.deepEqual(discussion, [[2, 3]]);
  assert.match(message, /中文段落/);
  const { position } = coordinates[0];
  assert.equal(position.pageIndex, 0);
  assert.ok(position.rects.length && position.rects.every(rect => rect[1] === 80));
});

test('the reader gets figure bounds when available and the caption when decoding fails', async () => {
  const { bridge, pdfView, coordinates, paper } = setup();
  const ops = { save: 10, restore: 11, transform: 12, paintImageXObject: 85 };
  const page = { getOperatorList: async () => ({ fnArray: [10, 12, 85, 11], argsArray: [[], [90, 0, 0, 70, 10, 75], [], []] }) };
  pdfView._iframeWindow = { pdfjsLib: { OPS: ops }, PDFViewerApplication: { pdfDocument: { async getPage(number) { assert.equal(number, 2); return page; } } } };
  const click = () => bridge.openSource('reply', 2, paper.figures['figure:2'].quote, undefined, 'figure:2');
  assert.match(await click(), /图像/);
  assert.deepEqual(coordinates[0].position, { pageIndex: 1, rects: [[10, 75, 100, 145]] });
  page.getOperatorList = async () => { throw Error('unavailable'); };
  assert.match(await click(), /图表标题/);
  assert.equal(coordinates[1].position.rects[0][1], 60);
});

test('a second click wins while the reader loads glyphs for a previous page', async () => {
  const { bridge, pdfView, coordinates } = setup();
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  const page = pdfView._pdfPages[0]; delete pdfView._pdfPages[0];
  pdfView._ensureBasicPageData = async index => { started.resolve(); await release.promise; pdfView._pdfPages[index] = page; };
  const previous = bridge.openSource('reply', 1, undefined, '3.4', undefined, '权重共享');
  await started.promise;
  await bridge.openSource('reply', 2, undefined, undefined, 'figure:2');
  release.resolve();
  assert.equal(await previous, '');
  assert.deepEqual(coordinates.map(loc => loc.position.pageIndex), [1]);
});

test('switching to a note cancels navigation before its parent has finished loading', async () => {
  const { bridge, app, view, coordinates, paper } = setup();
  const started = Promise.withResolvers(), release = Promise.withResolvers(), parent = Promise.withResolvers();
  app.preparePaper = async () => { started.resolve(); await release.promise; return paper; };
  const pending = bridge.openSource('reply', 1, undefined, '3.4', undefined, '权重共享');
  await started.promise;
  app.env.Zotero.Items.getAsync = () => parent.promise;
  app.update = () => {}; app.restoreSourceLinks = async () => {};
  app.sessionFor = async item => ({ attachmentID: item.id });
  const switched = app.bindItem(view, { isNote: () => true, parentID: 7 });
  assert.equal(view.session, null);
  release.resolve();
  assert.equal(await pending, '');
  assert.deepEqual(coordinates, []);
  parent.resolve({ id: 7 }); await switched;
  assert.equal(view.session.attachmentID, 7);
});

test('a missing glyph layer falls back to the cited page and a foreign or changed attachment is rejected', async () => {
  const { bridge, pdfView, coordinates, paper, view } = setup();
  pdfView._pdfPages = {};
  pdfView._ensureBasicPageData = async () => { throw Error('page unavailable'); };
  await bridge.openSource('reply', 1, undefined, '3.4', undefined, '权重共享');
  assert.deepEqual(coordinates, [{ pageIndex: 0 }]);
  paper.attachmentKey = 'foreign';
  await assert.rejects(bridge.openSource('reply', 1), /已移动或不可用/);
  view.session.turns[0].sourcePages = 1;
  await assert.rejects(bridge.openSource('reply', 1), /页数已变化/);
  assert.equal(coordinates.length, 1);
});
