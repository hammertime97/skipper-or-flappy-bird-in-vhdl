/** Public links and contact, set when the app is built. A row in the app only shows when its link is set. */
export const PRIVACY_URL = (process.env.EXPO_PUBLIC_PRIVACY_URL ?? '').trim();
/** Apple's standard licence agreement covers subscriptions unless you publish your own terms. */
export const TERMS_URL = (process.env.EXPO_PUBLIC_TERMS_URL ?? '').trim();
export const SUPPORT_EMAIL = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim();
/** The app's page in Google Play or the App Store. */
export const STORE_URL = (process.env.EXPO_PUBLIC_STORE_URL ?? '').trim();
/** What "Tell another seller" shares. */
export const SHARE_URL = (process.env.EXPO_PUBLIC_SHARE_URL ?? '').trim() || STORE_URL;
