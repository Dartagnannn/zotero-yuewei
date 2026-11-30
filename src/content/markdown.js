(function (global) {
  'use strict';
  function create(markdownit, katex, sources = global.YueweiSources) {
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

    md.core.ruler.after('inline', 'yuewei_references', state => {
      if (!sources || !state.env.sourcePages) return;
      for (const token of state.tokens) {
        if (!token.children) continue;
        const children = token.children;
        const references = [];
        const offsets = [];
        let text = '', linkDepth = 0;
        children.forEach((child, index) => {
          offsets[index] = text.length;
          if (child.type === 'link_open') linkDepth++;
          if (child.type === 'text' && !linkDepth) {
            for (const ref of sources.sourceReferences(child.content, state.env, true)) {
              references.push({ ...ref, index, absoluteStart: text.length + ref.start, absoluteEnd: text.length + ref.end });
            }
            text += child.content;
          }
          else if (child.type === 'link_close') { linkDepth--; text += '\n'; }
          else if (!['strong_open', 'strong_close', 'em_open', 'em_close'].includes(child.type)) text += '\n';
        });

        // A short bold phrase can also jump to the one section explicitly cited
        // in its clause. Do not infer a target when that clause names multiple
        // sections, contains a link, or uses code or math instead of prose.
        const boldReferences = new Map();
        const clauseBreak = /[。！？；;!?\n]|\.(?:\s|$)/;
        for (let i = 0; i < children.length - 2; i++) {
          if (children[i].type !== 'strong_open' || children[i + 1].type !== 'text' || children[i + 2].type !== 'strong_close') continue;
          const phrase = children[i + 1].content.trim();
          const start = offsets[i], end = offsets[i + 2];
          if (!phrase || phrase.length > 80 || clauseBreak.test(phrase) || start === end || text.slice(start, end).includes('\n')) continue;
          const nearby = references.filter(ref => {
            if (ref.absoluteEnd <= start) return !clauseBreak.test(text.slice(ref.absoluteEnd, start));
            if (ref.absoluteStart >= end) return !clauseBreak.test(text.slice(end, ref.absoluteStart));
            return true;
          });
          const ref = nearby[0];
          if (nearby.length === 1 && ref.page && ref.section && (ref.absoluteEnd <= start || ref.absoluteStart >= end)) {
            const gap = ref.absoluteEnd <= start ? text.slice(ref.absoluteEnd, start) : text.slice(end, ref.absoluteStart);
            if (!/[，、,]/.test(gap)) boldReferences.set(i, ref);
          }
        }

        const link = (ref, closing = false) => {
          const value = new state.Token(closing ? 'link_close' : 'link_open', 'a', closing ? -1 : 1);
          if (!closing) {
            value.attrSet('href', `yuewei-source:${ref.page}`);
            if (ref.quote) value.attrSet('title', ref.quote);
            if (ref.section) value.attrSet('data-source-section', ref.section);
          }
          return value;
        };
        const plain = content => {
          const value = new state.Token('text', '', 0); value.content = content; return value;
        };
        const output = [];
        children.forEach((child, index) => {
          if (boldReferences.has(index)) output.push(link(boldReferences.get(index)));
          const refs = references.filter(ref => ref.index === index && ref.page);
          if (!refs.length) output.push(child);
          else {
            let end = 0;
            for (const ref of refs) {
              if (ref.start > end) output.push(plain(child.content.slice(end, ref.start)));
              output.push(link(ref), plain(child.content.slice(ref.start, ref.end)), link(ref, true));
              end = ref.end;
            }
            if (child.content.length > end) output.push(plain(child.content.slice(end)));
          }
          if (boldReferences.has(index - 2)) output.push(link(boldReferences.get(index - 2), true));
        });
        token.children = output;
      }
    });
    md.renderer.rules.link_open = (tokens, index, options, context, self) => {
      const token = tokens[index], href = token.attrGet('href') || '';
      const page = /^yuewei-source:([1-9]\d{0,5})$/i.exec(href)?.[1];
      if (/^yuewei-source:/i.test(href)) {
        token.attrSet('href', '#');
        const quote = (token.attrGet('title') || '').slice(0, 240);
        if (page && Number(page) <= context.sourcePages) {
          token.attrSet('title', `定位 PDF 第 ${page} 页${quote ? ' · ' + quote : ''}`);
          token.attrSet('class', 'yw-source-link'); token.attrSet('data-source-page', page);
          if (quote) token.attrSet('data-source-quote', quote);
        }
      }
      return self.renderToken(tokens, index, options);
    };
    return function markdown(text, doc, source = 0) {
      const context = typeof source === 'number' ? { sourcePages: source } : source || { sourcePages: 0 };
      const parsed = new doc.defaultView.DOMParser().parseFromString(md.render(String(text), context), 'text/html');
      const fragment = doc.createDocumentFragment();
      for (const child of parsed.body.childNodes) fragment.append(doc.importNode(child, true));
      for (const link of fragment.querySelectorAll('a[href="#"]:not([data-source-page])')) link.replaceWith(...link.childNodes);
      return fragment;
    };
  }
  const api = { create };
  if (typeof module === 'object') module.exports = api;
  global.YueweiMarkdown = api;
})(this);
