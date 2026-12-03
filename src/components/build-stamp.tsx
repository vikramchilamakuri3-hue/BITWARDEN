/**
 * Visible build identity.
 *
 * Two questions come up constantly when a deploy misbehaves: "is the code I
 * pushed actually live?" and "which commit is this?". Reading it off the page
 * beats digging through dashboards.
 */
export function BuildStamp({ className = "" }: { className?: string }) {
  const commit = process.env.NEXT_PUBLIC_BUILD_COMMIT ?? "local";
  const branch = process.env.NEXT_PUBLIC_BUILD_BRANCH ?? "local";

  return (
    <p
      className={`text-center text-[11px] text-muted-foreground/70 ${className}`}
      title="Deployment identifier — compare with the latest commit on the branch"
    >
      Aegis Vault v1.1.0 · build {commit}
      {branch !== "local" ? ` · ${branch}` : ""}
    </p>
  );
}
