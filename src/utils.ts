import * as fs from "node:fs";
import * as path from "node:path";

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function readJsonFile<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

export function writeJsonFile(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

export function writeTextFile(filePath: string, value: string): void {
  fs.writeFileSync(filePath, value, "utf8");
}

export function fileExists(filePath: string): boolean {
  return fs.existsSync(filePath);
}

export function isDirectory(filePath: string): boolean {
  return fileExists(filePath) && fs.statSync(filePath).isDirectory();
}

export function listDirectoryEntries(dirPath: string): string[] {
  if (!isDirectory(dirPath)) {
    return [];
  }

  return fs.readdirSync(dirPath).sort();
}

export function copyFileOrDirectory(sourcePath: string, targetPath: string): void {
  if (fs.statSync(sourcePath).isDirectory()) {
    ensureDir(targetPath);

    for (const entry of fs.readdirSync(sourcePath)) {
      copyFileOrDirectory(path.join(sourcePath, entry), path.join(targetPath, entry));
    }

    return;
  }

  ensureDir(path.dirname(targetPath));
  fs.copyFileSync(sourcePath, targetPath);
}

export function removeFileOrDirectory(targetPath: string): void {
  if (!fileExists(targetPath)) {
    return;
  }

  fs.rmSync(targetPath, { recursive: true, force: true });
}

export function readTextIfExists(filePath: string): string | null {
  return fileExists(filePath) ? fs.readFileSync(filePath, "utf8") : null;
}

export function sanitizeName(input: string): string {
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "plugin";
}

export function titleFromKebab(input: string): string {
  return input
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function uniqueName(base: string, existing: Set<string>): string {
  let candidate = base;
  let index = 2;

  while (existing.has(candidate)) {
    candidate = `${base}-${index}`;
    index += 1;
  }

  existing.add(candidate);
  return candidate;
}

export function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}
