import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";

export function dockerExecutable() {
  const candidates =
    process.platform === "win32"
      ? [
          "C:/Program Files/Docker/Docker/resources/bin/docker.exe",
          join(
            homedir(),
            "AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe",
          ),
        ]
      : [
          "/usr/bin/docker",
          "/usr/local/bin/docker",
          "/Applications/Docker.app/Contents/Resources/bin/docker",
          "/snap/bin/docker",
        ];
  const executable = candidates.find(existsSync);
  if (!executable)
    throw new Error("Docker CLI missing from standard installation paths.");
  return executable;
}
