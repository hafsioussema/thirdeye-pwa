import { getCurrentUser } from "@/lib/auth/server";
import { localeFor } from "./locale";

/** `generateMetadata` for a tab title in the reader's language: English for the Project Manager and their promoters. */
export const titleIn = (fr: string, en: string) => async () => {
  const user = await getCurrentUser();
  return { title: user && localeFor(user.role) === "en" ? en : fr };
};
