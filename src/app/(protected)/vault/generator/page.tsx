import type { Metadata } from "next";

import { PasswordGenerator } from "@/components/vault/password-generator";

export const metadata: Metadata = { title: "Generator" };

export default function GeneratorPage() {
  return <PasswordGenerator />;
}
