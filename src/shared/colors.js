const COPY_CLEAR = 12;

function encodeColor({ r, g }) {
  return 16 * g + r + COPY_CLEAR;
}

const OFF = { r: 0, g: 0 };
const RED = { r: 3, g: 0 };
const RED_LOW = { r: 1, g: 0 };
const GREEN = { r: 0, g: 3 };
const GREEN_LOW = { r: 0, g: 1 };
const AMBER = { r: 3, g: 3 };
const YELLOW = { r: 2, g: 3 };

module.exports = {
  encodeColor, OFF, RED, RED_LOW, GREEN, GREEN_LOW, AMBER, YELLOW,
};
