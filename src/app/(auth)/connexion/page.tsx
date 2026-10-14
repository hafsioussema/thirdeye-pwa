import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = { title: "Se connecter" };

export default function Page() {
  // useSearchParams needs a Suspense boundary under Cache Components.
  return <Suspense fallback={null}><LoginForm /></Suspense>;
}
