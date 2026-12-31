const fs=require('fs'),path=require('path');
const file=path.join(__dirname,'../../logs/audit.log');
function auditLog(event,detail={}){
  const row=JSON.stringify({time:new Date().toISOString(),
    event,...detail})+'\n';
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.appendFileSync(file,row); return true;
}
module.exports={auditLog};
