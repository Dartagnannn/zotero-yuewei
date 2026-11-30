const { test } = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../src/content/sources.js');
const markdown = require('../src/content/markdown.js').create(
  require('../src/content/vendor/markdown-it.min.js'),
  require('../src/content/vendor/katex.min.js'),
  sources
);

const sections = sources.buildSectionIndex([
  '1 Introduction\n正文。',
  '3.4 Embeddings and Softmax\nSimilarly to other sequence transduction models.\n3.4 嵌入与 Softmax\n中文段落。',
  '5.3 Optimizer\n5.4 Regularization\n5.3 优化器\n5.4 正则化'
]);
const context = { sourcePages: 3, sections };

function render(text, source = context) {
  let html;
  // Capture the HTML that the real Markdown renderer passes to the browser.
  const doc = {
    defaultView: { DOMParser: class {
      parseFromString(value) { html = value; return { body: { childNodes: [] } }; }
    } },
    createDocumentFragment() { return { querySelectorAll() { return []; } }; }
  };
  markdown(text, doc, source);
  return html;
}

function renderedLinks(html) {
  return [...html.matchAll(/<a\b([^>]+)>(.*?)<\/a>/gs)].map(match => ({
    label: match[2],
    attributes: Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(attribute => [attribute[1], attribute[2]]))
  }));
}

test('section headings resolve to their actual PDF pages, with a Chinese heading preferred on aligned bilingual pages', () => {
  assert.deepEqual(sections, {
    '1': { page: 1, quote: '1 Introduction' },
    '3.4': { page: 2, quote: '3.4 嵌入与 Softmax' },
    '5.3': { page: 3, quote: '5.3 优化器' },
    '5.4': { page: 3, quote: '5.4 正则化' }
  });
  assert.deepEqual(sources.buildSectionIndex(['1 Introduction\n3.4. Embeddings and Softmax']), {
    '1': { page: 1, quote: '1 Introduction' },
    '3.4': { page: 1, quote: '3.4. Embeddings and Softmax' }
  });
});

test('conflicting numbered headings, contents leaders, data cells and prose fragments do not invent section positions', () => {
  const index = sources.buildSectionIndex([
    '3.4 Embeddings and Softmax ........ 2\n5.3 Optimizer\n12 小时。对于大型模型尚未完成\n3.8 million training tokens\n2014 English-French dataset consisting of 36M sentences\n3.7 = x+y\nWe refer to Section 3.9 in the paper.',
    '3.4 Embeddings and Softmax\n5.3 Different title\n5.4 Regularization\n5.4 Conflicting heading'
  ]);
  assert.deepEqual(index, { '3.4': { page: 2, quote: '3.4 Embeddings and Softmax' } });
  assert.deepEqual(sources.buildSectionIndex(null), {});
});

test('natural section and physical page citations resolve whole numbers and individually verified range endpoints', () => {
  const text = '（§3.4、§5.3–5.4）第 3.4 节，Sections 5.3–5.4，PDF 第2页，pp. 2–3，§３．４，§9.7，page 999。';
  const references = sources.sourceReferences(text, context);
  assert.deepEqual(references.map(ref => [text.slice(ref.start, ref.end), ref.page, ref.section]), [
    ['§3.4', 2, '3.4'], ['§5.3', 3, '5.3'], ['5.4', 3, '5.4'],
    ['第 3.4 节', 2, '3.4'], ['Sections 5.3', 3, '5.3'], ['5.4', 3, '5.4'],
    ['PDF 第2页', 2, undefined], ['pp. 2', 2, undefined], ['3', 3, undefined], ['§３．４', 2, '3.4']
  ]);
  const ambiguous = '版本 3.4，BLEU 5.3，抛物线 $x=5.4$，式 (3.4)，共 3 页，§3.4.99，Section 3.4a，HTTPS://site.test/§3.4';
  assert.deepEqual(sources.sourceReferences(ambiguous, context), []);
});

test('the saved Transformer answer renders clickable section references and its uniquely cited bold term', () => {
  const links = renderedLinks(render('（§3.4、§5.3–5.4）\n\n论文 §3.4 还提到**权重共享**。这是在说编码器的嵌入层。'));
  assert.deepEqual(links.map(link => [link.label, link.attributes['data-source-page'], link.attributes['data-source-section']]), [
    ['§3.4', '2', '3.4'], ['§5.3', '3', '5.3'], ['5.4', '3', '5.4'], ['§3.4', '2', '3.4'], ['<strong>权重共享</strong>', '2', '3.4']
  ]);
  assert.equal(links[0].attributes['data-source-quote'], '3.4 嵌入与 Softmax');
  assert.ok(links.every(link => link.attributes.href === '#' && link.attributes.class === 'yw-source-link'));
});

test('bold phrases do not acquire guessed sources across a clause, multiple sections, existing links, code or math', () => {
  const html = render('§3.4、§5.3 说明**两个部分**。\n\n§3.4 和 §9.7 说明**未知章节**。\n\n§3.4。**另一小句**。\n\n§3.4 **`代码`**。\n\n§3.4 **$x=3.4$**。\n\n**普通加粗**，版本3.4，`Section 3.4`，$3.4$。\n\n[**§3.4 的外部链接**](https://example.com)\n\n```\n§3.4\n```');
  const links = renderedLinks(html);
  assert.deepEqual(links.filter(link => link.attributes['data-source-page']).map(link => link.label), ['§3.4', '§5.3', '§3.4', '§3.4', '§3.4', '§3.4']);
  assert.equal(links.at(-1).attributes.href, 'https://example.com');
  assert.match(html, /<strong>两个部分<\/strong>/);
  assert.match(html, /<code>Section 3\.4<\/code>/);
});

test('explicit PDF source links keep their escaped quote and physical-page bounds under the numeric legacy bridge', () => {
  const html = render('[有效](yuewei-source:2 "这里是 <原文> & 引号") [越界](yuewei-source:999) [无效](yuewei-source:2/extra) [外部](https://example.com) PDF 第3页', 3);
  const links = renderedLinks(html);
  assert.equal(links[0].attributes['data-source-page'], '2');
  assert.match(links[0].attributes['data-source-quote'], /&lt;原文&gt; &amp;/);
  assert.equal(links[0].attributes.href, '#');
  assert.ok(!('data-source-page' in links[1].attributes) && !('data-source-page' in links[2].attributes));
  assert.equal(links[3].attributes.href, 'https://example.com');
  assert.equal(links[4].attributes['data-source-page'], '3');
});

test('the bilingual heading quote supplies an exact highlight on the Chinese side', () => {
  const chars = [];
  const addLine = (value, startX, y) => [...value].forEach((c, index) => {
    const x = startX + index * 5;
    chars.push({ c, rect: [x, y, x + 5, y + 8] });
  });
  addLine('3.4 Embeddings and Softmax', 10, 90);
  addLine('3.4 嵌入与 Softmax', 210, 90);
  addLine('中文原文段落', 210, 70);
  const result = sources.locate({ view: [0, 0, 400, 100], pageNumber: 2 }, chars, sections['3.4'].quote, true);
  assert.equal(result.exact, true);
  assert.equal(result.chinese, true);
  assert.ok(result.rects.every(rect => rect[0] >= 200));
});
