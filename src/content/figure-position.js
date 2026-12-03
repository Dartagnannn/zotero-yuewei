(function (global) {
  'use strict';

  const identity = [1, 0, 0, 1, 0, 0];
  const unitBox = [0, 0, 1, 1];
  const validMatrix = value => value && value.length === 6 && Array.from(value).every(Number.isFinite);
  const validRect = rect => rect && rect.length === 4 && Array.from(rect).every(Number.isFinite)
    && rect[2] > rect[0] && rect[3] > rect[1];
  const width = rect => rect[2] - rect[0];
  const height = rect => rect[3] - rect[1];
  const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const intersection = (a, b) => {
    if (!a || !b) return null;
    const rect = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
    return validRect(rect) ? rect : null;
  };

  function multiply(a, b) {
    return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  }

  function transformedBox(rect, matrix) {
    const xs = [], ys = [];
    for (const x of [rect[0], rect[2]]) {
      for (const y of [rect[1], rect[3]]) {
        xs.push(matrix[0] * x + matrix[2] * y + matrix[4]);
        ys.push(matrix[1] * x + matrix[3] * y + matrix[5]);
      }
    }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  function imageRects(viewBox, operatorList, ops) {
    const { fnArray, argsArray } = operatorList || {};
    if (!ops || !fnArray || !argsArray || fnArray.length !== argsArray.length || !Number.isInteger(ops.paintImageXObject)) return [];
    let state = { matrix: identity, clip: viewBox, hidden: false };
    const stack = [], images = [];
    const save = () => { stack.push(state); state = { ...state }; };
    const restore = () => { state = stack.pop() || state; };
    const transform = matrix => {
      if (validMatrix(matrix)) state.matrix = multiply(state.matrix, matrix);
      else state.hidden = true;
    };
    const add = (matrix = identity) => {
      if (state.hidden || !validMatrix(matrix)) return;
      // PDF.js draws raster images into the unit square of the current graphics transform.
      const rect = intersection(transformedBox(unitBox, multiply(state.matrix, matrix)), state.clip);
      if (rect && width(rect) >= 20 && height(rect) >= 20) images.push(rect);
    };
    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i], args = argsArray[i] || [];
      if (fn === ops.save) save();
      else if (fn === ops.restore) restore();
      else if (fn === ops.transform) transform(args);
      else if (fn === ops.paintFormXObjectBegin) {
        save();
        if (args[0]) transform(args[0]);
        if (validRect(args[1])) state.clip = intersection(state.clip, transformedBox(args[1], state.matrix));
      }
      else if (fn === ops.paintFormXObjectEnd || fn === ops.endGroup || fn === ops.endAnnotation) restore();
      else if (fn === ops.beginGroup) {
        save();
        const group = args[0] || {};
        if (group.smask) state.hidden = true;
        const matrix = validMatrix(group.matrix) ? multiply(state.matrix, group.matrix) : state.matrix;
        if (validRect(group.bbox)) state.clip = intersection(state.clip, transformedBox(group.bbox, matrix));
      }
      else if (fn === ops.beginAnnotation) { save(); state.hidden = true; }
      else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject) add();
      else if (fn === ops.paintImageXObjectRepeat) {
        const [, scaleX, scaleY, positions] = args;
        if (positions) for (let j = 0; j + 1 < positions.length; j += 2) {
          add([scaleX, 0, 0, scaleY, positions[j], positions[j + 1]]);
        }
      }
      else if (fn === ops.paintInlineImageXObjectGroup && Array.isArray(args[1])) {
        for (const image of args[1]) add(image.transform);
      }
    }
    return images;
  }

  function find(viewBox, captionRects, operatorList, ops, compare) {
    if (!validRect(viewBox) || !Array.isArray(captionRects) || !captionRects.length || !captionRects.every(validRect)) return null;
    const caption = captionRects.reduce(union);
    if (!intersection(viewBox, caption)) return null;
    const side = Array.from(viewBox);
    if (compare) {
      const mid = (side[0] + side[2]) / 2;
      // The physical compare page contains two copies of the figure. Use only the caption's half.
      if (caption[2] <= mid) side[2] = mid;
      else if (caption[0] >= mid) side[0] = mid;
      else return null;
    }
    const nearGap = Math.min(64, Math.max(24, height(side) * 0.07));
    const anchorGap = Math.min(32, nearGap * 0.65);
    const candidates = imageRects(viewBox, operatorList, ops).filter(rect => {
      return rect[0] >= side[0] - 1 && rect[2] <= side[2] + 1
        && width(rect) * height(rect) >= width(side) * height(side) * 0.001;
    });
    const matches = [];
    // A caption can occur above or below the artwork. Keep only a row that has an
    // image close to it, and include horizontally adjacent panels aligned with that row.
    for (const above of [true, false]) {
      const gap = rect => above ? rect[1] - caption[3] : caption[1] - rect[3];
      const overlap = rect => Math.min(caption[2], rect[2]) - Math.max(caption[0], rect[0]);
      const nearby = candidates.filter(rect => gap(rect) >= -2 && gap(rect) <= nearGap
        && overlap(rect) >= 0.25 * Math.min(width(caption), width(rect)));
      const rows = [];
      const related = (a, b) => {
        const verticalOverlap = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        const horizontalGap = Math.max(a[0], b[0]) - Math.min(a[2], b[2]);
        const alignment = Math.min(Math.abs(a[1] - b[1]), Math.abs(a[3] - b[3]));
        return verticalOverlap >= 0.65 * Math.min(height(a), height(b))
          && alignment <= Math.max(18, 0.2 * Math.min(height(a), height(b)))
          && horizontalGap <= 0.2 * width(side);
      };
      for (const rect of nearby) {
        const connected = rows.filter(row => row.some(other => related(rect, other)));
        for (const row of connected) rows.splice(rows.indexOf(row), 1);
        rows.push([rect, ...connected.flat()]);
      }
      for (const row of rows) {
        if (row.some(rect => gap(rect) <= anchorGap)) matches.push(row.reduce(union));
      }
    }
    // Distinct rows next to the same caption cannot be attributed confidently from image geometry alone.
    return matches.length === 1 ? matches[0] : null;
  }

  const api = { find };
  if (typeof module === 'object') module.exports = api;
  global.YueweiFigurePosition = api;
})(this);
