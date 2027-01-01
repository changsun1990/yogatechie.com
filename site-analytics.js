// Google Analytics on the site's own pages (the pose library), under the same choice as the app: nothing loads
// until a visitor allows it, and the choice is shared with the app, so they're asked once. Counting the page
// someone lands on from a search keeps where they came from when they go on into the app.
// Mirrors web/src/lib/analytics.ts and web/src/components/analytics.tsx.
(function () {
  var CHOICE_KEY = "yogageek.analytics";
  var MEASUREMENT_ID = "G-LJRRK5FHCM";

  function choice() {
    try {
      return localStorage.getItem(CHOICE_KEY);
    } catch (e) {
      return null;
    }
  }

  function load() {
    var dataLayer = (window.dataLayer = window.dataLayer || []);
    // The tag reads each call's arguments object
    window.gtag = function () {
      dataLayer.push(arguments);
    };
    // For understanding the site, never for advertising
    gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    gtag("js", new Date());
    gtag("config", MEASUREMENT_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + MEASUREMENT_ID;
    document.head.appendChild(script);
  }

  function ask() {
    var notice = document.createElement("div");
    notice.className = "analytics-notice";
    notice.setAttribute("role", "dialog");
    notice.setAttribute("aria-labelledby", "analytics-notice-title");
    notice.innerHTML =
      '<p><strong id="analytics-notice-title">Help improve YogaGeek?</strong>' +
      "We'd like to use Google Analytics to see how the site is used. Nothing is collected unless you allow it. " +
      '<a href="/privacy.html#usage-data">Privacy Policy</a></p>' +
      '<div class="analytics-notice-actions">' +
      '<button class="btn btn-outline btn-tiny" data-choice="declined">No thanks</button>' +
      '<button class="btn btn-primary btn-tiny" data-choice="allowed">Allow</button></div>';
    notice.addEventListener("click", function (event) {
      var picked = event.target.getAttribute && event.target.getAttribute("data-choice");
      if (!picked) return;
      try {
        localStorage.setItem(CHOICE_KEY, picked);
      } catch (e) {
        // Without storage the notice simply asks again next visit
      }
      notice.remove();
      if (picked === "allowed") load();
    });
    document.body.appendChild(notice);
  }

  // An admin's or beta tester's browser, marked by the app once they've signed in, isn't counted
  function isTeam() {
    try {
      return localStorage.getItem("yogageek.team") === "true";
    } catch (e) {
      return false;
    }
  }

  if (isTeam()) return;
  var current = choice();
  if (current === "allowed") load();
  else if (current !== "declined") ask();
})();

// Which ad or tagged link brought a visitor, from the utm_ tags on the address they landed on and the click ID Google
// adds to its ad links, kept in this browser so a sign-up in the app is tied to it (ad sitelinks land on these pages).
// Needs no consent, like the app's. Mirrors rememberAdSource in web/src/lib/adSource.ts.
(function () {
  var params = new URLSearchParams(location.search);
  var gclid = (params.get("gclid") || "").trim();
  var clickId = /^[\w-]{10,200}$/.test(gclid) ? gclid : "";
  if (!params.get("utm_source") && !clickId) return;
  var stored = { landedAt: Date.now() };
  ["source", "medium", "campaign", "content", "term"].forEach(function (field) {
    var value = (params.get("utm_" + field) || "").trim();
    if (value) stored[field] = value.slice(0, 100);
  });
  if (clickId) {
    stored.gclid = clickId;
    // Sitelinks arrive with the click ID but no tags
    stored.source = stored.source || "google";
    stored.medium = stored.medium || "cpc";
  }
  try {
    localStorage.setItem("yogageek.adSource", JSON.stringify(stored));
  } catch (e) {
    // Without storage, a sign-up from this visit just isn't tied to the ad
  }
})();
