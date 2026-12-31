const fs=require('fs');const path=require('path');const crypto=require('crypto');
function createAuth(opts={}){const file=opts.userFile;const umar=opts.sessionTtlMs||opts.sessionMaxAgeMs||opts.ttlMs||8*3600*1000;
let users=[];try{users=JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){}
const sessions=new Map();const abhi=()=>opts.now?opts.now():Date.now();
const save=()=>{try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(users,null,2))}catch(e){}};
const hash=p=>crypto.createHash('sha256').update(String(p)).digest('hex');
const saaf=u=>({id:u.id,email:u.email});
return{
async register(email,password){email=String(email||'').trim().toLowerCase();password=String(password||'');
if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new Error('Invalid email');
if(password.length<8||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))throw new Error('Password majboot chahiye: 8 akshar, bada, chhota aur ank');
if(users.find(u=>u.email===email))throw new Error('Account already exists');
const salt=crypto.randomBytes(16).toString('hex');const u={id:crypto.randomUUID(),email,salt,hash:hash(salt+password)};users.push(u);save();return{user:saaf(u)};},
async login(email,password){email=String(email||'').trim().toLowerCase();
const u=users.find(x=>x.email===email&&((x.salt&&x.hash===hash(x.salt+(password||'')))||x.password===hash(password||'')));
if(!u)throw new Error('Invalid email or password');
const token=crypto.randomBytes(32).toString('hex');sessions.set(token,{user:saaf(u),khatm:abhi()+umar});
return{user:saaf(u),token};},
async loginWithGoogle(email,googleId,emailVerified){
email=String(email||'').trim().toLowerCase();
googleId=String(googleId||'');
if(emailVerified!==true)throw new Error('Google email verified nahi hai');
if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!/^\d{5,}$/.test(googleId))throw new Error('Google account details invalid hain');
const byGoogle=users.find(u=>u.googleId===googleId);
if(byGoogle&&byGoogle.email!==email)throw new Error('Google account kisi doosre email se linked hai');
let u=users.find(x=>x.email===email);
if(u&&u.googleId&&u.googleId!==googleId)throw new Error('Is email par doosra Google account linked hai');
if(!u){u={id:crypto.randomUUID(),email,googleId,createdAt:new Date(abhi()).toISOString()};users.push(u);}
else if(!u.googleId){u.googleId=googleId;save();}
else { /* Existing matching Google link */ }
save();
const token=crypto.randomBytes(32).toString('hex');
sessions.set(token,{user:saaf(u),khatm:abhi()+umar});
return{user:saaf(u),token};
},
verifySession(token){const s=sessions.get(token);if(!s)return null;if(abhi()>s.khatm){sessions.delete(token);return null}return s.user;},
logout(token){return sessions.delete(token);},
};}
module.exports={createAuth};
