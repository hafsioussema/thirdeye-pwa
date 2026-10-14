// Single place for the app identity used by the PWA manifest, <meta theme-color> and icons.
// Colors are PLACEHOLDERS (direction A "Pétrole et corail") until docs/design/01-direction.md is final;
// then update them here and re-run `npm run icons`.
export const brand = {
  name: "ThirdEye",
  shortName: "ThirdEye",
  description: "Plateforme B2B qui relie grandes surfaces, marques et équipes terrain.",
  lang: "fr",
  themeColor: { light: "#F4F7F6", dark: "#0C1211" },
  backgroundColor: "#F4F7F6",
  // icon artwork (scripts/design/make-icons.mjs)
  iconBackground: "#0F6B63",
  iconAlmond: "#F4F7F6",
  iconIris: "#FF6B4A",
  iconPupil: "#10211F",
} as const;
