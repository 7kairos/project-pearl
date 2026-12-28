import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

function windowsProtect(data, operation) {
  // DPAPI binds saved credentials to the current Windows user. Data enters PowerShell over stdin.
  const script = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Write([Convert]::ToBase64String($result))`;
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      timeout: 15_000,
    });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0 || !output)
        reject(new Error("Windows could not protect or read the local ChatGPT connection."));
      else resolve(Buffer.from(output, "base64"));
    });
    child.stdin.end(data.toString("base64"));
  });
}

export function localPlanStore(directory) {
  const windows = process.platform === "win32";
  const path = join(directory, windows ? "credential.dpapi" : "credential.json");
  return {
    async load() {
      let data;
      try {
        data = await readFile(path);
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
      if (windows) data = await windowsProtect(data, "Unprotect");
      return JSON.parse(data.toString("utf8"));
    },
    async save(record) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const data = Buffer.from(JSON.stringify(record));
      const protectedData = windows ? await windowsProtect(data, "Protect") : data;
      const temporary = join(directory, `credential-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, protectedData, { mode: 0o600, flag: "wx" });
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  };
}
