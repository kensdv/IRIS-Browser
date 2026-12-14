/**
 * Country / timezone choices offered when a Quick Profile is created.
 *
 * The fingerprint has to agree with the exit IP: a profile whose navigator
 * says "Europe/London" but whose proxy is in New York is one of the first
 * things an analyzer flags. Asking the user for the country and timezone up
 * front keeps the generated fingerprint coherent with where the traffic
 * actually leaves.
 */
export interface CountryOption {
  code: string;
  name: string;
  /** Primary timezone for the country. */
  timezone: string;
  /** Primary UI locale, e.g. "en-US". */
  locale: string;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  { code: "US", name: "United States", timezone: "America/New_York", locale: "en-US" },
  { code: "CA", name: "Canada", timezone: "America/Toronto", locale: "en-CA" },
  { code: "GB", name: "United Kingdom", timezone: "Europe/London", locale: "en-GB" },
  { code: "IE", name: "Ireland", timezone: "Europe/Dublin", locale: "en-IE" },
  { code: "DE", name: "Germany", timezone: "Europe/Berlin", locale: "de-DE" },
  { code: "FR", name: "France", timezone: "Europe/Paris", locale: "fr-FR" },
  { code: "ES", name: "Spain", timezone: "Europe/Madrid", locale: "es-ES" },
  { code: "IT", name: "Italy", timezone: "Europe/Rome", locale: "it-IT" },
  { code: "NL", name: "Netherlands", timezone: "Europe/Amsterdam", locale: "nl-NL" },
  { code: "BE", name: "Belgium", timezone: "Europe/Brussels", locale: "nl-BE" },
  { code: "CH", name: "Switzerland", timezone: "Europe/Zurich", locale: "de-CH" },
  { code: "AT", name: "Austria", timezone: "Europe/Vienna", locale: "de-AT" },
  { code: "SE", name: "Sweden", timezone: "Europe/Stockholm", locale: "sv-SE" },
  { code: "NO", name: "Norway", timezone: "Europe/Oslo", locale: "nb-NO" },
  { code: "DK", name: "Denmark", timezone: "Europe/Copenhagen", locale: "da-DK" },
  { code: "FI", name: "Finland", timezone: "Europe/Helsinki", locale: "fi-FI" },
  { code: "PL", name: "Poland", timezone: "Europe/Warsaw", locale: "pl-PL" },
  { code: "PT", name: "Portugal", timezone: "Europe/Lisbon", locale: "pt-PT" },
  { code: "GR", name: "Greece", timezone: "Europe/Athens", locale: "el-GR" },
  { code: "TR", name: "Türkiye", timezone: "Europe/Istanbul", locale: "tr-TR" },
  { code: "RU", name: "Russia", timezone: "Europe/Moscow", locale: "ru-RU" },
  { code: "UA", name: "Ukraine", timezone: "Europe/Kyiv", locale: "uk-UA" },
  { code: "AE", name: "United Arab Emirates", timezone: "Asia/Dubai", locale: "en-AE" },
  { code: "SA", name: "Saudi Arabia", timezone: "Asia/Riyadh", locale: "ar-SA" },
  { code: "IN", name: "India", timezone: "Asia/Kolkata", locale: "en-IN" },
  { code: "SG", name: "Singapore", timezone: "Asia/Singapore", locale: "en-SG" },
  { code: "JP", name: "Japan", timezone: "Asia/Tokyo", locale: "ja-JP" },
  { code: "KR", name: "South Korea", timezone: "Asia/Seoul", locale: "ko-KR" },
  { code: "CN", name: "China", timezone: "Asia/Shanghai", locale: "zh-CN" },
  { code: "HK", name: "Hong Kong", timezone: "Asia/Hong_Kong", locale: "zh-HK" },
  { code: "TW", name: "Taiwan", timezone: "Asia/Taipei", locale: "zh-TW" },
  { code: "PH", name: "Philippines", timezone: "Asia/Manila", locale: "en-PH" },
  { code: "ID", name: "Indonesia", timezone: "Asia/Jakarta", locale: "id-ID" },
  { code: "MY", name: "Malaysia", timezone: "Asia/Kuala_Lumpur", locale: "ms-MY" },
  { code: "TH", name: "Thailand", timezone: "Asia/Bangkok", locale: "th-TH" },
  { code: "VN", name: "Vietnam", timezone: "Asia/Ho_Chi_Minh", locale: "vi-VN" },
  { code: "AU", name: "Australia", timezone: "Australia/Sydney", locale: "en-AU" },
  { code: "NZ", name: "New Zealand", timezone: "Pacific/Auckland", locale: "en-NZ" },
  { code: "BR", name: "Brazil", timezone: "America/Sao_Paulo", locale: "pt-BR" },
  { code: "AR", name: "Argentina", timezone: "America/Argentina/Buenos_Aires", locale: "es-AR" },
  { code: "MX", name: "Mexico", timezone: "America/Mexico_City", locale: "es-MX" },
  { code: "CL", name: "Chile", timezone: "America/Santiago", locale: "es-CL" },
  { code: "CO", name: "Colombia", timezone: "America/Bogota", locale: "es-CO" },
  { code: "ZA", name: "South Africa", timezone: "Africa/Johannesburg", locale: "en-ZA" },
  { code: "NG", name: "Nigeria", timezone: "Africa/Lagos", locale: "en-NG" },
  { code: "KE", name: "Kenya", timezone: "Africa/Nairobi", locale: "en-KE" },
  { code: "EG", name: "Egypt", timezone: "Africa/Cairo", locale: "ar-EG" },
  { code: "IL", name: "Israel", timezone: "Asia/Jerusalem", locale: "he-IL" }
];

export function findCountry(code: string | undefined): CountryOption | undefined {
  if (!code) return undefined;
  return COUNTRY_OPTIONS.find((country) => country.code === code);
}
