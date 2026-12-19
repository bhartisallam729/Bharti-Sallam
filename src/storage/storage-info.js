'use strict';

const fs = require('node:fs');
const path = require('node:path');

function getDirectorySize(directory) {
  if (!fs.existsSync(directory)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) total += getDirectorySize(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

module.exports = {getDirectorySize};
