// Runs on every published game page (missing.website/<slug>/): click-to-play, fullscreen, reload.
(function () {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const src = stage.dataset.src;
  const launch = document.getElementById('launch');

  function start() {
    if (stage.querySelector('iframe')) return;
    const frame = document.createElement('iframe');
    frame.src = src;
    frame.title = document.title;
    frame.allow = 'autoplay; fullscreen; gamepad; clipboard-write';
    frame.setAttribute('allowfullscreen', '');
    frame.addEventListener('load', () => { try { frame.focus(); } catch (e) {} });
    if (launch) launch.remove();
    stage.append(frame);
  }

  if (launch) launch.addEventListener('click', start);
  if (stage.dataset.autoplay === 'true') start();

  const fs = document.getElementById('fullscreenBtn');
  if (fs) fs.addEventListener('click', () => {
    start();
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
    else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
  });

  const reload = document.getElementById('reloadBtn');
  if (reload) reload.addEventListener('click', () => {
    const f = stage.querySelector('iframe');
    if (f) f.src = src; else start();
  });
})();
