import { lazy, Suspense } from "react";
import { closeInstaller, useInstall } from "./frontendInstall";

const FrontendUpdateDialog = lazy(() => import("./FrontendUpdateDialog"));

export function FrontendInstallerPrompt() {
  const prompt = useInstall((s) => s.prompt);
  return (
    prompt && (
      <Suspense fallback={null}>
        <FrontendUpdateDialog {...prompt} close={closeInstaller} />
      </Suspense>
    )
  );
}
