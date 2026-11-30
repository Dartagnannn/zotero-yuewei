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

  // Match only explicit citation language. Decimal scores, version numbers,
  // equation numbers and ordinary numeric ranges are left as ordinary text.
  const sectionBoundary = '(?![A-Za-z0-9０-９]|[.．][0-9０-９])';
  const range = '[–—−~～〜-]|至|到';
  const sectionPrefix = '(?:§{1,2}\\s*|(?<![A-Za-z0-9_.])(?:Sections?|Secs?)\\.?\\s+)';
  const referencePatterns = [
    ['section', new RegExp(`${sectionPrefix}(${sectionNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:${sectionPrefix})?(${sectionNumber})${sectionBoundary})?`, 'giu')],
    ['section', new RegExp(`(?:第\\s*|(?<![A-Za-z0-9０-９_.．]))(${sectionNumber})${sectionBoundary}(?:\\s*(?:${range})\\s*(?:第\\s*)?(${sectionNumber})${sectionBoundary})?\\s*(?:小节|小節|章节|章節|节|節|章)`, 'giu')],
    ['page', new RegExp(`(?<![A-Za-z0-9_.])(?:PDF\\s+)?(?:pages?\\s+|pp?\\.\\s*)(${number})${sectionBoundary}(?:\\s*(?:${range})\\s*(${number})${sectionBoundary})?`, 'giu')],
    ['page', new RegExp(`(?:PDF\\s*(?:第\\s*)?|第\\s*)(${number})(?:\\s*(?:${range})\\s*(?:第\\s*)?(${number}))?\\s*[页頁]`, 'giu')]
  ];

  function sourceReferences(text, { sourcePages, sections } = {}, includeUnverified = false) {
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
        const location = kind === 'section' && sections && Object.hasOwn(sections, id) ? sections[id] : null;
        const candidatePage = kind === 'section' ? location?.page : Number(id);
        const page = Number.isInteger(candidatePage) && candidatePage > 0 && candidatePage <= sourcePages ? candidatePage : undefined;
        if (!page && !includeUnverified) return;
        references.push({ start: from, end: to, page, ...(kind === 'section' ? { section: id, quote: location?.quote } : {}) });
      };
      add(first, start, last ? firstEnd : end);
      if (last) {
        // Include a repeated § or 第 marker in the second linked endpoint.
        const marker = /(?:§{1,2}|第)\s*$/.exec(text.slice(firstEnd, lastStart));
        add(last, marker ? lastStart - marker[0].length : lastStart, end);
      }
    }
    return references;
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
        if (rects.length && rects.length <= 20) return { rects, chinese: !!chineseSide, exact: true };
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
  const api = { compareFile, splitPages, sameEdition, locate, buildSectionIndex, sourceReferences };
  if (typeof module === 'object') module.exports = api;
  global.YueweiSources = api;
})(this);
