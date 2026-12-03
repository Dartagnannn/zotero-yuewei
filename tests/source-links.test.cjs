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

test('figure and table references resolve verified bilingual captions and distinct compound numbers', () => {
  const figures = sources.buildFigureIndex([
    'Figure 1: Transformer architecture.\n图 1：Transformer 模型架构。\n如图2所示。',
    'Figure 2: Multi-head attention.\n图 2：多头注意力。\nTable 2: Results.\n表2：实验结果。',
    '图 2-3：局部特征对比。\n图 9：重复图注。',
    '图 9：冲突图注。'
  ]);
  assert.deepEqual(figures, {
    'figure:1': { page: 1, quote: '图 1:Transformer 模型架构。' },
    'figure:2': { page: 2, quote: '图 2:多头注意力。' },
    'table:2': { page: 2, quote: '表2:实验结果。' },
    'figure:2-3': { page: 3, quote: '图 2-3:局部特征对比。' }
  });
  const text = '图 １、Fig. 2、表2，以及图2-3和图9。';
  assert.deepEqual(sources.sourceReferences(text, { sourcePages: 4, figures }).map(ref => [text.slice(ref.start, ref.end), ref.page, ref.figure]), [
    ['图 １', 1, 'figure:1'], ['Fig. 2', 2, 'figure:2'], ['表2', 2, 'table:2'], ['图2-3', 3, 'figure:2-3']
  ]);
  const links = renderedLinks(render('**多头注意力**见图2。表2展示结果。', { sourcePages: 4, figures }));
  assert.deepEqual(links.map(link => [link.label, link.attributes['data-source-figure'], link.attributes['data-source-quote'], link.attributes['data-source-topic']]), [
    ['<strong>多头注意力</strong>', 'figure:2', figures['figure:2'].quote, '多头注意力'],
    ['图2', 'figure:2', figures['figure:2'].quote, '多头注意力'],
    ['表2', 'table:2', figures['table:2'].quote, undefined]
  ]);
  assert.deepEqual(sources.resolveReference({ pageTexts: ['第一张图', '图 2：多头注意力。'], figures }, { page: 2, figure: 'figure:2', topic: '多头注意力' }), { ...figures['figure:2'], kind: 'caption' });
});

test('the resolver prefers an exact Chinese passage and expands only unambiguous short omissions', () => {
  const text = '3.4 嵌入与 Softmax\n我们将输入标记映射为向量。\n在我们的模型中，两个嵌入层与softmax前的线性变换共享同一个权重矩阵，这与[30]类似。';
  const paper = { pageTexts: [text], sections: sources.buildSectionIndex([text]) };
  const quote = '两个嵌入层与softmax前的线性变换';
  assert.deepEqual(sources.resolveReference(paper, { page: 1, quote, section: '3.4' }), { page: 1, quote, kind: 'exact' });
  assert.deepEqual(sources.resolveReference(paper, { page: 1, quote: '两个嵌入层……同一个权重矩阵' }), {
    page: 1, quote: '两个嵌入层与softmax前的线性变换共享同一个权重矩阵', kind: 'exact'
  });
  assert.deepEqual(sources.resolveReference({ pageTexts: [text + '。另一个描述提到同一个权重矩阵。'] }, { page: 1, quote: '两个嵌入层……同一个权重矩阵' }), { page: 1, quote: '', kind: 'page' });
});

test('a cited bold topic locates a unique Chinese sentence within its section even on a later physical page', () => {
  const pageTexts = [
    '3.4 Embeddings and Softmax\n3.4 嵌入与 Softmax\n我们将输入标记映射为向量。',
    '在我们的模型中,两个嵌入层与softmax前的线性变换共享同一个权重矩阵,这与[30]类似。\n4 Why Self-Attention\n4 为什么采用自注意力\n接下来的章节也讨论权重共享。',
    '看到权重共享也不要误跳。'
  ];
  const paper = { pageTexts, sections: sources.buildSectionIndex(pageTexts) };
  const ref = { section: '3.4', page: 1, quote: paper.sections['3.4'].quote, topic: '权重共享' };
  assert.deepEqual(sources.resolveReference(paper, ref), {
    page: 2, quote: '在我们的模型中,两个嵌入层与softmax前的线性变换共享同一个权重矩阵,这与[30]类似。', kind: 'paragraph'
  });
  const links = renderedLinks(render('论文 §3.4 还提到**权重共享**。', { sourcePages: 3, sections: paper.sections }));
  assert.deepEqual(links.map(link => link.attributes['data-source-topic']), ['权重共享', '权重共享']);
  pageTexts[0] += '\n编码器的两个层也共享权重参数。';
  assert.deepEqual(sources.resolveReference(paper, ref), { ...paper.sections['3.4'], kind: 'section' });
  assert.deepEqual(sources.resolveReference(paper, { page: 1, quote: '根本没有出现的句子' }), { page: 1, quote: '', kind: 'page' });
});

test('standalone figure labels and saved figure links use the verified caption, including captions without a colon', () => {
  const pageTexts = [
    '图 1 所示内容很重要。\n表 2 汇总了我们的结果。',
    'Figure 1: Central region.\n图 1 中心区域的注意力分布。\n表 2 各模型计算开销',
    '表 2 中的结果表明这一点。\n表 3 ...... 5'
  ];
  const figures = sources.buildFigureIndex(pageTexts);
  assert.deepEqual(figures, {
    'figure:1': { page: 2, quote: '图 1 中心区域的注意力分布。' },
    'table:2': { page: 2, quote: '表 2 各模型计算开销' }
  });
  const links = renderedLinks(render('图 1。\n\n[表 2](yuewei-source:1 "Original English text")', { sourcePages: 3, figures }));
  assert.deepEqual(links.map(link => [link.label, link.attributes['data-source-page'], link.attributes['data-source-figure'], link.attributes['data-source-quote']]), [
    ['图 1', '2', 'figure:1', figures['figure:1'].quote],
    ['表 2', '2', 'table:2', figures['table:2'].quote]
  ]);
});

test('a plain Chinese claim uses its unique physical page citation without guessing across multiple citations or non-prose tokens', () => {
  const links = renderedLinks(render('权重共享（见 PDF 第2页）。\n\n第2页指出权重共享。\n\n共同的论点见第2页、§9.7。\n\n`权重共享`见第2页。\n\n[外部权重共享](https://example.com)见第2页。\n\n$\\text{权重共享}$见第2页。'));
  assert.deepEqual(links.filter(link => link.attributes['data-source-page']).map(link => [link.label, link.attributes['data-source-topic']]), [
    ['权重共享', '权重共享'], ['PDF 第2页', '权重共享'],
    ['第2页', '权重共享'], ['权重共享', '权重共享'],
    ['第2页', undefined], ['第2页', undefined], ['第2页', undefined], ['第2页', undefined]
  ]);
});

test('saved Chinese topic links use matching Chinese passages before an older English citation, preserving exact Chinese quotations', () => {
  const quote = 'In our model, we share the same weight matrix.';
  const chinese = '在我们的模型中，两个嵌入层共享同一个权重矩阵。';
  const pageTexts = [quote + '\n' + chinese + '\n我们还提出了其他方法。'];
  const paper = { pageTexts };
  const [link] = renderedLinks(render(`[权重共享](yuewei-source:1 "${quote}")`, 1));
  const topic = link.attributes['data-source-topic'];
  assert.equal(topic, '权重共享');
  assert.deepEqual(sources.resolveReference(paper, { page: 1, quote, topic }), {
    page: 1, quote: chinese.normalize('NFKC'), kind: 'paragraph'
  });
  const explicit = '两个嵌入层共享同一个权重矩阵';
  assert.deepEqual(sources.resolveReference(paper, { page: 1, quote: explicit, topic: '其他方法' }), {
    page: 1, quote: explicit, kind: 'exact'
  });
});
