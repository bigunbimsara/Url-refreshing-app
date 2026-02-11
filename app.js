/* ============================================
   Net Speed Up - Application Logic
   URL Manager + Background Auto-Refresher
   ============================================ */

(function () {
  'use strict';

  // ---- Constants ----
  const STORAGE_KEY = 'netspeedup_urls';
  const SELECTED_KEY = 'netspeedup_selected';
  const REFRESH_INTERVAL_MS = 5000; // 5 seconds

  // ---- State ----
  let urls = [];
  let selectedId = null;
  let refreshTimer = null;
  let refreshCount = 0;
  let isRunning = false;

  // ---- DOM References ----
  const $ = (sel) => document.querySelector(sel);
  const urlInput = $('#urlInput');
  const addUrlBtn = $('#addUrlBtn');
  const urlList = $('#urlList');
  const urlCountEl = $('#urlCount');
  const emptyState = $('#emptyState');
  const startBtn = $('#startBtn');
  const startWrapper = $('#startWrapper');
  const stopBtn = $('#stopBtn');
  const statusDot = $('#statusDot');
  const statusText = $('#statusText');
  const refreshFrame = $('#refreshFrame');
  const refreshInfo = $('#refreshInfo');
  const refreshUrlEl = $('#refreshUrl');
  const refreshCountEl = $('#refreshCount');
  const drawerToggle = $('#drawerToggle');
  const drawer = $('#drawer');
  const drawerOverlay = $('#drawerOverlay');
  const toast = $('#toast');

  // ---- Initialization ----
  function init() {
    loadUrls();
    renderUrlList();
    bindEvents();
    updateStatusUI();
  }

  // ---- Storage ----
  function loadUrls() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      urls = stored ? JSON.parse(stored) : [];
      const storedSel = localStorage.getItem(SELECTED_KEY);
      selectedId = storedSel || null;
      // Validate selectedId still exists
      if (selectedId && !urls.find((u) => u.id === selectedId)) {
        selectedId = null;
        localStorage.removeItem(SELECTED_KEY);
      }
    } catch {
      urls = [];
      selectedId = null;
    }
  }

  function saveUrls() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(urls));
    if (selectedId) {
      localStorage.setItem(SELECTED_KEY, selectedId);
    } else {
      localStorage.removeItem(SELECTED_KEY);
    }
  }

  // ---- URL Helpers ----
  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function normalizeUrl(raw) {
    let url = raw.trim();
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }
    return url;
  }

  function extractDomain(url) {
    try {
      return new URL(url).hostname.replace('www.', '');
    } catch {
      return url;
    }
  }

  function isValidUrl(str) {
    try {
      const u = new URL(str);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }

  // ---- Add URL ----
  function addUrl() {
    const raw = urlInput.value;
    const url = normalizeUrl(raw);

    if (!url) {
      showToast('Please enter a URL', 'error');
      urlInput.focus();
      return;
    }

    if (!isValidUrl(url)) {
      showToast('Invalid URL format', 'error');
      urlInput.focus();
      return;
    }

    // Check duplicates
    if (urls.some((u) => u.url === url)) {
      showToast('URL already saved', 'error');
      urlInput.value = '';
      urlInput.focus();
      return;
    }

    const entry = {
      id: generateId(),
      url: url,
      name: extractDomain(url),
      addedAt: Date.now(),
    };

    urls.push(entry);

    // Auto-select if first URL
    if (urls.length === 1) {
      selectedId = entry.id;
    }

    saveUrls();
    renderUrlList();
    urlInput.value = '';
    urlInput.focus();
    showToast('URL saved ✓', 'success');
  }

  // ---- Delete URL ----
  function deleteUrl(id) {
    // If deleting the running URL, stop first
    if (isRunning && selectedId === id) {
      stopRefresh();
    }

    urls = urls.filter((u) => u.id !== id);

    if (selectedId === id) {
      selectedId = urls.length > 0 ? urls[0].id : null;
    }

    saveUrls();
    renderUrlList();
    showToast('URL removed', 'success');
  }

  // ---- Select URL ----
  function selectUrl(id) {
    if (isRunning) {
      showToast('Stop refreshing first to change URL', 'error');
      return;
    }
    selectedId = id;
    saveUrls();
    renderUrlList();
  }

  // ---- Render URL List ----
  function renderUrlList() {
    if (urls.length === 0) {
      urlList.innerHTML = '';
      emptyState.style.display = 'block';
      urlCountEl.textContent = '0 links';
      return;
    }

    emptyState.style.display = 'none';
    urlCountEl.textContent = urls.length + (urls.length === 1 ? ' link' : ' links');

    urlList.innerHTML = urls
      .map(
        (u) => `
      <div class="url-card ${u.id === selectedId ? 'selected' : ''}" data-id="${u.id}">
        <div class="url-radio"></div>
        <div class="url-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <line x1="2" y1="12" x2="22" y2="12"/>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
        </div>
        <div class="url-info">
          <div class="url-name">${escapeHtml(u.name)}</div>
          <div class="url-text">${escapeHtml(u.url)}</div>
        </div>
        <button class="url-delete-btn" data-delete="${u.id}" title="Delete URL">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    `
      )
      .join('');

    // Bind card clicks
    urlList.querySelectorAll('.url-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.url-delete-btn')) return;
        selectUrl(card.dataset.id);
      });
    });

    // Bind delete buttons
    urlList.querySelectorAll('.url-delete-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteUrl(btn.dataset.delete);
      });
    });
  }

  // ---- Start Refresh ----
  function startRefresh() {
    if (isRunning) return;

    if (!selectedId) {
      showToast('Select a URL first', 'error');
      return;
    }

    const entry = urls.find((u) => u.id === selectedId);
    if (!entry) {
      showToast('Selected URL not found', 'error');
      return;
    }

    isRunning = true;
    refreshCount = 0;
    updateStatusUI();

    // Show refresh info
    refreshUrlEl.textContent = entry.name;
    refreshCountEl.textContent = '0';
    refreshInfo.classList.add('visible');

    // Activate button animation
    startWrapper.classList.add('active');
    startBtn.textContent = 'LIVE';

    // Initial load
    doRefresh(entry.url);

    // Set interval
    refreshTimer = setInterval(() => {
      doRefresh(entry.url);
    }, REFRESH_INTERVAL_MS);

    showToast('Refreshing: ' + entry.name, 'success');

    // Try to request notification permission for background indicator
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }

  // ---- Do Single Refresh ----
  function doRefresh(url) {
    try {
      // Reload iframe with cache-busting
      const cacheBuster = '?_cb=' + Date.now();
      const separator = url.includes('?') ? '&' : '?';
      refreshFrame.src = url + separator + '_cb=' + Date.now();
      refreshCount++;
      refreshCountEl.textContent = refreshCount;

      // Update page title to indicate activity
      document.title = `(${refreshCount}) Net Speed Up — Active`;
    } catch (err) {
      console.error('Refresh error:', err);
    }
  }

  // ---- Stop Refresh ----
  function stopRefresh() {
    if (!isRunning) return;

    isRunning = false;

    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }

    refreshFrame.src = 'about:blank';
    updateStatusUI();

    // Hide refresh info
    refreshInfo.classList.remove('visible');

    // Deactivate button animation
    startWrapper.classList.remove('active');
    startBtn.textContent = 'START';

    // Reset page title
    document.title = 'Net Speed Up — URL Manager';

    showToast('Refreshing stopped (' + refreshCount + ' refreshes)', 'success');
    refreshCount = 0;
  }

  // ---- Update Status UI ----
  function updateStatusUI() {
    if (isRunning) {
      statusDot.classList.add('active');
      statusText.textContent = 'Active';
    } else {
      statusDot.classList.remove('active');
      statusText.textContent = 'Idle';
    }
  }

  // ---- Drawer ----
  function openDrawer() {
    drawer.classList.add('open');
    drawerOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    drawer.classList.remove('open');
    drawerOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  // ---- Toast ----
  let toastTimeout = null;
  function showToast(message, type = '') {
    if (toastTimeout) clearTimeout(toastTimeout);
    toast.textContent = message;
    toast.className = 'toast' + (type ? ' ' + type : '');

    // Force reflow for re-trigger
    void toast.offsetWidth;
    toast.classList.add('show');

    toastTimeout = setTimeout(() => {
      toast.classList.remove('show');
    }, 2500);
  }

  // ---- Utility ----
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---- Event Bindings ----
  function bindEvents() {
    // Add URL
    addUrlBtn.addEventListener('click', addUrl);
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addUrl();
    });

    // Start / Stop
    startBtn.addEventListener('click', () => {
      if (isRunning) return;
      startRefresh();
    });

    stopBtn.addEventListener('click', stopRefresh);

    // Drawer
    drawerToggle.addEventListener('click', openDrawer);
    drawerOverlay.addEventListener('click', closeDrawer);

    // Close drawer on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });

    // Prevent losing state on page unload when running
    window.addEventListener('beforeunload', (e) => {
      if (isRunning) {
        e.preventDefault();
        e.returnValue = 'Refresher is still running. Are you sure you want to leave?';
      }
    });
  }

  // ---- Boot ----
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
