'use strict';

const $ = id => document.getElementById(id);
const message = $('message');

function showMessage(text) {
  message.textContent = text;
}

async function api(url, data) {
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined
  });

  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

$('show-login').addEventListener('click', () => {
  $('login-form').hidden = false;
  $('register-form').hidden = true;
  $('show-login').classList.add('active');
  $('show-register').classList.remove('active');
  showMessage('');
});

$('show-register').addEventListener('click', () => {
  $('login-form').hidden = true;
  $('register-form').hidden = false;
  $('show-register').classList.add('active');
  $('show-login').classList.remove('active');
  showMessage('');
});

$('register-form').addEventListener('submit', async event => {
  event.preventDefault();
  const email = $('register-email').value;
  const password = $('register-password').value;
  try {
    await api('/api/auth/register', { email, password });
    showMessage('Account created. Please login.');
    $('show-login').click();
    $('login-email').value = email;
  } catch (error) {
    showMessage(error.message);
  }
});

$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const result = await api('/api/auth/login', {
      email: $('login-email').value,
      password: $('login-password').value
    });
    $('account-status').textContent = 'Logged in as ' + result.user.email;
    $('forms').querySelector('.tabs').hidden = true;
    $('login-form').hidden = true;
    $('register-form').hidden = true;
    $('logout').hidden = false;
    showMessage('Login successful. Opening Studio...');
    setTimeout(() => {
      window.location.assign('/');
    }, 700);
  } catch (error) {
    showMessage(error.message);
  }
});

$('logout').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', {});
    $('account-status').textContent = 'You are logged out.';
    $('forms').querySelector('.tabs').hidden = false;
    $('logout').hidden = true;
    $('login-form').hidden = false;
    showMessage('Logout successful.');
  } catch (error) {
    showMessage(error.message);
  }
});

(async () => {
  try {
    const result = await api('/api/auth/me');
    $('account-status').textContent = 'Logged in as ' + result.user.email;
    $('forms').querySelector('.tabs').hidden = true;
    $('login-form').hidden = true;
    $('logout').hidden = false;
  } catch {
    $('account-status').textContent = 'Not logged in.';
  }
})();
