import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getStorage } from "firebase/storage";
import { firebaseConfig } from "./firebaseConfig";

export const app = initializeApp(firebaseConfig);

// Firestore and the Cloud Functions only answer requests that carry an App Check token, which proves they
// come from YogaGeek. On the site that's reCAPTCHA Enterprise; during local development it can be a debug
// token registered in the Firebase console
const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
if (import.meta.env.DEV && debugToken) {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
}
const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
if (siteKey || (import.meta.env.DEV && debugToken)) {
  // With a debug token the provider isn't used, but App Check still needs one
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey ?? "debug"), isTokenAutoRefreshEnabled: true });
} else {
  console.warn("[YogaGeek] No reCAPTCHA site key is set, so Firestore and the Cloud Functions will refuse requests");
}

export const auth = getAuth(app);
// Kept on the device between visits, so the pose library and sequences open without waiting
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const functions = getFunctions(app, "us-central1");
export const storage = getStorage(app);
