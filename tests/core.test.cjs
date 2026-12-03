const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/content/core.js');

test('API address accepts base and exact paths and rejects unsafe protocols', () => {
  assert.equal(core.endpointURL('https://example.com'), 'https://example.com/v1/chat/completions');
  assert.equal(core.endpointURL('https://example.com/v1/'), 'https://example.com/v1/chat/completions');
  assert.equal(core.endpointURL('http://localhost:1234/api/v1/chat/completions'), 'http://localhost:1234/api/v1/chat/completions');
  assert.throws(() => core.endpointURL('file:///secret'));
  assert.throws(() => core.endpointURL('https://user:pass@example.com/v1'));
});

test('DeepSeek ASR uses the official route and uploads only a WAV file', async () => {
  for (const address of ['https://api.deepseek.com', 'https://api.deepseek.com/v1', 'https://api.deepseek.com/v1/tools/asr']) {
    assert.equal(core.transcriptionURL(address), 'https://api.deepseek.com/v1/tools/asr');
  }
  assert.throws(() => core.transcriptionURL('http://api.deepseek.com/v1'), /HTTPS/);
  assert.throws(() => core.transcriptionURL('https://api.deepseek.com/v1?key=secret'));
  assert.equal(core.transcriptionURL('http://127.0.0.1:8077/v1'), 'http://127.0.0.1:8077/v1/audio/transcriptions');
  const form = new FormData();
  form.set('file', new Blob([Buffer.from('RIFF fixture')], { type: 'audio/wav' }), 'sample.wav');
  const result = await core.transcribe({ endpoint: 'https://api.deepseek.com/v1', key: 'mock-asr-key', model: 'inapplicable-model', form,
    fetchImpl: async (url, request) => {
      assert.equal(url, 'https://api.deepseek.com/v1/tools/asr');
      assert.equal(request.headers.Authorization, 'Bearer mock-asr-key');
      assert.deepEqual([...request.body.keys()], ['file']);
      return Response.json({ text: '语音测试', duration_ms: 1500 });
    }
  });
  assert.equal(result, '语音测试');
  form.set('file', new Blob(['invalid format'], { type: 'audio/webm' }), 'sample.webm');
  await assert.rejects(core.transcribe({ endpoint: 'https://api.deepseek.com', form, fetchImpl: () => assert.fail() }), /Ogg Opus/);
});

test('model discovery derives the same upstream prefix as chat, including complete endpoint addresses', () => {
  assert.equal(core.modelsURL('https://example.com'), 'https://example.com/v1/models');
  assert.equal(core.modelsURL('https://example.com/v1/'), 'https://example.com/v1/models');
  assert.equal(core.modelsURL('http://localhost:1234/proxy/api/v1/chat/completions/'), 'http://localhost:1234/proxy/api/v1/models');
  assert.equal(core.modelsURL('https://example.com/v1/models'), 'https://example.com/v1/models');
  assert.equal(core.endpointURL('https://example.com/v1/models/'), 'https://example.com/v1/chat/completions');
  assert.throws(() => core.modelsURL('https://user:secret@example.com/v1'));
  assert.throws(() => core.modelsURL('https://example.com/v1?key=secret'));
});

test('model discovery authenticates with the draft key and preserves, deduplicates and sorts upstream IDs', async () => {
  let request;
  const controller = new AbortController();
  const ids = await core.listModels({ endpoint: 'https://upstream.example/api/v1/chat/completions', key: 'draft-fixture', signal: controller.signal,
    fetchImpl: async (url, options) => { request = { url, ...options }; return Response.json({ data: [{ id: 'model-10' }, { id: 'model-2' }, { id: 'model-2' }, { id: ' 医学/模型 ' }, { name: 'alias-model' }, {}, null, { id: 42 }] }); }
  });
  assert.deepEqual(new Set(ids), new Set(['model-10', 'model-2', '医学/模型', 'alias-model']));
  assert.ok(ids.indexOf('model-2') < ids.indexOf('model-10'));
  assert.equal(request.url, 'https://upstream.example/api/v1/models');
  assert.equal(request.method, 'GET');
  assert.equal(request.headers.Authorization, 'Bearer draft-fixture');
  assert.equal(request.signal, controller.signal);
  assert.equal(request.redirect, 'error');
  assert.equal(request.body, undefined);
});

test('model discovery supports unauthenticated services and common array response shapes', async () => {
  for (const data of [['custom-a', 'custom-b'], { models: [{ name: 'custom-a' }, { id: 'custom-b' }] }]) {
    const ids = await core.listModels({ endpoint: 'http://localhost:1234/v1', fetchImpl: async (_, options) => {
      assert.equal(options.headers.Authorization, undefined); return Response.json(data);
    } });
    assert.deepEqual(ids, ['custom-a', 'custom-b']);
  }
});

test('model discovery reports authentication, unsupported lists, empty lists and malformed replies without leaking keys', async () => {
  const options = { endpoint: 'https://example.com/v1', key: 'private-model-fixture' };
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => Response.json({ error: { message: options.key + ' invalid' } }, { status: 401 }) }), error => /401/.test(error.message) && !error.message.includes(options.key));
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => new Response('Missing', { status: 404 }) }), /手动输入/);
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => Response.json({ data: [] }) }), /列表为空/);
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => new Response('<html>Sign in</html>') }), /有效 JSON/);
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => Response.json({ other: [] }) }), /列表格式/);
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => Response.json({ error: { message: options.key + ' error' } }) }), error => !error.message.includes(options.key));
  await assert.rejects(core.listModels({ ...options, fetchImpl: async () => { throw new Error(options.key + ' network error'); } }), error => !error.message.includes(options.key));
});

test('Markdown template import preserves Chinese, YAML, indentation and newlines across UTF-8 and UTF-16 files', () => {
  const text = '---\ntitle: "{{title}}"\n---\n\n# 医学图像笔记\n\n    保留缩进\n';
  const utf8 = new Uint8Array(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]));
  assert.deepEqual(core.decodeTemplate({ name: '我的模板.MD', bytes: utf8 }), { name: '我的模板.MD', text });
  const utf16 = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
  assert.equal(core.decodeTemplate({ name: 'template.markdown', bytes: utf16 }).text, text);
  assert.throws(() => core.decodeTemplate({ name: 'paper.pdf', bytes: utf8 }), /请选择/);
  assert.throws(() => core.decodeTemplate({ name: 'empty.md', bytes: new Uint8Array() }), /为空/);
  assert.throws(() => core.decodeTemplate({ name: 'broken.md', bytes: new Uint8Array([0xff, 0, 0x80]) }), /编码/);
});

test('reasoning strength is sent only when selected and invalid strengths never reach the upstream', async () => {
  const bodies = [];
  const options = { endpoint: 'https://example.com/v1', model: 'test-model', messages: [], fetchImpl: async (_, request) => {
    bodies.push(JSON.parse(request.body)); return Response.json({ choices: [{ message: { content: 'OK' } }] });
  } };
  await core.chat(options);
  assert.equal(Object.hasOwn(bodies[0], 'reasoning_effort'), false);
  await core.chat({ ...options, reasoningEffort: 'high' });
  assert.equal(bodies[1].reasoning_effort, 'high');
  await assert.rejects(core.chat({ ...options, reasoningEffort: 'invalid' }), /推理强度/);
  assert.equal(bodies.length, 2);
});

test('full document and completed history survive without truncation', () => {
  const text = '完整正文'.repeat(40000) + 'END_OF_FULL_PAPER';
  const messages = core.buildMessages({ paper: { title: '论文', text }, history: [
    { question: '之前的问题', answer: '完整回答', status: 'complete' },
    { question: '失败请求', answer: '', status: 'error' },
    { question: '手动中断', answer: '已生成内容', status: 'stopped' }
  ], question: '继续讨论' });
  assert.ok(!messages[0].content.includes(text));
  assert.ok(messages.at(-1).content.includes(text));
  assert.equal(messages.length, 6);
  assert.match(messages[4].content, /手动中断/);
  assert.ok(messages.at(-1).content.endsWith('本轮问题：\n继续讨论'));
  assert.ok(core.tasks.pre.prompt.includes('不能每题只给一句结论'));
});

test('pre-read and follow-up send every bilingual page with the current question, even after a mistaken answer', async () => {
  const pageTexts = Array.from({ length: 18 }, (_, i) => 'Page ' + (i + 1) + '\n' + '投影变换 Perspective transformation. '.repeat(120) + '页尾 ' + (i + 1));
  const paper = { title: '多视角检测', pages: 18, text: pageTexts.join('\f'), pageTexts };
  const oldTurn = { question: '你看到文章了吗？', answer: '请上传论文，我没有收到正文。', status: 'complete' };
  for (const question of [core.tasks.pre.prompt, '第十八页写了什么？']) {
    const messages = core.buildMessages({ paper, history: [oldTurn], question });
    await core.chat({ endpoint: 'http://localhost/v1', model: 'fixture', messages, fetchImpl: async (_, req) => {
      const sent = JSON.parse(req.body).messages, current = sent.at(-1);
      assert.equal(current.role, 'user');
      assert.equal(sent.at(-2).content, oldTurn.answer);
      assert.ok(current.content.includes(paper.title) && current.content.includes('18 页，' + paper.text.length + ' 个字符'));
      assert.ok(current.content.endsWith('\n</paper>\n\n本轮问题：\n' + question));
      assert.deepEqual([...current.content.matchAll(/<pdf_page number="(\d+)">\n([\s\S]*?)\n<\/pdf_page>/g)].map(m => [Number(m[1]), m[2]]), pageTexts.map((page, i) => [i + 1, page]));
      assert.ok(sent.slice(0, -1).every(m => !m.content.includes(pageTexts[0])));
      return Response.json({ choices: [{ message: { content: 'OK' } }] });
    } });
  }
  assert.throws(() => core.buildMessages({ paper: { title: '扫描件', text: ' \f ' }, question: '预读' }), /OCR/);
});

test('the paper prompt requests exact Chinese passages and numbered captions for clickable citations', () => {
  const messages = core.buildMessages({ paper: { title: '论文', text: '双语正文', pageTexts: ['双语正文'], pages: 1 }, question: '解释图1' });
  const prompt = messages.map(message => message.content).join('\n');
  assert.match(prompt, /双语页优先复制中文原文/);
  assert.match(prompt, /复制具体句子，避免只引用章节标题/);
  assert.match(prompt, /逐字复制包含图号或表号的图注/);
  assert.match(prompt, /不要用改写、省略号或翻译代替原文/);
});

test('SSE decoder handles CRLF split at every character and multiline data', () => {
  const output = [], parser = new core.SSEParser(value => output.push(value));
  const text = ':keepalive\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"中文"}}]}\r\n\r\ndata: [DONE]\r\n\r\n';
  for (const char of text) parser.push(char);
  parser.push('', true);
  assert.equal(output[0].choices[0].delta.content, '中文');
  assert.equal(parser.done, true);
});

function streamingResponse(text, step = 1) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i += step) controller.enqueue(bytes.slice(i, i + step));
    controller.close();
  }}), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

test('chat retains Chinese UTF8 content across partial network packets and imposes no output token cap', async () => {
  let request;
  const result = await core.chat({ endpoint: 'https://example.com/v1', key: 'fixture', model: 'test', messages: [], onDelta: () => {},
    fetchImpl: async (url, options) => {
      request = JSON.parse(options.body);
      return streamingResponse('data: {"choices":[{"delta":{"content":"认真解释：医学图像。"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    } });
  assert.equal(result.answer, '认真解释：医学图像。');
  assert.equal(result.finishReason, 'stop');
  assert.equal(request.max_tokens, undefined);
  assert.equal(request.max_completion_tokens, undefined);
});

test('JSON compatibility, HTTP errors, and stream errors are reported with credentials removed', async () => {
  const opts = { endpoint: 'https://example.com/v1', key: 'private-fixture-token', model: 'test', messages: [] };
  const result = await core.chat({ ...opts, fetchImpl: async () => Response.json({ choices: [{ message: { content: '完整正文' }, finish_reason: 'stop' }] }) });
  assert.equal(result.answer, '完整正文');
  await assert.rejects(core.chat({ ...opts, fetchImpl: async () => Response.json({ error: { message: 'private-fixture-token invalid' } }, { status: 401 }) }), error => !error.message.includes(opts.key) && error.message.includes('401'));
  await assert.rejects(core.chat({ ...opts, fetchImpl: async () => streamingResponse('data: {"error":{"message":"private-fixture-token error"}}\n\n') }), error => !error.message.includes(opts.key));
});

test('unexpected stream termination preserves partial content and is not marked complete', async () => {
  let partial = '';
  await assert.rejects(core.chat({ endpoint: 'https://example.com/v1', model: 'test', messages: [], onDelta: (_, text) => partial = text,
    fetchImpl: async () => streamingResponse('data: {"choices":[{"delta":{"content":"还没有说完"}}]}\n\n') }), /提前结束/);
  assert.equal(partial, '还没有说完');
});

test('notes export chooses generated notes and preserves original Markdown', () => {
  const session = { title: '论文', turns: [{ task: 'pre', answer: '早期讨论', status: 'complete' }, { task: 'notes', answer: '# 笔记\n\n$x^2$', status: 'complete' }] };
  assert.equal(core.exportMarkdown(session), '# 笔记\n\n$x^2$\n');
});

test('automatic conversation note retains every question and partial answer even after notes synthesis', () => {
  const session = { title: '论文', turns: [
    { task: 'pre', question: '详细解释研究问题', answer: '最早的回答', model: 'model-a', status: 'complete' },
    { task: 'chat', question: '我的追问\n第二行', answer: '中断前的内容', status: 'stopped', interrupted: true },
    { task: 'notes', question: '整理全部笔记', answer: '# 整理结果', status: 'complete' },
    { task: 'chat', question: '尚未返回的问题', answer: '', status: 'pending' }
  ] };
  const note = core.conversationMarkdown(session);
  for (const text of ['# AI 精读', session.title, ...session.turns.flatMap(t => [t.question, t.answer])]) assert.ok(note.includes(text));
  assert.match(note, /已恢复保存的内容/);
  assert.match(note, /生成中/);
  assert.equal(core.exportMarkdown({ ...session, turns: session.turns.slice(0, 3) }), '# 整理结果\n');
});

test('follow-up includes interrupted and failed partial answers as incomplete context', () => {
  const messages = core.buildMessages({ paper: { title: '论文', text: '全文' }, history: [
    { question: '断线时的问题', answer: '断线前的内容', status: 'error' },
    { question: '重启前的问题', answer: '重启前的内容', status: 'stopped', interrupted: true }
  ], question: '继续解释' });
  assert.equal(messages.length, 6);
  assert.match(messages[2].content, /未完整结束.*\n断线前的内容/);
  assert.match(messages[4].content, /未完整结束.*\n重启前的内容/);
});
