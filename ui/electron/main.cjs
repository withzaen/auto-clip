const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
} = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const net = require("net");
const http = require("http");

if (
  process.platform === "linux" &&
  process.env.XDG_SESSION_TYPE === "wayland"
) {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
}

function findProjectRoot() {
  const candidates = [
    path.resolve(__dirname, "..", ".."),
    path.resolve(__dirname, ".."),
    path.resolve(process.cwd(), ".."),
    process.cwd(),
  ];

  for (const dir of candidates) {
    const markers = [
      path.join(dir, "server.py"),
      path.join(dir, "backend", "server.py"),
      path.join(dir, "main.py"),
      path.join(dir, "backend", "main.py"),
      path.join(dir, "ui", "package.json"),
    ];
    if (markers.some((m) => fs.existsSync(m))) {
      return dir;
    }
  }
  return path.resolve(__dirname, "..", "..");
}

const projectRoot = findProjectRoot();
const hasSourceBackend =
  fs.existsSync(path.join(projectRoot, "server.py")) ||
  fs.existsSync(path.join(projectRoot, "backend", "server.py")) ||
  fs.existsSync(path.join(projectRoot, "main.py")) ||
  fs.existsSync(path.join(projectRoot, "backend", "main.py"));

const isDev =
  !app.isPackaged || Boolean(process.defaultApp) || hasSourceBackend;
const root = isDev ? projectRoot : process.resourcesPath;

let server = null;
let serverPort = 8000;
let lastServerError = "";
const activeRenderProcs = new Set();

function findFreePort(preferredPort = 8000) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.listen(0, "127.0.0.1", () => {
        const { port } = fallback.address();
        fallback.close(() => resolve(port));
      });
    });
    srv.listen(preferredPort, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForServerReady(port, timeoutMs = 8000) {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const attempt = () => {
      const req = http.get(
        { host: "127.0.0.1", port, path: "/docs", timeout: 800 },
        (res) => {
          res.resume();
          resolve(true);
        },
      );
      req.on("error", () => {
        if (Date.now() - startedAt >= timeoutMs) {
          resolve(false);
        } else {
          setTimeout(attempt, 250);
        }
      });
      req.on("timeout", () => {
        req.destroy();
        if (Date.now() - startedAt >= timeoutMs) {
          resolve(false);
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}

function getStoredPixabayKey() {
  try {
    const keyFile = path.join(app.getPath("userData"), "pixabay.key");
    if (fs.existsSync(keyFile) && safeStorage.isEncryptionAvailable()) {
      const encrypted = fs.readFileSync(keyFile);
      return safeStorage.decryptString(encrypted);
    }
  } catch (err) {
    console.error("[Secrets] Failed to decrypt Pixabay key:", err);
  }
  return process.env.PIXABAY_API_KEY || "";
}

function killChildTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(proc.pid), "/f", "/t"], {
        stdio: "ignore",
      });
    } else {
      proc.kill("SIGTERM");
    }
  } catch {
    // Abaikan jika proses sudah berhenti
  }
}

function cleanupAllProcesses() {
  if (server) {
    killChildTree(server);
    server = null;
  }
  for (const proc of activeRenderProcs) {
    killChildTree(proc);
  }
  activeRenderProcs.clear();
}

function resolvePythonBin(dirsToCheck) {
  const isWin = process.platform === "win32";
  const subDir = isWin ? "Scripts" : "bin";
  const binName = isWin ? "python.exe" : "python";

  for (const baseDir of dirsToCheck) {
    for (const venvName of [".venv", "venv"]) {
      const candidate = path.join(baseDir, venvName, subDir, binName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return isWin ? "python" : "python3";
}

function resolveBackendSpec(port) {
  const isWin = process.platform === "win32";

  if (!isDev) {
    const backendDir = path.join(process.resourcesPath, "backend");
    const candidates = isWin
      ? [
          path.join(backendDir, "server.exe"),
          path.join(backendDir, "server", "server.exe"),
        ]
      : [
          path.join(backendDir, "server"),
          path.join(backendDir, "server", "server"),
        ];

    const binaryPath = candidates.find((p) => fs.existsSync(p));
    if (!binaryPath) {
      lastServerError = `Packaged binary not found in: ${candidates.join(", ")}`;
      console.error("[Backend]", lastServerError);
      return null;
    }

    return {
      cmd: binaryPath,
      args: ["--host", "127.0.0.1", "--port", String(port)],
      cwd: path.dirname(binaryPath),
    };
  }

  const backendSubdir = path.join(projectRoot, "backend");
  const serverEntryCandidates = [
    {
      file: path.join(backendSubdir, "server.py"),
      cwd: backendSubdir,
      app: "server:app",
    },
    {
      file: path.join(projectRoot, "server.py"),
      cwd: projectRoot,
      app: "server:app",
    },
    {
      file: path.join(backendSubdir, "main.py"),
      cwd: backendSubdir,
      app: "main:app",
    },
    {
      file: path.join(projectRoot, "main.py"),
      cwd: projectRoot,
      app: "main:app",
    },
  ];

  const foundEntry = serverEntryCandidates.find((item) =>
    fs.existsSync(item.file),
  );
  if (!foundEntry) {
    lastServerError = `Server entry file not found in ${projectRoot}`;
    console.error("[Backend]", lastServerError);
    return null;
  }

  const pythonBin = resolvePythonBin([projectRoot, backendSubdir]);

  return {
    cmd: pythonBin,
    args: [
      "-m",
      "uvicorn",
      foundEntry.app,
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    cwd: foundEntry.cwd,
  };
}

function startServer(port) {
  lastServerError = "";
  const spec = resolveBackendSpec(port);
  if (!spec) {
    return;
  }

  const env = {
    ...process.env,
    PYTHONPATH: spec.cwd,
    AUTO_CLIP_RESOURCES: root,
    PIXABAY_API_KEY: getStoredPixabayKey(),
  };

  console.log(
    `[Backend] Starting: ${spec.cmd} ${spec.args.join(" ")} (cwd: ${spec.cwd})`,
  );

  try {
    const child = spawn(spec.cmd, spec.args, {
      cwd: spec.cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    server = child;

    if (child.stdout) {
      child.stdout.on("data", (d) => {
        process.stdout.write(`[Backend] ${d.toString()}`);
      });
    }

    if (child.stderr) {
      child.stderr.on("data", (d) => {
        const text = d.toString();
        lastServerError = text.trim();
        process.stderr.write(`[Backend ERR] ${text}`);
      });
    }

    child.on("error", (err) => {
      lastServerError = err.message;
      console.error("[Backend] Spawn error:", err.message);
      if (server === child) {
        server = null;
      }
    });

    child.on("exit", (code, signal) => {
      console.log(`[Backend] Exited (code=${code}, signal=${signal})`);
      if (server === child) {
        server = null;
      }
    });
  } catch (err) {
    lastServerError = err.message || String(err);
    console.error("[Backend] Failed to start server:", err);
    server = null;
  }
}

function createWindow() {
  const iconCandidates = [
    path.join(root, "assets", "auto-clip.png"),
    path.join(projectRoot, "assets", "auto-clip.png"),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    backgroundColor: "#101010",
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.UI_DEV) {
    win.loadURL("http://localhost:5173");
  } else {
    const distCandidates = [
      path.join(__dirname, "..", "dist", "index.html"),
      path.join(projectRoot, "ui", "dist", "index.html"),
      path.join(projectRoot, "dist", "index.html"),
    ];
    const distIndex = distCandidates.find((p) => fs.existsSync(p));
    if (distIndex) {
      win.loadFile(distIndex);
    } else {
      win.loadURL("http://localhost:5173");
    }
  }
}

async function pickOne(options) {
  const parentWin = BrowserWindow.getFocusedWindow();
  const result = parentWin
    ? await dialog.showOpenDialog(parentWin, options)
    : await dialog.showOpenDialog(options);
  return result.canceled ? null : result.filePaths[0];
}

// --- Dialog Handlers ---
ipcMain.handle("pick-video", () =>
  pickOne({
    properties: ["openFile"],
    filters: [
      { name: "Video", extensions: ["mp4", "mkv", "mov", "webm", "avi"] },
    ],
  }),
);

ipcMain.handle("pick-font", () =>
  pickOne({
    properties: ["openFile"],
    filters: [{ name: "Font", extensions: ["ttf", "otf"] }],
  }),
);

ipcMain.handle("pick-folder", () =>
  pickOne({ properties: ["openDirectory", "createDirectory"] }),
);

ipcMain.handle("save-video", async (_event, defaultPath) => {
  const parentWin = BrowserWindow.getFocusedWindow();
  const dialogOpts = {
    defaultPath,
    filters: [{ name: "MP4", extensions: ["mp4"] }],
  };
  const result = parentWin
    ? await dialog.showSaveDialog(parentWin, dialogOpts)
    : await dialog.showSaveDialog(dialogOpts);
  return result.canceled ? null : result.filePath;
});

// --- Backend Port & Status ---
ipcMain.handle("get-api-port", () => serverPort);
ipcMain.handle("get-server-status", () => ({
  running: Boolean(server && !server.killed),
  port: serverPort,
  error: lastServerError,
}));
ipcMain.handle("restart-server", async () => {
  if (server) {
    const oldProc = server;
    server = null;
    killChildTree(oldProc);
    await new Promise((r) => setTimeout(r, 300));
  }
  startServer(serverPort);
  const ready = await waitForServerReady(serverPort, 5000);
  return { ok: ready, port: serverPort, error: lastServerError };
});

// --- Secure Secret Storage (Pixabay API Key) ---
ipcMain.handle("secrets:save-pixabay-key", async (_event, plainKey) => {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("OS safeStorage encryption is unavailable.");
  }
  const cleanKey = String(plainKey || "").trim();
  const encrypted = safeStorage.encryptString(cleanKey);
  const keyFile = path.join(app.getPath("userData"), "pixabay.key");
  fs.writeFileSync(keyFile, encrypted);

  if (server) {
    const oldProc = server;
    server = null;
    killChildTree(oldProc);
    await new Promise((r) => setTimeout(r, 300));
  }
  startServer(serverPort);
  return { ok: true };
});

// --- Remotion Final Export Worker ---
ipcMain.handle(
  "remotion:render-clip",
  async (_event, { inputProps, outputPath }) => {
    const uiDirCandidates = !isDev
      ? [path.join(process.resourcesPath, "ui")]
      : [
          path.resolve(__dirname, ".."),
          path.join(projectRoot, "ui"),
          projectRoot,
        ];

    const uiDir =
      uiDirCandidates.find((d) =>
        fs.existsSync(path.join(d, "src", "remotion")),
      ) || uiDirCandidates[0];

    const entryCandidates = [
      path.join(uiDir, "src", "remotion", "Root.jsx"),
      path.join(uiDir, "src", "remotion", "Root.tsx"),
    ];
    const entryPoint = entryCandidates.find((p) => fs.existsSync(p));

    if (!entryPoint) {
      throw new Error(
        `Remotion entry point not found. Checked: ${entryCandidates.join(", ")}`,
      );
    }

    const propsFile = path.join(
      app.getPath("temp"),
      `remotion_props_${Date.now()}.json`,
    );

    fs.writeFileSync(propsFile, JSON.stringify(inputProps), "utf-8");

    return new Promise((resolve, reject) => {
      const localBin = path.join(
        uiDir,
        "node_modules",
        ".bin",
        process.platform === "win32" ? "remotion.cmd" : "remotion",
      );

      const hasLocalBin = fs.existsSync(localBin);
      const cmd = hasLocalBin
        ? localBin
        : process.platform === "win32"
          ? "npx.cmd"
          : "npx";

      const args = [
        "render",
        entryPoint,
        "RetentionClip",
        outputPath,
        `--props=${propsFile}`,
        "--codec=h264",
        "--gl=angle",
      ];

      const child = spawn(cmd, args, {
        cwd: uiDir,
        env: { ...process.env },
      });

      activeRenderProcs.add(child);
      let stderr = "";

      if (child.stderr) {
        child.stderr.on("data", (chunk) => {
          stderr += chunk.toString();
        });
      }

      child.on("error", (err) => {
        activeRenderProcs.delete(child);
        try {
          fs.unlinkSync(propsFile);
        } catch {}
        reject(err);
      });

      child.on("close", (code) => {
        activeRenderProcs.delete(child);
        try {
          fs.unlinkSync(propsFile);
        } catch {}
        if (code === 0) {
          resolve({ file: outputPath });
        } else {
          reject(new Error(stderr || `Remotion exited with code ${code}`));
        }
      });
    });
  },
);

app.whenReady().then(async () => {
  serverPort = await findFreePort(8000);
  startServer(serverPort);
  await waitForServerReady(serverPort, 3000);
  createWindow();
});

app.on("before-quit", cleanupAllProcesses);
app.on("will-quit", cleanupAllProcesses);
app.on("window-all-closed", () => {
  cleanupAllProcesses();
  app.quit();
});
