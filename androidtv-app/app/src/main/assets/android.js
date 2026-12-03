// Google TV adapter. It lets app.js (the same file as the LG app) run unchanged.
// Loaded before app.js.

// 1. Video: app.js drives a <video> element. Here #video forwards to the native player.
(function () {
  var video = document.getElementById('video');
  video.pause = function () {};
  video.play = function () {};
  video.load = function () {
    var source = video.querySelector('source');
    video.error = null;
    if (source) Android.play(source.src); else Android.stop();
  };
})();

// Called by the native player.
function btvPlaying() { document.getElementById('video').dispatchEvent(new Event('playing')); }
function btvError(text) {
  var video = document.getElementById('video');
  video.error = { code: text };
  video.dispatchEvent(new Event('error'));
}

// 2. Picture size: full screen, or the small window on Home and Guide.
new MutationObserver(function () { Android.windowed(document.body.className === 'windowed'); })
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });

// 3. Remote: native code sends keys here using the same numbers as the LG remote.
function btvKey(code) {
  (document.activeElement || document.body).dispatchEvent(
    new KeyboardEvent('keydown', { keyCode: code, bubbles: true, cancelable: true }));
}

// 4. On-screen keyboard for Search.
document.addEventListener('focusin', function (e) { if (e.target.tagName === 'INPUT') Android.keyboard(true); });
document.addEventListener('focusout', function (e) { if (e.target.tagName === 'INPUT') Android.keyboard(false); });

// 5. Opening Philo: stands in for the LG launch service.
window.PalmServiceBridge = function () {
  var self = this;
  this.call = function () {
    var error = Android.openPhilo();
    if (self.onservicecallback) self.onservicecallback(JSON.stringify({ returnValue: !error, errorText: error }));
  };
};

// 6. Leaving and returning to the app (frees the tuner while away).
var btvHidden = false;
Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return btvHidden; } });
document.addEventListener('visibilitychange', function (e) { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
function btvVisible(visible) {
  if (btvHidden === !visible) return;
  btvHidden = !visible;
  document.dispatchEvent(new Event('visibilitychange'));
}
window.close = function () { Android.exit(); };
