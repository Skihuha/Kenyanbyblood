/** The same words a donor message may never use (see the database rule no_clinical_terms). */
export const NEVER_SAY = /\b(hiv|aids|ukimwi|vvu|hep(atitis)?|homa ya ini|hbsag|hcv|syphilis|kaswende|malaria|reactive)\b/i;
export type MkenyaLang = 'en' | 'sheng';
