// Cloud sync for English reading progress via Firestore REST API (no SDK).
// Mirrors the GEPT practice sync pattern. Document: syncStates/{syncId}
// with fields exactly:
//   version (integerValue), updatedAt (integerValue, ms epoch),
//   stateJson (stringValue)
// stateJson shape: { version: 1, progress: { <progressKey>: { value, updatedAt } } }
//   value = completed round index (0-based); -1 = cleared / not started
//   (a tombstone, so a parent clear propagates instead of being resurrected
//   by another device's older progress).
// Merge is per progress key, latest updatedAt wins.
// Progress keys match /CompletedRoundV\d+$/ so future articles sync
// automatically with no code change.
// Sync code comes from URL fragment #sync=<code>, then is remembered in
// localStorage. The code is never hardcoded in site files.
// Reading never blocks on the network: localStorage stays the working copy.
(function () {
  'use strict';
  var CODE_KEY = 'englishReadingSyncCode';
  var META_KEY = 'englishReadingSyncMeta';
  var PROGRESS_RE = /CompletedRoundV\d+$/;
  var config = window.ENGLISH_READING_SYNC_CONFIG || {};
  var debounceHandle = null;
  var pendingPush = false;
  var uploading = false;
  var applyingRemote = false;
  var interacted = false;

  var rawSet = Storage.prototype.setItem;
  var rawRemove = Storage.prototype.removeItem;
  var rawGet = Storage.prototype.getItem;

  function lsGet(key) { try { return rawGet.call(localStorage, key); } catch (e) { return null; } }
  function lsSet(key, val) { try { rawSet.call(localStorage, key, val); } catch (e) { /* ignore */ } }
  function lsRemove(key) { try { rawRemove.call(localStorage, key); } catch (e) { /* ignore */ } }

  function isProgressKey(key) { return typeof key === 'string' && PROGRESS_RE.test(key); }

  function getCode() {
    var m = /[#&]sync=([^&]+)/.exec(window.location.hash || '');
    if (m) {
      var code = decodeURIComponent(m[1]);
      lsSet(CODE_KEY, code);
      return code;
    }
    return lsGet(CODE_KEY) || '';
  }
  function configured() { return !!(config.projectId && config.apiKey); }
  function enabled() { return configured() && !!getCode(); }

  function setStatus(text) {
    ['sync-status', 'parent-sync-status'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = text;
    });
  }
  function idleStatus() {
    if (!configured()) setStatus('雲端同步尚未設定（僅本機紀錄）');
    else if (!getCode()) setStatus('尚未設定同步碼（僅本機紀錄）');
    else setStatus('已同步');
  }

  // ---- local meta: per-key { value, updatedAt } ----
  function loadMeta() {
    var meta = { progress: {} };
    try {
      var parsed = JSON.parse(lsGet(META_KEY) || 'null');
      if (parsed && parsed.progress) meta.progress = parsed.progress;
    } catch (e) { /* corrupted meta: rebuild from progress keys below */ }
    // Seed any progress key that has no timestamp yet (pre-sync progress, or
    // a future article's key). updatedAt 0 = unknown age: it uploads on first
    // sync (cloud doc missing / key missing in cloud) but loses to any
    // timestamped cloud entry, so an old device cannot resurrect progress
    // a parent already cleared.
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (isProgressKey(key) && !meta.progress[key]) {
          var v = parseInt(lsGet(key), 10);
          if (isFinite(v)) meta.progress[key] = { value: v, updatedAt: 0 };
        }
      }
    } catch (e) { /* ignore */ }
    return meta;
  }
  function saveMeta(meta) { lsSet(META_KEY, JSON.stringify(meta)); }

  function stamp(key, value) {
    var meta = loadMeta();
    meta.progress[key] = { value: value, updatedAt: Date.now() };
    saveMeta(meta);
    schedulePush();
  }

  // ---- pure merge: per key, latest updatedAt wins (cloud wins ties) ----
  function mergeProgress(local, cloud) {
    var merged = {};
    var keys = {};
    Object.keys(local || {}).forEach(function (k) { keys[k] = true; });
    Object.keys(cloud || {}).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var l = (local || {})[k];
      var c = (cloud || {})[k];
      if (l && c) merged[k] = (c.updatedAt >= l.updatedAt) ? c : l;
      else merged[k] = l || c;
    });
    return merged;
  }

  function docUrl() {
    return 'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(config.projectId) +
      '/databases/(default)/documents/syncStates/' +
      encodeURIComponent(getCode()) +
      '?key=' + encodeURIComponent(config.apiKey);
  }

  function currentState() {
    return { version: 1, progress: loadMeta().progress };
  }

  function upload() {
    if (!enabled()) { idleStatus(); return Promise.resolve(false); }
    var state = currentState();
    var stateJson = JSON.stringify(state);
    if (stateJson.length > 900 * 1024) { setStatus('紀錄太大，無法同步'); return Promise.resolve(false); }
    var body = {
      fields: {
        version: { integerValue: '1' },
        updatedAt: { integerValue: String(Date.now()) },
        stateJson: { stringValue: stateJson }
      }
    };
    var url = docUrl() +
      '&updateMask.fieldPaths=version' +
      '&updateMask.fieldPaths=updatedAt' +
      '&updateMask.fieldPaths=stateJson';
    uploading = true;
    pendingPush = false;
    setStatus('同步中…');
    return fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true
    }).then(function (res) {
      uploading = false;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      setStatus('已同步');
      if (pendingPush) schedulePush();
      return true;
    }).catch(function () {
      uploading = false;
      pendingPush = true; // retry on reconnect / next change / next load
      setStatus('離線，稍後自動同步');
      return false;
    });
  }

  function schedulePush() {
    if (!enabled()) { idleStatus(); return; }
    pendingPush = true;
    if (debounceHandle) clearTimeout(debounceHandle);
    debounceHandle = setTimeout(function () {
      if (pendingPush && !uploading) upload();
    }, 1200);
  }

  function flushPush() {
    if (pendingPush && enabled() && !uploading) upload();
  }

  // Apply merged progress to localStorage; returns true if anything changed.
  function applyProgress(progress) {
    var changed = false;
    applyingRemote = true;
    try {
      Object.keys(progress).forEach(function (key) {
        var entry = progress[key];
        var cur = lsGet(key);
        if (entry.value < 0) {
          if (cur !== null) { lsRemove(key); changed = true; }
        } else if (cur !== String(entry.value)) {
          lsSet(key, String(entry.value));
          changed = true;
        }
      });
    } finally {
      applyingRemote = false;
    }
    saveMeta({ progress: progress });
    return changed;
  }

  function pull() {
    if (!enabled()) { idleStatus(); return Promise.resolve(false); }
    setStatus('同步中…');
    return fetch(docUrl()).then(function (res) {
      if (res.status === 404) {
        // First sync ever: upload this device's current progress as-is.
        return upload();
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json().then(function (doc) {
        var fields = (doc && doc.fields) || {};
        var cloudProgress = {};
        if (fields.stateJson && fields.stateJson.stringValue) {
          try {
            var parsed = JSON.parse(fields.stateJson.stringValue);
            if (parsed && parsed.progress) cloudProgress = parsed.progress;
          } catch (e) { /* malformed cloud state: treat as empty */ }
        }
        var localProgress = loadMeta().progress;
        var merged = mergeProgress(localProgress, cloudProgress);
        var changed = applyProgress(merged);
        setStatus('已同步');
        if (changed) onRemoteChange(merged);
        if (JSON.stringify(merged) !== JSON.stringify(cloudProgress)) {
          return upload(); // local had newer entries the cloud lacks
        }
        return true;
      });
    }).catch(function () {
      setStatus('離線，稍後自動同步');
      return false;
    });
  }

  function onRemoteChange(merged) {
    try {
      window.dispatchEvent(new CustomEvent('english-reading-sync'));
    } catch (e) { /* older browsers: homepage re-render is best-effort */ }
    // Article pages read progress once at load. If cloud merge changed it
    // before the child touches anything, reload once so the page starts
    // from the synced progress. Guarded by signature against reload loops,
    // and never after interaction (don't yank a session in progress).
    var isArticle = /\/articles\//.test(window.location.pathname || '');
    if (isArticle && !interacted) {
      var sig = JSON.stringify(merged);
      var guardKey = 'englishReadingSyncReloaded';
      var prev = null;
      try { prev = sessionStorage.getItem(guardKey); } catch (e) { /* ignore */ }
      if (prev !== sig) {
        try { sessionStorage.setItem(guardKey, sig); } catch (e) { /* ignore */ }
        window.location.reload();
      }
    }
  }

  // ---- intercept progress writes (completion, 家長測試 select, reset) ----
  Storage.prototype.setItem = function (key, value) {
    rawSet.call(this, key, value);
    if (!applyingRemote && this === localStorage && isProgressKey(key)) {
      var v = parseInt(value, 10);
      if (isFinite(v)) stamp(key, v);
    }
  };
  Storage.prototype.removeItem = function (key) {
    rawRemove.call(this, key);
    if (!applyingRemote && this === localStorage && isProgressKey(key)) {
      stamp(key, -1); // tombstone: clear propagates to other devices
    }
  };

  // Parent clear: tombstone selected lessons locally + push to cloud.
  function clearProgress(keys) {
    var meta = loadMeta();
    var now = Date.now();
    (keys || []).forEach(function (key) {
      if (!isProgressKey(key)) return;
      lsRemove(key);
      meta.progress[key] = { value: -1, updatedAt: now };
    });
    saveMeta(meta);
    schedulePush();
    try { window.dispatchEvent(new CustomEvent('english-reading-sync')); } catch (e) { /* ignore */ }
  }

  window.addEventListener('online', flushPush);
  window.addEventListener('pagehide', flushPush);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushPush();
  });
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
    window.addEventListener(evt, function () { interacted = true; }, { once: true, passive: true });
  });
  document.addEventListener('DOMContentLoaded', idleStatus);

  window.EnglishReadingSync = {
    enabled: enabled,
    clearProgress: clearProgress,
    getProgress: function () { return loadMeta().progress; },
    refreshStatus: idleStatus,
    pull: pull,
    // exposed for tests
    _mergeProgress: mergeProgress,
    _isProgressKey: isProgressKey,
    _upload: upload
  };

  idleStatus();
  pull();
})();
