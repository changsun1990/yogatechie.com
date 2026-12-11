/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** reCAPTCHA Enterprise key that App Check uses on the site */
  readonly VITE_RECAPTCHA_SITE_KEY?: string;
  /** App Check debug token registered in the Firebase console, for local development only */
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
}
