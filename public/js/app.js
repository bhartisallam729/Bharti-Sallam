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

  list.forEach(project => {
    const item = document.createElement('div');
    item.className = 'project';
    item.textContent = `${project.name} — ${project.genre}`;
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
    const used = (info.usage || 0) / 1048576;
    const quota = (info.quota || 0) / 1048576;
    box.textContent =
      `Used: ${used.toFixed(2)} MB | Available quota: ${quota.toFixed(2)} MB`;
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

if (generateBtn) {
  generateBtn.addEventListener('click', async () => {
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
        request.durationMinutes > 30) {
      setStatus('Song duration 1 से 30 मिनट के बीच चुनें।');
      return;
    }

    generateBtn.disabled = true;
    setStatus('GPU Worker से संपर्क किया जा रहा है...');

    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json'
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
        setStatus(result.error || result.message ||
          `Generation request असफल: HTTP ${response.status}`);
        return;
      }

      if (response.status === 202 &&
          result.jobId &&
          ['queued', 'running'].includes(result.status)) {
        setStatus(
          `Job स्वीकार हुआ: ${result.jobId} (${result.status}). ` +
          'यह अभी तैयार गाना नहीं है।'
        );
        return;
      }

      setStatus('Worker का response मिला, लेकिन job की स्थिति सत्यापित नहीं हुई।');
    } catch (error) {
      setStatus(`Request पूरी नहीं हुई: ${error.message}`);
    } finally {
      generateBtn.disabled = false;
    }
  });
}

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
