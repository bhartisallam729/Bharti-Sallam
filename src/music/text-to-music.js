// Text-to-Music plan, GPU generation alag se judega
function textToMusicPlan(prompt,opts={}){
  if(!prompt||!String(prompt).trim())
    throw new Error('prompt khali hai');
  return {type:'text-to-music',prompt:String(prompt).trim(),
    language:opts.language||'hi-IN',
    style:opts.style||'Bollywood',
    durationSeconds:2340,generationConfigured:false};
}
module.exports={textToMusicPlan};
