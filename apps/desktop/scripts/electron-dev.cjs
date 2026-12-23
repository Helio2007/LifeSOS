const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
  });
}

function npxBin() {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

function run(command, args, extra = {}) {
  return spawn(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32",
    ...extra,
  });
}

async function main() {
  let vite = null;
  if (!(await portOpen(5173))) {
    vite = run(npxBin(), ["vite", "--host", "127.0.0.1", "--port", "5173"]);
  }
  const wait = run(npxBin(), ["wait-on", "http://127.0.0.1:5173"]);
  await new Promise((resolve, reject) => {
    wait.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`wait-on ${code}`))));
  });
  const electron = run(npxBin(), ["electron", "electron/main.cjs"]);
  const stop = () => {
    electron.kill("SIGTERM");
    vite?.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  electron.on("exit", (code) => {
    vite?.kill("SIGTERM");
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
