export const versionPattern = /^0\.0\.0-(\d{8})\.(\d{1,15})$/;
export function versionKey(version: string) {
  const parts = versionPattern.exec(version);
  if (!parts?.[1] || !parts[2]) throw Error("Unrecognized frontend version.");
  return parts[1] + parts[2].padStart(15, "0");
}

export function compatibilityError(minimum: string, current: string | undefined) {
  if (!current || !versionPattern.test(current))
    return "Cannot verify the frontend release. Set VITE_PLUGINS_RELEASE for local builds or install a released frontend.";
  if (versionKey(current) < versionKey(minimum))
    return `Requires frontend ${minimum} or newer. You have ${current}. Update the frontend in Settings → About.`;
  return undefined;
}
