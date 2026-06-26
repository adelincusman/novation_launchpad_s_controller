const COLORS = {
  working: { r: 3, g: 3 },
  waiting: { r: 3, g: 0 },
  done: { r: 0, g: 3 },
};
module.exports = (state) => COLORS[state] || { r: 0, g: 0 };
