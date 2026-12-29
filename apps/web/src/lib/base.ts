/** Where the system lives: empty at an address of its own, or /bms when it shares the website's. Links inside the app do not need it; files, the API and full addresses do. */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
/** A full address that can be shared, printed or scanned. */
export const full = (path: string) => location.origin + BASE + path;
