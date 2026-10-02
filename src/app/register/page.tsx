import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

export default function RegisterPage() {
  return <AuthForm mode="signup" googleEnabled={isGoogleEnabled} />;
}
