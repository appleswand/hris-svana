import english from './locales/en.json'
export const currentLanguage = () =>
  localStorage.getItem('svana_language') === 'en' ? 'en' : 'id'
export function translate(label: string) {
  return currentLanguage() === 'en'
    ? ((english as Record<string, string>)[label] ?? label)
    : label.replaceAll('&amp;', '&')
}
