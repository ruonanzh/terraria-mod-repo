export function readProject(manifest: string): Promise<{ file: string; target: string }>;
export function publish(context: Awaited<ReturnType<typeof readProject>>, bytes?: Uint8Array): Promise<void>;
