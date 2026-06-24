function eventToKey(decoded) {
  if (decoded.type === 'grid') return `grid:${decoded.x},${decoded.y}`;
  return `${decoded.type}:${decoded.i}`;
}

function parseKey(key) {
  const [type, rest] = key.split(':');
  if (type === 'grid') {
    const [x, y] = rest.split(',').map(Number);
    return { type: 'grid', x, y };
  }
  return { type, i: Number(rest) };
}

module.exports = { eventToKey, parseKey };
