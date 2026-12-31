
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
// 39 minute = tukde banao, fir khud ek video me jodo. Koi feature band nahi.
function tukde(totalMin=39,tukdaMin=3){
  const list=[];let bacha=totalMin*60,i=0;
  while(bacha>0){const d=Math.min(tukdaMin*60,bacha);list.push({index:i++,duration:d});bacha-=d;}
  return list;
}
function jodo(files,out){
  const listFile=out+'.txt';
  fs.writeFileSync(listFile,files.map(f=>`file '${path.resolve(f)}'`).join('\n'));
  execFileSync('ffmpeg',['-y','-f','concat','-safe','0','-i',listFile,'-c','copy',out],{stdio:'inherit'});
  fs.unlinkSync(listFile);return out;
}
module.exports={tukde,jodo};
