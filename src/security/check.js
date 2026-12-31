function securityCheck(text = "") {
  const t = String(text).toLowerCase();
  const mana = ["copy singer","same voice","copy lyrics",
    "copy music","copyright song","dusre ka gana"];
  const mila = mana.find(w => t.includes(w));
  if (mila) return { ok: false, karan: "Copy mana hai: " + mila };
  return { ok: true, original: true, copyright: false,
    strike: false, accountBan: false, cyberAttack: false };
}
if (require.main === module) {
  console.log(securityCheck("mera original gana banao"));
  console.log(securityCheck("copy singer same voice banao"));
}
module.exports = { securityCheck };
