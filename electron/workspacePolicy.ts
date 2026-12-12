import fs from "node:fs";
import path from "node:path";

export function canonicalWorkspace(dir: string): string {
  if (typeof dir !== "string" || !path.isAbsolute(dir)) throw new Error("Select a workspace folder first");
  const real = fs.realpathSync(dir);
  if (!fs.statSync(real).isDirectory()) throw new Error("Workspace must be a directory");
  return real;
}

export function relativeWithin(root: string, candidate: string): string {
  const rel = path.relative(root, candidate);
  if (path.isAbsolute(rel) || rel.split(path.sep)[0] === "..") {
    throw new Error("Path escapes the selected directory");
  }
  return rel;
}

export function lstatIfPresent(file: string): fs.Stats | undefined {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

// Check each existing component, including the parent of a not-yet-created file.
// Mutation callers deliberately reject symlinks even when they target the same root.
export function containedPath(root: string, candidate: string, opts: {
  type: "file" | "directory";
  allowMissing?: boolean;
  allowSymlinks?: boolean;
}): string {
  const absRoot = path.resolve(root);
  if (canonicalWorkspace(absRoot) !== absRoot) throw new Error("Workspace root changed");
  const relative = relativeWithin(absRoot, path.resolve(absRoot, candidate));
  if (!relative && opts.type !== "directory") throw new Error("Expected a regular file");
  const segments = relative ? relative.split(path.sep) : [];
  let current = absRoot;
  for (const [i, segment] of segments.entries()) {
    const next = path.join(current, segment);
    const info = lstatIfPresent(next);
    if (!info) {
      if (!opts.allowMissing) throw new Error("Path does not exist");
      return path.join(current, ...segments.slice(i));
    }
    if (info.isSymbolicLink() && !opts.allowSymlinks) throw new Error("Symbolic links are not allowed here");
    current = fs.realpathSync(next);
    relativeWithin(absRoot, current);
    const st = info.isSymbolicLink() ? fs.statSync(current) : info;
    if (i < segments.length - 1 || opts.type === "directory") {
      if (!st.isDirectory()) throw new Error("Expected a directory");
    } else if (!st.isFile()) {
      throw new Error("Expected a regular file");
    }
  }
  return current;
}

export function openContainedFile(root: string, candidate: string): number {
  const real = containedPath(root, candidate, { type: "file", allowSymlinks: true });
  const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error("Expected a regular file");
    const checked = fs.statSync(containedPath(root, real, { type: "file" }));
    if (checked.dev !== st.dev || checked.ino !== st.ino) throw new Error("File changed while opening");
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}
