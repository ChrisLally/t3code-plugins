// Discovery is read-only. Only a save challenges the served checkout with a new nonce.
export async function matchCheckout<T extends string>(
  installation: string,
  ids: readonly T[],
  read: (id: T) => Promise<string>,
) {
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const proof = JSON.parse(await read(id));
      return proof?.installation === installation ? id : undefined;
    }),
  );
  const matches = results.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
  if (matches.length > 1)
    throw Error(
      "Multiple environments match this checkout. Connect only the one serving the frontend to edit files.",
    );
  const match = matches[0];
  if (!match)
    throw Error(
      "Source is read-only. Connect the environment serving this frontend and check file access.",
    );
  return match;
}
