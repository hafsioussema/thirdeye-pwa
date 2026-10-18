import { getRequestConfig } from "next-intl/server";

// French by default, no URL prefix, so every page stays prerenderable.
// An explicit locale is honoured when a caller passes one (`getTranslations({ locale: "en" })`): the Project Manager
// area is English (see src/i18n/locale.ts). Every other screen keeps calling without a locale and stays French.
// ponytail: when Arabic arrives, add locales + routing (or a cookie) here and set `dir` from the locale in app/layout.tsx.
export default getRequestConfig(async ({ locale }) => {
  const resolved = locale === "en" ? "en" : "fr";
  return {
    locale: resolved,
    messages: (await import(`../../messages/${resolved}.json`)).default,
  };
});
