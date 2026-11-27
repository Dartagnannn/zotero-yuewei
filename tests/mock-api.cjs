// Local-only integration fixture. No external provider or paid API is contacted.
const http = require('node:http');
const requests = [];
const modelRequests = [];
const modelIDs = ['local-integration-fixture', 'fixture-other-2', 'fixture-other-10', '医学/测试模型', ...Array.from({ length: 12 }, (_, i) => 'fixture-family-' + (i + 1))];
const paragraphs = [
  '## 一、这篇论文到底想解决什么问题？\n\n这是一份用于验证插件的合成论文。研究场景是有限标注条件下的医学图像分割：输入是影像，输出是每个像素的类别。需要检验的问题是，插件能否读取完整 PDF，并把全文交给模型，而非只发送标题或摘要。\n\n',
  '## 二、为什么这个问题重要？\n\n如果全文丢失，关于方法、实验和局限的解释就失去了依据。阅读工具需要保存完整讨论，让追问能够继承前面的上下文。这个测试同时检查中文跨网络分片时是否完整。\n\n',
  '## 三、之前通常怎么做？\n\n测试中的对照是只有摘要的浅层解读。它无法支持对方法细节和消融证据的判断。正式插件不进行这种降级：附件缺失或没有可提取文本时，应明确报告错误。\n\n',
  '## 四、真正改变了什么？\n\n合成样例用来验证原生菜单、PDF 全文、流式回答、持续讨论和笔记保存是否连接在一起。下式用于检查公式渲染：\n\n$$L = -\\sum_i y_i \\log p_i$$\n\n测试通过不代表验证了真实模型的学术质量。'
];
const server = http.createServer(async (req, res) => {
  if (req.url === '/health') { res.end('OK'); return; }
  if (req.url === '/requests') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(requests)); return; }
  if (req.url === '/model-requests') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(modelRequests)); return; }
  if (req.url === '/voice/v1/audio/transcriptions' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const authorized = req.headers.authorization === 'Bearer voice-only-fixture-key';
    const valid = authorized && /multipart\/form-data; boundary=/.test(req.headers['content-type'] || '')
      && body.includes('name="file"') && (body.includes('question.wav') || body.includes('sample.wav')) && body.includes('RIFF')
      && body.includes('whisper-1') && body.includes('response_format') && body.length > 500;
    res.writeHead(valid ? 200 : authorized ? 400 : 401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(valid ? { text: '这里是语音转写测试。' } : { error: { message: 'Invalid audio fixture' } }));
    return;
  }
  if (req.method === 'GET' && req.url.endsWith('/models')) {
    const keys = {
      '/v1/models': 'local-only-fixture-key', '/slow/v1/models': 'slow-fixture-key',
      '/no-list/v1/models': 'unlisted-fixture-key', '/empty/v1/models': 'empty-fixture-key'
    };
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const authenticated = Boolean(keys[req.url]) && token === keys[req.url];
    modelRequests.push({ path: req.url, authenticated, anonymous: !token, foreignFixture: !authenticated && Object.values(keys).includes(token) });
    res.setHeader('Content-Type', 'application/json');
    if (!authenticated) { res.writeHead(401).end(JSON.stringify({ error: { message: 'Invalid fixture key' } })); return; }
    if (req.url === '/no-list/v1/models') { res.writeHead(404).end(JSON.stringify({ error: { message: 'Models route unavailable' } })); return; }
    if (req.url === '/empty/v1/models') { res.end(JSON.stringify({ data: [] })); return; }
    if (req.url === '/slow/v1/models') { await new Promise(resolve => setTimeout(resolve, 700)); }
    if (!['/v1/models', '/slow/v1/models'].includes(req.url)) { res.writeHead(404).end(); return; }
    const data = (req.url === '/slow/v1/models' ? ['stale-model-must-not-appear'] : modelIDs).map(id => ({ id, object: 'model' }));
    res.end(JSON.stringify({ object: 'list', data: [...data, data[0]] })); return;
  }
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST') { res.writeHead(404).end(); return; }
  let body = ''; for await (const chunk of req) body += chunk;
  const request = JSON.parse(body); requests.push(request);
  if (!request.stream) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] })); return; }
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' });
  const content = request.messages.at(-1).content;
  const question = content.split('\n</paper>\n\n本轮问题：\n').at(-1);
  const response = question === 'CITATION_FIXTURE' ? '可核对[中文对照段落](yuewei-source:2 "这里是中文对照段落")；也可跳到[第一页](yuewei-source:1)。'
    : question.includes('STOP_FIXTURE') ? '用于检查停止功能的回答。'.repeat(300) : question.includes('接着') ? '沿着前面的讨论继续解释：全文和历史回答已经被保留。跳跃连接传递空间细节，解码过程则结合上下文恢复定位。\n\n这是本地合成接口的测试回复。' : question.includes('Obsidian') ? '# 合成论文阅读笔记\n\n## 核心理解\n全文与讨论记录已经进入笔记生成上下文。\n\n## 待验证问题\n在真实论文和用户模型上继续核验。' : paragraphs.join('');
  const chunks = response.match(/[\s\S]{1,13}/g) || [];
  for (const chunk of chunks) {
    if (res.destroyed) return;
    const bytes = Buffer.from('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\r\n\r\n');
    // Split multibyte Chinese characters across transport writes.
    res.write(bytes.subarray(0, 31)); res.write(bytes.subarray(31));
    await new Promise(resolve => setTimeout(resolve, question.includes('STOP_FIXTURE') ? 55 : 3));
  }
  res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
});
server.listen(38591, '127.0.0.1', () => console.log('Local integration API ready on 127.0.0.1:38591'));
