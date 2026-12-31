// Structural equivalents checked against the private T3 contracts during generation.
type Id<Key extends string> = string & { readonly "~effect/Brand": { readonly [K in Key]: Key } };
export type ThreadId = Id<"ThreadId">;
export type ScopedThreadRef = {
  readonly environmentId: Id<"EnvironmentId">;
  readonly threadId: ThreadId;
};
export type QrCodeLevel = "L" | "M" | "Q" | "H";
