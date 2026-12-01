(() => {
  const notice = document.getElementById('prediction-status');
  if (!notice) return;
  let pending = false;
  async function refreshStatus() {
    if (document.hidden || pending) return;
    pending = true;
    try {
      const response = await fetch('/data/prediction-status.json', { cache: 'no-store' });
      if (!response.ok) return;
      const status = await response.json();
      if (typeof status.paused === 'boolean') notice.hidden = !status.paused;
    } catch {
      // Keep the last known state when offline or during a deployment.
    } finally {
      pending = false;
    }
  }
  refreshStatus();
  setInterval(refreshStatus, 60000);
  document.addEventListener('visibilitychange', refreshStatus);
})();
