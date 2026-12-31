'use strict';

const KEY = 'shivam_music_projects';
const statusBox = document.getElementById('status');

function setStatus(msg) {
  if (statusBox) statusBox.textContent = msg;
}

function getValue(id, fallback = '') {
  return document.getElementById(id)?.value?.trim() || fallback;
}

function getProjects() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function showProjects() {
  const list = getProjects();
  const box = document.getElementById('projects');
  if (!box) return;

  box.replaceChildren();

  if (!list.length) {
    box.textContent = 'अभी कोई प्रोजेक्ट नहीं।';
    return;
  }

  list.forEach((project, idx) => {
    const item = document.createElement('div');
    item.className = 'project';
    item.textContent = `${project.name} — ${project.genre} `;
    const chhota = 'font-size:11px;padding:2px 8px;margin-left:6px;border-radius:8px;';
    const dl = document.createElement('button');
    dl.textContent = 'Download';
    dl.style.cssText = chhota;
    dl.onclick = () => {
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (project.name || 'project').replace(/[^a-zA-Z0-9-_ ]/g, '') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    item.appendChild(dl);
    const del = document.createElement('button');
    del.textContent = 'Delete';
    del.style.cssText = chhota;
    del.onclick = () => {
      if (del.textContent !== 'Pakka Delete?') { del.textContent = 'Pakka Delete?'; setTimeout(() => { del.textContent = 'Delete'; }, 4000); return; }
      const ab = getProjects();
      ab.splice(idx, 1);
      try { localStorage.setItem(KEY, JSON.stringify(ab)); } catch (e) {}
      showProjects();
      if (typeof showStorage === 'function') showStorage();
    };
    item.appendChild(del);
    box.appendChild(item);
  });
}

function showStorage() {
  const box = document.getElementById('storage');
  if (!box) return;

  if (!navigator.storage || !navigator.storage.estimate) {
    box.textContent = 'इस ब्राउज़र में storage estimate उपलब्ध नहीं है।';
    return;
  }

  navigator.storage.estimate().then(info => {
    let lsBytes = 0;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); lsBytes += (k.length + (localStorage.getItem(k) || '').length) * 2; } } catch (e) {}
    const bytes = Math.max(info.usage || 0, lsBytes);
    const usedTxt = bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(2) + ' MB';
    const quotaBytes = info.quota || 0;
    const tb = b => (b / 1099511627776).toFixed(4) + ' TB';
    box.textContent =
      `Used: ${usedTxt} | Khali jagah: ${tb(Math.max(quotaBytes - bytes, 0))} | Kul quota: ${tb(quotaBytes)}`;
  }).catch(() => {
    box.textContent = 'Storage जानकारी उपलब्ध नहीं।';
  });
}

function collectSongRequest() {
  return {
    songName: getValue('songName'),
    lyrics: getValue('lyrics'),
    genre: getValue('genre', 'General'),
    language: getValue('language', 'Hindi'),
    mood: getValue('mood', 'Emotional'),
    durationMinutes: Number(getValue('duration', '5'))
  };
}

const saveBtn = document.getElementById('saveBtn');

if (saveBtn) {
  saveBtn.addEventListener('click', () => {
    const request = collectSongRequest();

    if (!request.songName) {
      setStatus('पहले Project Name लिखें।');
      return;
    }

    if (request.lyrics.length > 12000) {
      setStatus('Lyrics की सीमा 12,000 characters है।');
      return;
    }

    const projects = getProjects();

    if (projects.length >= 100) {
      setStatus('Project limit पूरी है।');
      return;
    }

    projects.push({
      name: request.songName.slice(0, 80),
      genre: request.genre.slice(0, 60),
      lyrics: request.lyrics,
      language: request.language,
      mood: request.mood,
      durationMinutes: request.durationMinutes,
      createdAt: new Date().toISOString()
    });

    try {
      localStorage.setItem(KEY, JSON.stringify(projects));
      showProjects();
      setStatus('Project इस browser में सेव हुआ।');
    } catch {
      setStatus('Storage में जगह नहीं है या सेव करने की अनुमति नहीं मिली।');
    }
  });
}

const generateBtn = document.getElementById('generateBtn');
const jobProgress = document.getElementById('jobProgress');
const jobProgressBar = document.getElementById('jobProgressBar');
const jobStage = document.getElementById('jobStage');
const jobResult = document.getElementById('jobResult');
const jobAudio = document.getElementById('jobAudio');
const jobDownload = document.getElementById('jobDownload');

const ACTIVE_JOB_KEY = 'shivam_music_active_job';
let activeJobId = null;
let pollTimer = null;
let pollingInProgress = false;

function saveActiveJob(id) {
  try {
    if (id) sessionStorage.setItem(ACTIVE_JOB_KEY, id);
    else sessionStorage.removeItem(ACTIVE_JOB_KEY);
  } catch {}
}

function readActiveJob() {
  try {
    const id = sessionStorage.getItem(ACTIVE_JOB_KEY);
    return typeof id === 'string' &&
      /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function stopPolling(clearSaved = false) {
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }

  if (clearSaved) {
    saveActiveJob(null);
    activeJobId = null;
  }

  if (generateBtn) generateBtn.disabled = false;
}

function showProgress(job) {
  if (jobProgress) jobProgress.hidden = false;

  if (jobProgressBar) {
    jobProgressBar.value = Number.isInteger(job.progress)
      ? Math.max(0, Math.min(100, job.progress))
      : 0;
  }

  if (jobStage) {
    jobStage.textContent =
      'स्थिति: ' + String(job.stage || job.status || 'processing') +
      ' · ' + (jobProgressBar ? jobProgressBar.value : 0) + '%';
  }
}

function showCompleted(jobId) {
  if (jobProgressBar) jobProgressBar.value = 100;

  if (jobStage) {
    jobStage.textContent = 'Audio validation सफल। गाना तैयार है।';
  }

  const audioUrl =
    '/api/jobs/' + encodeURIComponent(jobId) + '/audio';

  if (jobAudio) {
    jobAudio.src = audioUrl;
    jobAudio.load();
  }

  if (jobDownload) {
    jobDownload.href = audioUrl;
    jobDownload.download = 'shivam-song-' + jobId;
  }

  if (jobResult) jobResult.hidden = false;

  setStatus('गाना तैयार है। अब आप सुन और डाउनलोड कर सकते हैं।');
  stopPolling(true);
}

function schedulePoll(jobId) {
  if (activeJobId !== jobId) return;

  if (pollTimer !== null) clearTimeout(pollTimer);

  pollTimer = setTimeout(() => {
    pollTimer = null;
    pollJob(jobId);
  }, 2500);
}

async function pollJob(jobId) {
  if (activeJobId !== jobId || pollingInProgress) return;

  pollingInProgress = true;

  try {
    const response = await fetch(
      '/api/jobs/' + encodeURIComponent(jobId),
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      }
    );

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error('Job status का valid JSON नहीं मिला।');
    }

    if (response.status === 401) {
      setStatus('Session समाप्त है। Login करके Studio फिर खोलें।');
      stopPolling(false);
      return;
    }

    if (response.status === 404) {
      setStatus('यह Job उपलब्ध नहीं है या आपके account से संबंधित नहीं है।');
      stopPolling(true);
      return;
    }

    if (!response.ok) {
      throw new Error(result.error || 'Job status उपलब्ध नहीं है।');
    }

    // Server returns { ok: true, job: {...} }
    const job = result && result.job;

    if (!job || job.id !== jobId) {
      throw new Error('Server Job Response सत्यापित नहीं हुआ।');
    }

    showProgress(job);

    if (job.status === 'completed') {
      if (job.audioAvailable === true) {
        showCompleted(jobId);
        return;
      }

      throw new Error(
        'Completion बताई गई, लेकिन validated audio उपलब्ध नहीं है।'
      );
    }

    if (job.status === 'failed') {
      setStatus(job.error || 'Generation असफल हुई। गाना तैयार नहीं हुआ।');
      stopPolling(true);
      return;
    }

    if (!['queued', 'running'].includes(job.status)) {
      throw new Error('Server से अनजान Job status मिला।');
    }

    setStatus(
      'Generation चल रही है। Job: ' + jobId +
      ' · ' + job.status + ' · ' +
      (Number.isInteger(job.progress) ? job.progress : 0) + '%'
    );

    schedulePoll(jobId);
  } catch (error) {
    if (activeJobId === jobId) {
      setStatus(
        'Status check में अस्थायी समस्या: ' +
        String(error.message || error) +
        ' · दोबारा कोशिश होगी।'
      );
      schedulePoll(jobId);
    }
  } finally {
    pollingInProgress = false;
  }
}

function startPolling(jobId) {
  if (typeof jobId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(jobId)) {
    setStatus('Server ने invalid Job ID दिया।');
    return;
  }

  stopPolling(false);
  activeJobId = jobId;
  saveActiveJob(jobId);

  if (generateBtn) generateBtn.disabled = true;
  if (jobResult) jobResult.hidden = true;

  if (jobAudio) {
    jobAudio.pause();
    jobAudio.removeAttribute('src');
    jobAudio.load();
  }

  if (jobProgress) jobProgress.hidden = false;

  setStatus('Job स्वीकार हुई। GPU Worker की स्थिति जाँची जा रही है।');
  pollJob(jobId);
}

if (generateBtn) {
  generateBtn.addEventListener('click', async () => {
    if (activeJobId) {
      setStatus('पहले चल रही Job पूरी होने दें।');
      return;
    }

    const request = collectSongRequest();

    if (!request.songName) {
      setStatus('पहले Project Name लिखें।');
      return;
    }

    if (!request.lyrics) {
      setStatus('पहले अपने गाने के Lyrics लिखें।');
      return;
    }

    if (request.lyrics.length > 12000) {
      setStatus('Lyrics की सीमा 12,000 characters है।');
      return;
    }

    if (!Number.isInteger(request.durationMinutes) ||
        request.durationMinutes < 1 ||
        request.durationMinutes > 39) {
      setStatus('Song duration 1 से 39 मिनट के बीच चुनें।');
      return;
    }

    generateBtn.disabled = true;
    setStatus('GPU Worker से संपर्क किया जा रहा है...');

    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({ request })
      });

      let result;

      try {
        result = await response.json();
      } catch {
        throw new Error('Server से valid JSON response नहीं मिला।');
      }

      if (response.status === 401) {
        setStatus('Login आवश्यक है। पहले Login / Register करें।');
        return;
      }

      if (response.status === 503) {
        setStatus('GPU Worker configure नहीं है। अभी गाना generate नहीं हो सकता।');
        return;
      }

      if (response.status === 502) {
        setStatus(
          result.message || 'GPU Worker उपलब्ध नहीं है। गाना generate नहीं हुआ।'
        );
        return;
      }

      if (!response.ok) {
        setStatus(
          result.error || result.message ||
          'Generation request असफल: HTTP ' + response.status
        );
        return;
      }

      if (response.status === 202 &&
          result.jobId &&
          ['queued', 'running'].includes(result.status)) {
        startPolling(result.jobId);
        return;
      }

      setStatus('Worker response मिला, लेकिन Job स्वीकार होना सत्यापित नहीं हुआ।');
    } catch (error) {
      setStatus('Request पूरी नहीं हुई: ' + error.message);
    } finally {
      if (!activeJobId) generateBtn.disabled = false;
    }
  });
}

// Restore a previously active job after a page refresh.
const restoredJobId = readActiveJob();

if (restoredJobId) {
  startPolling(restoredJobId);
}

window.addEventListener('pagehide', () => {
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = null;
});

const refreshStorage = document.getElementById('refreshStorage');

if (refreshStorage) {
  refreshStorage.addEventListener('click', showStorage);
}

showProjects();
showStorage();



// PWA install prompt, online status and service-worker updates.
let deferredInstallPrompt = null;

const installBtn = document.getElementById('installBtn');
const networkStatus = document.getElementById('networkStatus');
const updateBanner = document.getElementById('updateBanner');
const updateBtn = document.getElementById('updateBtn');

function updateNetworkStatus() {
  if (!networkStatus) return;
  networkStatus.textContent = navigator.onLine
    ? 'आप Online हैं।'
    : 'आप Offline हैं। Saved app files उपलब्ध होने पर Studio खुल सकता है।';
}

window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);
updateNetworkStatus();

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installBtn) {
    installBtn.hidden = false;
    installBtn.textContent = 'Install App';
  }
});

if (installBtn) {
  installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      setStatus('Chrome menu खोलें और Install app या Add to Home screen चुनें।');
      return;
    }

    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;

    if (choice && choice.outcome === 'accepted') {
      installBtn.hidden = true;
      setStatus('Install request स्वीकार हुई।');
    } else {
      setStatus('App install अभी नहीं किया गया।');
    }
  });
}

window.addEventListener('appinstalled', () => {
  if (installBtn) installBtn.hidden = true;
  setStatus('SHIVAM AI MUSIC STUDIO install हो गया।');
});

let refreshingAfterUpdate = false;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshingAfterUpdate) return;
    refreshingAfterUpdate = true;
    window.location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');

      function showUpdate() {
        if (registration.waiting && navigator.serviceWorker.controller && updateBanner) {
          updateBanner.hidden = false;
        }
      }

      showUpdate();

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;

        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') showUpdate();
        });
      });

      await registration.update();
      showUpdate();

      if (updateBtn) {
        updateBtn.addEventListener('click', () => {
          if (registration.waiting) {
            updateBtn.disabled = true;
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else {
            registration.update().catch(error =>
              console.warn('PWA update check failed:', error)
            );
          }
        });
      }
    } catch (error) {
      console.warn('Service Worker registration failed:', error);
      if (networkStatus) {
        networkStatus.textContent += ' PWA registration उपलब्ध नहीं हुई। HTTPS आवश्यक हो सकता है।';
      }
    }
  });
}

;(function(){function banao(){if(document.getElementById('gpuBox')||document.getElementById('gpuBox2'))return;var d=document.createElement('div');d.id='gpuBox2';d.style.cssText='position:fixed;top:70px;right:10px;z-index:2147483647';d.innerHTML='<button style="background:#00c853;color:#fff;border:3px solid #fff;border-radius:30px;padding:14px 18px;font-size:17px;font-weight:bold">GPU CHALU KARO</button>';d.onclick=function(){fetch('/api/gpu/chalu').then(r=>r.text()).then(t=>alert(t)).catch(e=>alert(e))};document.body.appendChild(d)}setInterval(banao,1000);banao()})();

;(function(){function banao(){if(document.getElementById('gpuHaalBox'))return;var d=document.createElement('div');d.id='gpuHaalBox';d.style.cssText='position:fixed;top:130px;right:10px;z-index:2147483647;background:#111;color:#fff;border:2px solid #fff;border-radius:16px;padding:10px 14px;font-size:15px;font-weight:bold';d.textContent='GPU haal dekh raha hu...';d.onclick=dekho;document.body.appendChild(d);dekho();setInterval(dekho,15000)}
function dekho(){fetch('/api/gpu/status').then(r=>r.json()).then(x=>{var d=document.getElementById('gpuHaalBox');function t(n,g){return n+': '+(g.judaa?'CHALU JUDA HAI':(g.kaggle==='running'?'CHAL RAHA, JUDA NAHI':'BAND'))}d.innerHTML=t('GPU 1',x.gpu1)+'<br>'+t('GPU 2',x.gpu2);d.style.cssText='position:fixed;top:6px;right:6px;left:auto;width:250px;max-width:250px;font-size:16px;line-height:1.3;padding:6px 8px;z-index:99999;border-radius:10px;transform:scale(.55);transform-origin:top right';/*gpuHaalBox-sikoda*/d.style.background=(x.gpu1.judaa&&x.gpu2.judaa)?'#00c853':((x.gpu1.judaa||x.gpu2.judaa)?'#ef6c00':'#c62828')}).catch(e=>{document.getElementById('gpuHaalBox').textContent='GPU haal nahi mila'})}
setInterval(banao,1000);banao()})();
