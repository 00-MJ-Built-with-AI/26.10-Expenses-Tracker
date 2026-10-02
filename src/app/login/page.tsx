import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

export default function LoginPage() {
  return <AuthForm mode="signin" googleEnabled={isGoogleEnabled} />;
}
