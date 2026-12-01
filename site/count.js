// Privacy-light visitor counter (GoatCounter). No cookies, no local storage, no fingerprinting.
// GoatCounter counts unique visitors from a short-lived, salted hash of IP + browser that it
// throws away, so no one can be followed across days or sites. Stats: https://<CODE>.goatcounter.com
(function () {
  var CODE = "linguinilocks";  // GoatCounter site code chosen at signup
  var h = location.hostname;
  // only count the live site: skip local builds, file:// previews, preview deployments and automated browsers
  if (h !== "linguinilocks.pages.dev" || navigator.webdriver) return;
  var q = {
    p: location.pathname.replace(/index\.html$/, "") || "/",
    r: document.referrer.indexOf(location.origin) === 0 ? "" : document.referrer,
    t: document.title,
    s: window.screen ? screen.width : "",
    rnd: Math.random().toString(36).slice(2, 7)
  };
  var url = "https://" + CODE + ".goatcounter.com/count?" +
    Object.keys(q).map(function (k) { return k + "=" + encodeURIComponent(q[k]); }).join("&");
  var img = new Image();
  img.src = url;
})();
