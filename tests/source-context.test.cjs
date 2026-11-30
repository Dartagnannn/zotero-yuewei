const { test } = require('node:test');
const assert = require('node:assert/strict');
const { YueweiApp } = require('../src/content/app.js');
const { sessionKey } = require('../src/content/core.js');
const sources = require('../src/content/sources.js');

test('reopening a saved conversation restores the index for each source attachment without rewriting answers', async () => {
  const app = Object.create(YueweiApp.prototype);
  const session = { libraryID: 1, attachmentID: 10, attachmentKey: 'original', parentID: 2,
    turns: [{ answer: '旧版 §3.4' }, { answer: '§3.4', sourceKey: 'compare', sourcePages: 3 }] };
  const view = { session, request: 1 };
  const items = ['original', 'compare', 'other'].map((key, i) => ({
    id: 10 + i, libraryID: 1, key, parentID: i < 2 ? 2 : 44, isPDFAttachment: () => true, getFilePathAsync: async () => key + '.pdf'
  }));
  const pages = [['1 Introduction', '3.4 Embeddings'], ['1 引言', '一些说明', '3.4 嵌入表示']];
  const reads = [];
  app.core = { sessionKey }; app.extractions = new Map(); app.isCompare = () => false; app.update = () => {};
  app.env = { IOUtils: { exists: async () => true, stat: async () => ({ lastModified: 1, size: 100 }) },
    YueweiSources: sources, Zotero: { Items: { getAsync: async id => items.find(item => item.id === id),
      getByLibraryAndKeyAsync: async (lib, key) => items.find(item => item.libraryID === lib && item.key === key) },
    PDFWorker: { getFullText: async id => {
      reads.push(id); const texts = pages[id - 10]; return { text: texts.join('\f') + '\n正文足够长以便可靠提取并供讨论。', totalPages: texts.length, extractedPages: texts.length };
    } }, debug() {} } };
  const saved = JSON.stringify(session);
  await Promise.all([app.restoreSourceLinks(view, session, 1), app.restoreSourceLinks(view, session, 1)]);
  assert.deepEqual(reads, [10, 11]);
  assert.equal(app.sourceContext(session, session.turns[0]).sections['3.4'].page, 2);
  assert.equal(app.sourceContext(session, session.turns[1]).sections['3.4'].page, 3);
  assert.equal(app.sourceContext(session, { sourceKey: 'compare', sourcePages: 4 }).sourcePages, 0);
  assert.equal(JSON.stringify(session), saved);
  await assert.rejects(app.citationAttachment(session, 'other'), /移动或不可用/);
});
