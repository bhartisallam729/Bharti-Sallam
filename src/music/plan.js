const { GPU_SYSTEM } = require("../config/gpu-system.js");
function makePlan(minutes = GPU_SYSTEM.minutes) {
  const chunks = []; let bacha = minutes;
  while (bacha > 0) {
    const tukda = Math.min(GPU_SYSTEM.chunkMinutes, bacha);
    chunks.push(tukda); bacha -= tukda;
  }
  return { minutes, chunks, autoJoin: true, video: true,
    security: GPU_SYSTEM.security };
}
if (require.main === module) console.log(makePlan(39));
module.exports = { makePlan };
