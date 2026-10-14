import { getRequestConfig } from "next-intl/server";

// French only for now, no URL prefix, so every page stays prerenderable.
// ponytail: when Arabic arrives, add locales + routing (or a cookie) here and set `dir` from the locale in app/layout.tsx.
export default getRequestConfig(async () => ({
  locale: "fr",
  messages: (await import("../../messages/fr.json")).default,
}));
