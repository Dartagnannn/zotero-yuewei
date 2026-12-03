(function (global) {
  'use strict';
  const compareFile = /(?:^|[. _-])(?:crop[ _-])?compare(?:\.pdf)?$/i;
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const han = text => (text.match(/\p{Script=Han}/gu) || []).length;

  const number = '[1-9１-９][0-9０-９]{0,5}';
  const sectionNumber = `${number}(?:[.．][0-9０-９]{1,3}){0,4}`;
  const heading = new RegExp(`^(?:第\\s*(${sectionNumber})\\s*[章节章節])|^(${sectionNumber})(?:[.．、)）])?\\s+`, 'u');

  function headingQuote(line) {
    const match = heading.exec(line);
    if (!match) return null;
    const id = (match[1] || match[2]).normalize('NFKC');
    const title = line.slice(match[0].length).trim();
    // Skip body sentences, table values, references and TOC leaders. The section
    // must start a real extracted line and have a short, recognizable title.
    if (Number(id.split('.')[0]) > 99 || title.length < 2 || title.length > 120 || !/[\p{L}]/u.test(title) ||
      /\.{2,}|…|·{2,}|\s{2,}\d+$|[=<>≤≥|∑。！？]|[.!?;:；：]$/u.test(title) ||
      (!han(title) && (!/^\p{Lu}/u.test(title) || title.split(/\s+/).length > 14)) ||
      /^(?:Million|Billion|Thousand|Percent|Seconds?|Milliseconds?)\b/i.test(title)) return null;
    return { id, quote: line, chinese: han(title) > 0 };
  }

  function buildSectionIndex(pageTexts) {
    if (!Array.isArray(pageTexts)) return {};
    const candidates = new Map();
    pageTexts.forEach((text, index) => {
      if (typeof text !== 'string') return;
      for (const raw of text.split(/\r?\n/)) {
        const value = headingQuote(raw.normalize('NFKC').trim());
        if (!value) continue;
        const entries = candidates.get(value.id) || [];
        entries.push({ page: index + 1, quote: value.quote, chinese: value.chinese });
        candidates.set(value.id, entries);
      }
    });

    const sections = {};
    for (const [id, matches] of candidates) {
      const unique = matches.filter((match, index) => matches.findIndex(value => value.page === match.page && normalize(value.quote) === normalize(match.quote)) === index);
      // Two translations on one physical page are expected. Conflicting
      // headings or a number found on different pages cannot verify a link.
      if (new Set(unique.map(value => value.page)).size !== 1 || unique.filter(value => value.chinese).length > 1 || unique.filter(value => !value.chinese).length > 1) continue;
      const preferred = unique.find(value => value.chinese) || unique[0];
      sections[id] = { page: preferred.page, quote: preferred.quote };
    }
    return sections;
  }

  const figureNumber = `(?:[sSＳｓ])?${number}(?:[.．-][0-9０-９]{1,3})*(?:[a-zA-Zａ-ｚＡ-Ｚ])?`;
  const figureId = (kind, id) => `${kind}:${id.normalize('NFKC').toLowerCase()}`;
  const captionPattern = new RegExp(`^(Figure|Fig\\.?|Table|图|圖|表)\\s*(${figureNumber})(\\s*[:：.．、]\\s*|\\s+|(?=\\p{Script=Han}))(.+)$`, 'iu');
  function captionHeading(line) {
    const match = captionPattern.exec(line);
    if (!match) return null;
    const [, , , separator, title] = match;
    if (normalize(title).length < 2 || /\.{2,}|…|·{2,}|\s+\d+$/u.test(title)) return null;
    const explicit = /[:：.．、]/u.test(separator);
    // A label followed directly by its title is common in PDF extraction.
    // Exclude prose references that begin an extracted line.
    if (!explicit && /^(?:所示|[中上下](?:的|所示|可见|可見|能看到|[，,])|显示|顯示|表明|说明|說明|展示|给出|給出|呈现|呈現|描述|绘制|繪製|表示|列出|示出|汇总|匯總|可以|可见|可見|可看出|能看到|分别|分別|对应|對應|[和至]\s*(?:[图圖表]|\d)|shows?\b|illustrates?\b|summari[sz]es?\b|presents?\b|depicts?\b|provides?\b|lists?\b|compares?\b|reports?\b|demonstrates?\b|is\b|are\b|in\b|and\b)/iu.test(title)) return null;
    return { id: figureId(/^(?:table|表)$/i.test(match[1]) ? 'table' : 'figure', match[2]), explicit };
  }

  function buildFigureIndex(pageTexts) {
    if (!Array.isArray(pageTexts)) return {};
    const candidates = new Map();
    pageTexts.forEach((text, index) => {
      for (const raw of String(text || '').split(/\r?\n/)) {
        const quote = raw.normalize('NFKC').trim();
        const match = captionHeading(quote);
        if (!match) continue;
        const { id, explicit } = match;
        const entries = candidates.get(id) || [];
        entries.push({ page: index + 1, quote, chinese: han(quote) >= 2, explicit });
        candidates.set(id, entries);
      }
    });
    const figures = {};
    for (const [id, matches] of candidates) {
      const explicit = matches.filter(entry => entry.explicit);
      const preferredMatches = explicit.length ? matches.filter(entry => entry.explicit || (explicit.some(other => other.page === entry.page) && !explicit.some(other => other.chinese === entry.chinese))) : matches;
      const unique = preferredMatches.filter((entry, i) => preferredMatches.findIndex(other => other.page === entry.page && normalize(other.quote) === normalize(entry.quote)) === i);
      if (new Set(unique.map(entry => entry.page)).size !== 1 || unique.filter(entry => entry.chinese).length > 1 || unique.filter(entry => !entry.chinese).length > 1) continue;
      const preferred = unique.find(entry => entry.chinese) || unique[0];
      figures[id] = { page: preferred.page, quote: preferred.quote.slice(0, 240) };
    }
    return figures;
  }

  // Match only explicit citation language. Decimal scores, version numbers,
  // equation numbers and ordinary numeric ranges are left as ordinary text.
  const sectionBoundary = '(?![A-Za-z0-9０-９]|[.．][0-9０-９])';
  const range = '[–—−~～〜-]|至|到';
  const sectionPrefix = '(?:§{1,2}\\s*|(?<![A-Za-z0-9_.])(?:Sections?|Secs?)\\.?\\s+)';
  const referencePatterns = [
    ['section', new RegExp(`${sectionPrefix}(${sectionNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:${sectionPrefix})?(${sectionNumber})${sectionBoundary})?`, 'giu')],
    ['section', new RegExp(`(?:第\\s*|(?<![A-Za-z0-9０-９_.．]))(${sectionNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:第\\s*)?(${sectionNumber})${sectionBoundary})?\\s*(?:小节|小節|章节|章節|节|節|章)`, 'giu')],
    ['figure', new RegExp(`(?:(?<![A-Za-z0-9_.])(?:Figures?|Figs?)\\.?\\s+|[图圖]\\s*)(${figureNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:[图圖]\\s*)?(${figureNumber})${sectionBoundary})?`, 'giu')],
    ['table', new RegExp(`(?:(?<![A-Za-z0-9_.])Tables?\\s+|表\\s*)(${figureNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:表\\s*)?(${figureNumber})${sectionBoundary})?`, 'giu')],
    ['page', new RegExp(`(?<![A-Za-z0-9_.])(?:PDF\\s+)?(?:pages?\\s+|pp?\\.\\s*)(${number})${sectionBoundary}(?:\\s*(?:${range})\\s*(${number})${sectionBoundary})?`, 'giu')],
    ['page', new RegExp(`(?:PDF\\s*(?:第\\s*)?|第\\s*)(${number})(?:\\s*(?:${range})\\s*(?:第\\s*)?(${number}))?\\s*[页頁]`, 'giu')]
  ];

  function sourceReferences(text, { sourcePages, sections, figures } = {}, includeUnverified = false) {
    if (!Number.isInteger(sourcePages) || sourcePages < 1) return [];
    const matches = referencePatterns.flatMap(([kind, pattern]) => [...text.matchAll(pattern)].map(match => ({ kind, match })));
    matches.sort((a, b) => a.match.index - b.match.index || b.match[0].length - a.match[0].length);
    const references = [];
    let consumed = 0;
    for (const { kind, match } of matches) {
      const [label, first, last] = match;
      const start = match.index, end = start + label.length;
      if (start < consumed || /(?:https?:\/\/|mailto:|doi:)\S*$/i.test(text.slice(0, start))) continue;
      consumed = end;
      const firstEnd = start + label.indexOf(first) + first.length;
      const lastStart = last ? start + label.lastIndexOf(last) : end;
      const add = (number, from, to) => {
        const id = number.normalize('NFKC');
        const figure = kind === 'figure' || kind === 'table' ? figureId(kind, number) : undefined;
        const location = kind === 'section' && sections && Object.hasOwn(sections, id) ? sections[id]
          : figure && figures && Object.hasOwn(figures, figure) ? figures[figure] : null;
        const candidatePage = kind === 'page' ? Number(id) : location?.page;
        const page = Number.isInteger(candidatePage) && candidatePage > 0 && candidatePage <= sourcePages ? candidatePage : undefined;
        if (!page && !includeUnverified) return;
        references.push({ start: from, end: to, page, ...(kind === 'section' ? { section: id, quote: location?.quote } : {}), ...(figure ? { figure, quote: location?.quote } : {}) });
      };
      add(first, start, last ? firstEnd : end);
      if (last) {
        // Include a repeated § or 第 marker in the second linked endpoint.
        const marker = /(?:§{1,2}|第|[图圖表])\s*$/.exec(text.slice(firstEnd, lastStart));
        add(last, marker ? lastStart - marker[0].length : lastStart, end);
      }
    }
    return references;
  }

  function uniqueQuote(text, quote) {
    const needle = normalize(quote || '');
    if (needle.length < (han(quote || '') ? 4 : 9)) return false;
    const target = normalize(text || '');
    const start = target.indexOf(needle);
    return start >= 0 && target.indexOf(needle, start + 1) < 0;
  }

  // An ellipsis can bridge a short omission in a cited passage. Return the
  // actual text between both anchors, only when their combination is unique.
  function expandedQuote(text, quote) {
    if (!/[.…]{2,}/u.test(quote || '')) return null;
    const fragments = quote.split(/(?:\.{2,}|…+)/u).map(normalize).filter(Boolean);
    if (fragments.length < 2 || fragments.some(part => part.length < 4)) return null;
    let target = '';
    const offsets = [], ends = [];
    let offset = 0;
    for (const char of text) {
      const value = normalize(char);
      target += value;
      for (let i = 0; i < value.length; i++) {
        offsets.push(offset);
        ends.push(offset + char.length);
      }
      offset += char.length;
    }
    const matches = [];
    function findEnds(start, end, index) {
      if (index === fragments.length) {
        matches.push({ start, end });
        return;
      }
      const part = fragments[index];
      for (let next = target.indexOf(part, end); next >= 0 && next - end <= 100 && next + part.length - start <= 180; next = target.indexOf(part, next + 1)) {
        findEnds(start, next + part.length, index + 1);
        if (matches.length > 1) return;
      }
    }
    for (let start = target.indexOf(fragments[0]); start >= 0; start = target.indexOf(fragments[0], start + 1)) {
      findEnds(start, start + fragments[0].length, 1);
      if (matches.length > 1) return null;
    }
    if (matches.length !== 1) return null;
    const expanded = text.slice(offsets[matches[0].start], ends[matches[0].end - 1]);
    return uniqueQuote(text, expanded) ? expanded : null;
  }

  function chineseSentences(pageTexts, sections, section, page) {
    const entry = section && sections?.[section];
    const headings = Object.values(sections || {});
    const nextPage = entry ? headings.reduce((end, heading) => heading.page > entry.page ? Math.min(end, heading.page) : end, pageTexts.length) : page;
    const sentences = [];
    let started = !entry;
    for (let current = entry?.page || page; current <= nextPage; current++) {
      let buffer = '';
      const flush = () => {
        for (const sentence of buffer.match(/[^。！？；]+[。！？；]?/gu) || []) {
          const quote = sentence.trim();
          if (han(quote) >= 5 && normalize(quote).length <= 220) sentences.push({ page: current, quote });
        }
        buffer = '';
      };
      for (const raw of (pageTexts[current - 1] || '').split(/\r?\n/)) {
        const line = raw.normalize('NFKC').trim();
        const isHeading = headings.some(heading => heading.page === current && normalize(heading.quote) === normalize(line));
        if (isHeading) {
          flush();
          if (!started && normalize(line) === normalize(entry.quote)) { started = true; continue; }
          if (entry && started) return sentences;
          continue;
        }
        if (!started) continue;
        if (!han(line) || captionHeading(line)) { flush(); continue; }
        if (/^[•●▪]/u.test(line)) flush();
        buffer += line;
      }
      flush();
    }
    return sentences;
  }

  const commonPairs = new Set(['一个', '一种', '我们', '这个', '这些', '可以', '进行', '使用', '通过', '对于', '不同', '以及', '其中', '本文', '研究', '模型', '能够', '方法', '提出', '因为', '所以', '就是', '是说', '论文']);
  function topicEvidence(topic, quote) {
    const needle = normalize(topic), target = normalize(quote);
    if (han(topic) < 4) return 0;
    if (needle.length <= 80 && target.includes(needle)) return 2;
    const pairs = new Set();
    for (const phrase of topic.normalize('NFKC').match(/\p{Script=Han}+/gu) || []) {
      for (let i = 0; i < phrase.length - 1; i++) {
        const pair = phrase.slice(i, i + 2);
        if (!commonPairs.has(pair)) pairs.add(pair);
      }
    }
    const found = [...pairs].filter(pair => target.includes(pair));
    // A reworded topic must preserve at least two separate pieces of evidence,
    // e.g. 权重共享 versus 共享同一个权重矩阵. A single repeated term is weak.
    const separate = found.some((pair, i) => found.slice(i + 1).some(other => ![...pair].some(char => other.includes(char))));
    if (!separate || found.length / pairs.size < .5) return 0;
    return found.length / pairs.size;
  }

  function resolveReference(paper, { page, quote = '', section, figure, topic = '' } = {}) {
    const pageTexts = paper?.pageTexts;
    if (!Array.isArray(pageTexts) || !Number.isInteger(page) || page < 1 || page > pageTexts.length) return { page, quote: '', kind: 'page' };
    const sectionEntry = section && paper.sections?.[section];
    const figureEntry = figure && paper.figures?.[figure];
    if (figureEntry) return { ...figureEntry, kind: 'caption' };
    const fallback = sectionEntry ? { ...sectionEntry, kind: 'section' } : { page, quote: '', kind: 'page' };
    const isHeadingQuote = sectionEntry && normalize(sectionEntry.quote) === normalize(quote);
    const explicit = !isHeadingQuote && (uniqueQuote(pageTexts[page - 1], quote) ? quote : expandedQuote(pageTexts[page - 1], quote));
    if (explicit && han(explicit) >= 4) return { page, quote: explicit, kind: 'exact' };

    const evidence = topic || (quote && !isHeadingQuote && han(quote) >= 4 && !/[.…]{2,}/u.test(quote) ? quote : '');
    if (evidence) {
      const ranked = chineseSentences(pageTexts, paper.sections, sectionEntry ? section : undefined, page)
        .map(candidate => ({ ...candidate, score: topicEvidence(evidence, candidate.quote) }))
        .filter(candidate => candidate.score > 0 && uniqueQuote(pageTexts[candidate.page - 1], candidate.quote))
        .sort((a, b) => b.score - a.score);
      if (ranked.length && (ranked.length === 1 || ranked[0].score - ranked[1].score >= 1)) {
        const { page, quote } = ranked[0];
        return { page, quote, kind: 'paragraph' };
      }
    }
    if (explicit) return { page, quote: explicit, kind: 'exact' };
    return fallback;
  }

  function splitPages(result) {
    if (!result || !Number.isInteger(result.totalPages) || result.totalPages < 1) return null;
    const pages = result.text.split('\f').map(text => text.trim());
    // The worker trims the trailing page separator when the last page is blank.
    // There is no safe way to distinguish that from a worker omitting separators.
    return pages.length === result.totalPages ? pages : null;
  }

  function sameEdition(original, compare) {
    if (!original || !compare || original.length !== compare.length) return false;
    const samples = original.map((text, page) => ({ text, page }))
      .filter(({ text }) => (text.match(/[a-z]{2,}/gi) || []).length >= 8);
    if (!samples.length) return false;
    const probes = [...new Set([samples[0], samples[Math.floor(samples.length / 2)], samples.at(-1)])];
    return probes.every(({ text, page }) => {
      if (han(compare[page]) < 4) return false;
      const words = text.toLowerCase().match(/[a-z]{2,}/g);
      const target = normalize(compare[page]);
      const phrases = new Set(words.slice(0, -3).map((_, i) => words.slice(i, i + 4).join('')));
      return [...phrases].filter(phrase => target.includes(phrase)).length >= 2;
    });
  }

  function locate(page, chars, quote, compare) {
    const [left, bottom, right, top] = page.view;
    const mid = (left + right) / 2;
    const glyphs = (chars || []).flatMap(char => {
      if (char.ignorable || !char.c?.trim() || !char.rect?.every(Number.isFinite)) return [];
      const [x1, y1, x2, y2] = char.rect;
      return [{ text: char.c, rect: char.rect, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }];
    });
    const side = value => glyphs.filter(glyph => value === 'left' ? glyph.x < mid : glyph.x >= mid);
    let chineseSide;
    if (compare) {
      const counts = ['left', 'right'].map(value => side(value).reduce((count, line) => count + han(line.text), 0));
      if (Math.max(...counts) >= 4 && counts[0] !== counts[1]) chineseSide = counts[0] > counts[1] ? 'left' : 'right';
    }
    const searchLines = chineseSide ? side(chineseSide) : glyphs;
    const needle = normalize(quote || '');
    if (needle.length >= (han(quote || '') ? 4 : 9)) {
      const parts = searchLines.map(line => normalize(line.text));
      const text = parts.join('');
      const start = text.indexOf(needle);
      if (start >= 0 && text.indexOf(needle, start + 1) === -1) {
        let offset = 0;
        const rects = [];
        searchLines.forEach((line, i) => {
          const from = offset;
          offset += parts[i].length;
          if (!parts[i].length || from >= start + needle.length || offset <= start) return;
          const [x1, y1, x2, y2] = line.rect;
          const previous = rects.at(-1);
          if (previous && Math.abs((previous[1] + previous[3]) / 2 - line.y) < (y2 - y1) * .45 && Math.abs(x1 - previous[2]) < (y2 - y1) * 2) {
            previous[0] = Math.min(previous[0], x1); previous[1] = Math.min(previous[1], y1);
            previous[2] = Math.max(previous[2], x2); previous[3] = Math.max(previous[3], y2);
          }
          else rects.push([x1, y1, x2, y2]);
        });
        if (rects.length && rects.length <= 20) return { rects, chinese: !!chineseSide || han(quote) >= 2, exact: true };
      }
    }
    if (chineseSide) {
      // Aim the viewport at the Chinese side, with no highlight for an unverified quote.
      const x = chineseSide === 'left' ? (left + mid) / 2 : (mid + right) / 2;
      const y = searchLines.reduce((maximum, line) => Math.max(maximum, line.y), bottom);
      return { destination: [page.pageNumber - 1, { name: 'XYZ' }, x, y, null], chinese: true, exact: false };
    }
    return { chinese: false, exact: false };
  }
  const api = { compareFile, splitPages, sameEdition, locate, buildSectionIndex, buildFigureIndex, sourceReferences, resolveReference };
  if (typeof module === 'object') module.exports = api;
  global.YueweiSources = api;
})(this);
