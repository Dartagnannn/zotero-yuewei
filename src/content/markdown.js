(function (global) {
  'use strict';
  function create(markdownit, katex) {
    const md = markdownit({ html: false, linkify: false, breaks: false, typographer: false });
    const math = (value, displayMode) => katex.renderToString(value, { displayMode, output: 'mathml', throwOnError: false, trust: false, strict: 'ignore', maxExpand: 1000 });
    md.inline.ruler.before('escape', 'yuewei_math', (state, silent) => {
      const start = state.pos, source = state.src;
      const opening = source.startsWith('\\(', start) ? '\\(' : source[start] === '$' && source[start + 1] !== '$' ? '$' : null;
      if (!opening) return false;
      const closing = opening === '$' ? '$' : '\\)';
      let end = source.indexOf(closing, start + opening.length);
      while (end > 0 && source[end - 1] === '\\' && closing === '$') end = source.indexOf(closing, end + 1);
      if (end < 0 || !source.slice(start + opening.length, end).trim()) return false;
      if (!silent) { const token = state.push('yuewei_math', 'math', 0); token.content = source.slice(start + opening.length, end); }
      state.pos = end + closing.length; return true;
    });
    md.renderer.rules.yuewei_math = (tokens, index) => math(tokens[index].content, false);
    md.block.ruler.before('fence', 'yuewei_math_block', (state, startLine, endLine, silent) => {
      const first = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]).trim();
      const opening = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\[' : null;
      if (!opening) return false;
      const closing = opening === '$$' ? '$$' : '\\]';
      let content = first.slice(opening.length), line = startLine;
      const inlineEnd = content.indexOf(closing);
      if (inlineEnd >= 0) content = content.slice(0, inlineEnd);
      else {
        let closed = false;
        for (line = startLine + 1; line < endLine; line++) {
          const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
          const at = text.indexOf(closing);
          if (at >= 0) { content += '\n' + text.slice(0, at); closed = true; break; }
          content += '\n' + text;
        }
        if (!closed) return false;
      }
      if (!silent) { const token = state.push('yuewei_math_block', 'math', 0); token.content = content; token.block = true; token.map = [startLine, line + 1]; }
      state.line = line + 1; return true;
    });
    md.renderer.rules.yuewei_math_block = (tokens, index) => math(tokens[index].content, true) + '\n';
    md.renderer.rules.image = (tokens, index) => md.utils.escapeHtml('[图像引用：' + tokens[index].content + ']');
    md.renderer.rules.table_open = () => '<div class="yw-table-wrap"><table>';
    md.renderer.rules.table_close = () => '</table></div>';
    md.renderer.rules.link_open = (tokens, index, options, context, self) => {
      const token = tokens[index], href = token.attrGet('href') || '';
      const page = /^yuewei-source:([1-9]\d{0,5})$/i.exec(href)?.[1];
      if (page) {
        token.attrSet('href', '#');
        const quote = (token.attrGet('title') || '').slice(0, 240);
        token.attrSet('title', `定位 PDF 第 ${page} 页${quote ? ' · ' + quote : ''}`);
        if (Number(page) <= context.sourcePages) {
          token.attrSet('class', 'yw-source-link'); token.attrSet('data-source-page', page);
          if (quote) token.attrSet('data-source-quote', quote);
        }
      }
      return self.renderToken(tokens, index, options);
    };
    return function markdown(text, doc, sourcePages = 0) {
      const parsed = new doc.defaultView.DOMParser().parseFromString(md.render(String(text), { sourcePages }), 'text/html');
      const fragment = doc.createDocumentFragment();
      for (const child of parsed.body.childNodes) fragment.append(doc.importNode(child, true));
      for (const link of fragment.querySelectorAll('a[href="#"]:not([data-source-page])')) link.replaceWith(...link.childNodes);
      return fragment;
    };
  }
  global.YueweiMarkdown = { create };
})(this);
