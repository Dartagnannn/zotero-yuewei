(function (global) {
  'use strict';
  const compareFile = /(?:^|[. _-])(?:crop[ _-])?compare(?:\.pdf)?$/i;
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const han = text => (text.match(/\p{Script=Han}/gu) || []).length;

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
  const api = { compareFile, splitPages, sameEdition, locate };
  if (typeof module === 'object') module.exports = api;
  global.YueweiSources = api;
})(this);
