try { if (require.main === module) process.loadEnvFile('.env'); } catch {}
const { isSameOriginRequest } = require('./security/csrf.js');
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  applySecurityHeaders,
  createRateLimiter,
  validateText
} = require('./security/security-basics');
const { createAuth } = require('./security/auth');
const { createRemoteJobProvider } = require('./services/remote-job-provider');
const { createJobManager } = require('./services/job-manager');
const { createJobCompletionService } = require('./services/job-completion-service');
const { createJobPollingService } = require('./services/job-polling-service');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const auth = createAuth({ userFile: path.join(ROOT, 'data', 'users.json') });
const remoteJobProvider = createRemoteJobProvider();
const jobManager = createJobManager({
  filePath: path.join(ROOT, 'data', 'private', 'jobs.json'),
  outputDirectory: path.join(ROOT, 'exports')
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

async function directorySize(dir) {
  let total = 0;
  try {
    for (const item of await fs.promises.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isSymbolicLink()) continue;
      if (item.isDirectory()) total += await directorySize(full);
      else if (item.isFile()) total += (await fs.promises.stat(full)).size;
    }
  } catch {}
  return total;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req, maxBytes = 8192) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBytes) {
      const error = new Error('Request too large');
      error.status = 413;
      throw error;
    }
  }
  try {
    const value = JSON.parse(body || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    const error = new Error('Invalid JSON');
    error.status = 400;
    throw error;
  }
}

function getCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return '';
}

function cookieOptions(req, token) {
  const secure = req.socket.encrypted ? '; Secure' : '';
  return `shivam_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`;
}

function createServer({
  auth: authService = auth,
  remoteJobProvider: workerProvider = remoteJobProvider,
  jobManager: jobs = jobManager,
  outputDirectory = path.join(ROOT, 'exports'),
  jobCompletionService: injectedCompletionService = null,
  jobPollingService: injectedPollingService = null
} = {}) {
  const rateLimit = createRateLimiter({ limit: 120, windowMs: 60000 });

  const completionService = injectedCompletionService ||
    createJobCompletionService({
      jobManager: jobs,
      outputDirectory
    });

  const pollingService = injectedPollingService ||
    createJobPollingService({
      jobManager: jobs,
      workerProvider,
      completionService,
      outputDirectory
    });

  return http.createServer(async (req, res) => {
  // CSRF protection for state-changing API requests.
  if (req.method === 'POST' && req.url.startsWith('/api/') && !isSameOriginRequest(req)) {
    res.writeHead(403, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    });
    res.end(JSON.stringify({ error: 'Cross-origin request blocked' }));
    return;
  }

    applySecurityHeaders(res);

    const rate = rateLimit(req.socket.remoteAddress || 'unknown');
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfter));
      return sendJson(res, 429, { error: 'Too many requests' });
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      // AUTO-REPAIR har request par, 1 minute me ek baar
// AUTO-REPAIR sirf interval se
    } catch {
      return sendJson(res, 400, { error: 'Invalid URL' });
    }

    // Keep all API and private/auth responses out of browser caches.
    if (pathname.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }

    try {
      if (pathname === '/api/self-repair' && req.method === 'GET') { const repair=new URL(req.url,'http://localhost').searchParams.get('repair')==='1'; if(repair && !authService.verifySession(getCookie(req,'shivam_session'))) return sendJson(res,401,{ok:false,error:'Repair ke liye login karo'}); const {selfRepair}=require('./services/self-repair'); return sendJson(res,200,await selfRepair(repair)); }
      if (pathname === '/api/gpu/status' && req.method === 'GET') {
        const fs2=require('fs');
        let env={};try{for(const l of fs2.readFileSync('.env','utf8').split(/\n/)){const m=l.match(/^([^=]+)=(.*)$/);if(m)env[m[1]]=m[2]}}catch(e){}
        let token='';try{token=fs2.readFileSync('.kaggle-token','utf8').trim()}catch(e){}
        const jaanch=async(url,slug)=>{let kag='?';try{const r=await fetch('https://www.kaggle.com/api/v1/kernels/status?userName=bhartisallam&kernelSlug='+slug,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)});kag=(await r.json()).status||'?'}catch(e){kag='pata nahi'}
        let judaa=false;if(url){try{const r=await fetch(url+'/api/health',{signal:AbortSignal.timeout(6000)});judaa=r.status<500}catch(e){}}
        return {kaggle:kag,judaa}};
        const g1=await jaanch(env.SHIVAM_GPU_WORKER_URL,'kaggle-gpu-repair');
        const g2=await jaanch(env.SHIVAM_GPU_WORKER_URL_2,'kaggle-gpu-repair-2');
        res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({gpu1:g1,gpu2:g2}));
      }
      if (pathname === '/api/gpu/chalu' && req.method === 'GET') {
        if(!authService.verifySession(getCookie(req,'shivam_session'))) return sendJson(res,401,{ok:false,error:'Pehle login karo bhai'});
        const {selfRepair}=require('./services/self-repair'); const r=await selfRepair(true);
        const quota=r.problem.join(' ').match(/quota/i);
        return sendJson(res,200,{ok:!r.problem.length,haal:r.haal,problem:r.problem,thik:r.thik,gpu:r.gpu,sandesh:quota?'GPU quota khatm hai bhai, Shanivar subah 5:30 par khud chalu hoga':(r.problem.length?'GPU chalu nahi hua: '+r.problem.join('; '):'GPU chalu bhej diya bhai, 5-10 minute me jud jayega')});
      }
      if (pathname === '/api/auth/google' && req.method === 'GET') {
        const cid=process.env.GOOGLE_CLIENT_ID||''; const sec=process.env.GOOGLE_CLIENT_SECRET||'';
        if(!cid||!sec){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<h2>Google chabi nahi hai bhai</h2><p>.env me GOOGLE_CLIENT_ID aur GOOGLE_CLIENT_SECRET dalna padega.</p><a href="/">Wapas jao</a>');}
        const proto=req.headers['x-forwarded-proto']||'http'; const host=req.headers['x-forwarded-host']||req.headers.host;
        const redirect=process.env.GOOGLE_REDIRECT_URI||(proto+'://'+host+'/api/auth/google/callback');
        const u='https://accounts.google.com/o/oauth2/v2/auth?client_id='+encodeURIComponent(cid)+'&redirect_uri='+encodeURIComponent(redirect)+'&response_type=code&scope='+encodeURIComponent('openid email profile')+'&prompt=select_account';
        res.writeHead(302,{Location:u});return res.end();
      }
      if ((pathname === '/api/auth/google/callback' || pathname === '/api/auth/callback/google') && req.method === 'GET') {
  try {
    const cid=process.env.GOOGLE_CLIENT_ID||'';
    const sec=process.env.GOOGLE_CLIENT_SECRET||'';
    const redirect=process.env.GOOGLE_REDIRECT_URI;
    const params=new URL(req.url,'http://localhost').searchParams;
    const code=params.get('code');
    if(params.get('error')) throw new Error('Google ne login cancel ya reject kiya');
    if(!cid||!sec||!redirect) throw new Error('Google OAuth configuration adhuri hai');
    if(!code) throw new Error('Google authorization code nahi mila');

    const tr=await fetch('https://oauth2.googleapis.com/token',{
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({
        code,client_id:cid,client_secret:sec,
        redirect_uri:redirect,grant_type:'authorization_code'
      })
    });
    const tj=await tr.json();
    if(!tr.ok||!tj.access_token) throw new Error('Google token exchange fail hua: '+String(tj.error||tr.status));

    const ur=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{
      headers:{Authorization:'Bearer '+tj.access_token}
    });
    const uj=await ur.json();
    if(!ur.ok||!uj.email||!uj.sub) throw new Error('Google profile verify nahi hua');

    const result=await authService.loginWithGoogle(uj.email,uj.sub,uj.email_verified);
    res.setHeader('Set-Cookie',cookieOptions(req,result.token));
    res.writeHead(302,{Location:'/'});
    return res.end();
  } catch(e) {
    console.error('Google login failed:',String(e.message||e));
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end('<h2>Google login nahi hua</h2><p>Login fail hua. Server log check karein aur dobara Google login try karein.</p><a href="/">Wapas jao</a>');
  }
}
if (pathname === '/api/gpu/band' && req.method === 'GET') {
        if(!authService.verifySession(getCookie(req,'shivam_session'))) return sendJson(res,401,{ok:false,error:'Pehle login karo bhai'});
        const fs2=require('fs'); let token=''; try{token=fs2.readFileSync('.kaggle-token','utf8').trim()}catch(e){}
        const jawab=[];
        for(const slug of ['kaggle-gpu-repair','kaggle-gpu-repair-2']){
          try{const r=await fetch('https://www.kaggle.com/api/v1/kernels/stop?userName=bhartisallam&kernelSlug='+slug,{method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)}); jawab.push(slug+': '+(await r.text()).slice(0,150));}
          catch(e){jawab.push(slug+': '+String(e));}
        }
        return sendJson(res,200,{ok:true,sandesh:'GPU band bhej diya bhai',jawab});
      }
      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await readJson(req);
        if(body.email==null||body.password==null||body.email===''||body.password==='')return sendJson(res,400,{ok:false,error:'Email aur password dono bharo bhai'});const user = await authService.register(body.email, body.password);
        return sendJson(res, 201, { ok: true, user });
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await readJson(req);
        if(body.email==null||body.password==null||body.email===''||body.password==='')return sendJson(res,400,{ok:false,error:'Email aur password dono bharo bhai'});const result = await authService.login(body.email, body.password);
        res.setHeader('Set-Cookie', cookieOptions(req, result.token));
        return sendJson(res, 200, { ok: true, user: result.user });
      }

      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const token = getCookie(req, 'shivam_session');
        const user = authService.verifySession(token);
        if (!user) return sendJson(res, 401, { ok: false, error: 'Not logged in' });
        return sendJson(res, 200, { ok: true, user });
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        const token = getCookie(req, 'shivam_session');
        authService.logout(token);
        res.setHeader('Set-Cookie',
          'shivam_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' +
          (req.socket.encrypted ? '; Secure' : ''));
        return sendJson(res, 200, { ok: true, message: 'Logged out' });
      }

      if (pathname === '/api/jobs' && req.method === 'POST') {
        const token = getCookie(req, 'shivam_session');
        const user = authService.verifySession(token);

        if (!user) {
          return sendJson(res, 401, {
            ok: false,
            error: 'Authentication required'
          });
        }

        const body = await readJson(req, 65536);

        if (
          !body.request ||
          typeof body.request !== 'object' ||
          Array.isArray(body.request) ||
          Object.keys(body.request).length === 0
        ) {
          return sendJson(res, 400, {
            ok: false,
            error: 'A non-empty request object is required'
          });
        }

        const request = body.request;
        const allowedGenres = [
          'Hip-Hop', 'Rap', 'Trap', 'Drill', 'Sad', 'Romantic',
          'Lo-fi', 'Pop', 'Rock', 'EDM', 'Qawwali', 'Ghazal',
          'Classical', 'Folk', 'Bhajan'
        ];
        const allowedMoods = [
          'Emotional', 'Happy', 'Romantic', 'Sad', 'Energetic',
          'Peaceful', 'Devotional', 'Motivational', 'Dark', 'Party'
        ];

        if (
          !validateText(request.songName, { min: 1, max: 80 }) ||
          !request.songName.trim() ||
          !validateText(request.lyrics, { min: 1, max: 12000 }) ||
          !request.lyrics.trim() ||
          !allowedGenres.includes(request.genre) ||
          !validateText(request.language, { min: 1, max: 64 }) ||
          !request.language.trim() ||
          !/^[\p{L}\p{M}][\p{L}\p{M}\p{N} ._'’()-]{0,63}$/u.test(request.language.trim()) ||
          !allowedMoods.includes(request.mood) ||
          !Number.isInteger(request.durationMinutes) ||
          request.durationMinutes < 1 ||
          request.durationMinutes > 30
        ) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Invalid song details or lyrics. Check name, lyrics length, genre, language, mood and duration.'
          });
        }

        const engine = body.engine === undefined ? 'auto' : body.engine;
        if (!['auto', 'ace-step', 'soulx-singer', 'hybrid'].includes(engine)) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Unsupported generation engine'
          });
        }

        const result = await workerProvider.submit({
          user,
          request,
          engine
        });

        // Persist only jobs that the worker has actually accepted.
        if (
          result.status !== 202 ||
          !result.data ||
          typeof result.data.jobId !== 'string' ||
          !['queued', 'running'].includes(result.data.status)
        ) {
          return sendJson(res, result.status, result.data);
        }

        const job = jobs.create({
          userId: user.id,
          request,
          engine,
          remoteJobId: result.data.jobId
        });

        return sendJson(res, 202, {
          ok: true,
          jobId: job.id,
          status: job.status,
          progress: job.progress,
          stage: job.stage,
          createdAt: job.createdAt
        });
      }

      const audioDownloadMatch = pathname.match(
        /^\/api\/jobs\/([A-Za-z0-9_-]{1,128})\/audio$/
      );
      if (audioDownloadMatch && ['GET', 'HEAD'].includes(req.method)) {
        const token = getCookie(req, 'shivam_session');
        const user = authService.verifySession(token);

        if (!user) {
          return sendJson(res, 401, {
            ok: false,
            error: 'Authentication required'
          });
        }

        const job = jobs.getForUser(audioDownloadMatch[1], user.id);
        if (!job || job.status !== 'completed' || !job.artifact) {
          return sendJson(res, 404, {
            ok: false,
            error: 'Audio not found'
          });
        }

        let fd;
        try {
          const outputRoot = fs.realpathSync(outputDirectory);
          const candidate = path.resolve(job.artifact.path);
          const linkStat = fs.lstatSync(candidate);

          if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
            return sendJson(res, 404, { ok: false, error: 'Audio not found' });
          }

          const realPath = fs.realpathSync(candidate);
          const relative = path.relative(outputRoot, realPath);
          if (
            relative === '' ||
            relative === '..' ||
            relative.startsWith('..' + path.sep) ||
            path.isAbsolute(relative)
          ) {
            return sendJson(res, 404, { ok: false, error: 'Audio not found' });
          }

          const extension = path.extname(realPath).toLowerCase();
          const contentType = extension === '.wav'
            ? 'audio/wav'
            : extension === '.mp3'
              ? 'audio/mpeg'
              : null;

          if (!contentType) {
            return sendJson(res, 404, { ok: false, error: 'Audio not found' });
          }

          fd = fs.openSync(
            candidate,
            fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)
          );
          const stat = fs.fstatSync(fd);

          if (
            !stat.isFile() ||
            stat.dev !== linkStat.dev ||
            stat.ino !== linkStat.ino ||
            stat.size <= 0
          ) {
            fs.closeSync(fd);
            return sendJson(res, 404, { ok: false, error: 'Audio not found' });
          }

          res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': String(stat.size),
            'Content-Disposition': `inline; filename="song${extension}"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff'
          });

          if (req.method === 'HEAD') {
            fs.closeSync(fd);
            return res.end();
          }

          const stream = fs.createReadStream(null, { fd, autoClose: true });
          stream.on('error', () => res.destroy());
          return stream.pipe(res);
        } catch {
          if (fd !== undefined) {
            try { fs.closeSync(fd); } catch {}
          }
          return sendJson(res, 404, { ok: false, error: 'Audio not found' });
        }
      }

      const jobStatusMatch = pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]{1,128})$/);
      if (jobStatusMatch && req.method === 'GET') {
        const token = getCookie(req, 'shivam_session');
        const user = authService.verifySession(token);

        if (!user) {
          return sendJson(res, 401, {
            ok: false,
            error: 'Authentication required'
          });
        }

        let job = jobs.getForUser(jobStatusMatch[1], user.id);
        if (!job) {
          return sendJson(res, 404, {
            ok: false,
            error: 'Job not found'
          });
        }

        // Poll the worker, download completed audio and validate it before
        // reporting completion. Transient worker errors preserve local state.
        try {
          await pollingService.refresh({
            jobId: job.id,
            userId: user.id
          });
        } catch {
          // Keep the last persisted state if polling itself fails.
        }

        job = jobs.getForUser(jobStatusMatch[1], user.id);
        if (!job) {
          return sendJson(res, 404, {
            ok: false,
            error: 'Job not found'
          });
        }

        // Never expose internal artifact paths or remote worker identifiers.
        return sendJson(res, 200, {
          ok: true,
          job: {
            id: job.id,
            songName: job.songName,
            durationMinutes: job.durationMinutes,
            engine: job.engine,
            status: job.status,
            progress: job.progress,
            stage: job.stage,
            audioAvailable: Boolean(job.artifact),
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
            error: job.error
          }
        });
      }

      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/health' && req.method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            app: 'SHIVAM AI MUSIC STUDIO',
            workerConfigured: !!(workerProvider && workerProvider.isConfigured && workerProvider.isConfigured()),
            generationConfigured: !!(workerProvider && workerProvider.isConfigured && workerProvider.isConfigured())
          });
        }

        if (pathname === '/api/storage' && req.method === 'GET') {
          const stat = await fs.promises.statfs(ROOT);
          const freeBytes = Number(stat.bavail) * Number(stat.bsize);
          const projectBytes =
            await directorySize(path.join(ROOT, 'data')) +
            await directorySize(path.join(ROOT, 'exports'));
          return sendJson(res, 200, { freeBytes, projectBytes });
        }

        return sendJson(res, 404, { error: 'API endpoint not found' });
      }

      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end('Method not allowed');
      }

      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      const file = path.resolve(PUBLIC, relative);

      if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      const stat = await fs.promises.stat(file);
      if (!stat.isFile()) throw new Error('Not a file');

      const extension = path.extname(file).toLowerCase();
      const isRevalidatedFile =
        pathname === '/sw.js' ||
        ['.html', '.json', '.webmanifest'].includes(extension);

      res.writeHead(200, {
        'Content-Type': MIME[extension] || 'application/octet-stream',
        'Cache-Control': isRevalidatedFile
          ? 'no-cache'
          : 'public, max-age=0, must-revalidate'
      });

      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      const status = error.status || 500;
      const message = status === 400 || status === 413
        ? error.message
        : status === 409
          ? error.message
          : 'Request could not be completed';
      return sendJson(res, status, { error: message });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`SHIVAM AI MUSIC STUDIO running on port ${port}`);
  });
}

module.exports = { createServer };

// WATCHDOG hamesha yaad: har 5 minute khud jaanch aur repair
try{const {selfRepair}=require('./services/self-repair');setTimeout(()=>selfRepair(false).catch(()=>{}),15000).unref();setInterval(()=>selfRepair(false).catch(()=>{}),60000).unref()}catch(e){}
