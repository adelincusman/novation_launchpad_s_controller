function eventToKey(decoded) {
  if (decoded.type === 'grid') {
    if (decoded.x === undefined || decoded.x === null ||
        decoded.y === undefined || decoded.y === null) {
      throw new Error('Invalid pad event');
    }
    return `grid:${decoded.x},${decoded.y}`;
  }
  if (decoded.type === 'top' || decoded.type === 'scene') {
    if (decoded.i === undefined || decoded.i === null) {
      throw new Error('Invalid pad event');
    }
    return `${decoded.type}:${decoded.i}`;
  }
  throw new Error('Invalid pad event');
}

function parseKey(key) {
  if (typeof key !== 'string') throw new Error(`Invalid pad key: ${key}`);
  const colonIdx = key.indexOf(':');
  if (colonIdx === -1) throw new Error(`Invalid pad key: ${key}`);
  const type = key.slice(0, colonIdx);
  const rest = key.slice(colonIdx + 1);
  if (type === 'grid') {
    const parts = rest.split(',');
    if (parts.length !== 2) throw new Error(`Invalid pad key: ${key}`);
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (isNaN(x) || isNaN(y)) throw new Error(`Invalid pad key: ${key}`);
    return { type: 'grid', x, y };
  }
  if (type === 'top' || type === 'scene') {
    const i = Number(rest);
    if (isNaN(i) || rest === '') throw new Error(`Invalid pad key: ${key}`);
    return { type, i };
  }
  throw new Error(`Invalid pad key: ${key}`);
}

module.exports = { eventToKey, parseKey };
