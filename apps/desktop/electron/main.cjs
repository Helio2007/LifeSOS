const { app, BrowserWindow, ipcMain, shell, Menu } = require("electron");
const fs = require("fs");
const path = require("path");

const DEFAULTS = {
  apiBase: "http://127.0.0.1:8080",
  kiosk: false,
  fullscreen: false,
  width: 1440,
  height: 900,
};

function configPaths() {
  const exeDir = path.dirname(app.getPath("exe"));
  return [
    path.join(exeDir, "lifesos.json"),
    path.join(app.getPath("userData"), "lifesos.json"),
    path.join(process.resourcesPath || __dirname, "lifesos.json"),
    path.join(__dirname, "lifesos.json"),
  ];
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function loadConfig() {
  const flags = {
    kiosk: process.argv.includes("--kiosk"),
    fullscreen: process.argv.includes("--fullscreen"),
  };
  let file = {};
  let used = null;
  for (const candidate of configPaths()) {
    if (fs.existsSync(candidate)) {
      file = readJson(candidate) || {};
      used = candidate;
      break;
    }
  }
  const userData = path.join(app.getPath("userData"), "lifesos.json");
  if (!used || used === path.join(process.resourcesPath || __dirname, "lifesos.json") || used === path.join(__dirname, "lifesos.json")) {
    try {
      if (!fs.existsSync(userData)) {
        fs.mkdirSync(path.dirname(userData), { recursive: true });
        fs.writeFileSync(userData, JSON.stringify({ ...DEFAULTS, ...file }, null, 2));
      }
    } catch {
      /* packaged folder may be read-only */
    }
  }
  const cfg = { ...DEFAULTS, ...file };
  if (flags.kiosk) cfg.kiosk = true;
  if (flags.fullscreen) cfg.fullscreen = true;
  cfg.apiBase = String(cfg.apiBase || DEFAULTS.apiBase).replace(/\/$/, "");
  cfg._file = used;
  return cfg;
}

let config = DEFAULTS;

ipcMain.on("lifesos:config", (event) => {
  event.returnValue = config;
});

function iconPath() {
  const ico = path.join(__dirname, "icon.ico");
  const png = path.join(__dirname, "icon.png");
  if (fs.existsSync(ico)) return ico;
  if (fs.existsSync(png)) return png;
  return undefined;
}

function createWindow() {
  const kiosk = Boolean(config.kiosk);
  const fullscreen = kiosk || Boolean(config.fullscreen);
  const win = new BrowserWindow({
    width: Number(config.width) || 1440,
    height: Number(config.height) || 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#071018",
    title: "LifeSOS ER Terminal",
    icon: iconPath(),
    autoHideMenuBar: true,
    frame: !kiosk,
    fullscreen,
    kiosk,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  if (!app.isPackaged) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

app.whenReady().then(() => {
  config = loadConfig();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
