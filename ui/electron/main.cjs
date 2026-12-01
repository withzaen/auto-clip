const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { spawn } = require("child_process");
const path = require("path");

const root = path.join(__dirname, "..", ".."); // the auto-clip folder
let server;

function startServer() {
  server = spawn(
    path.join(root, ".venv", "bin", "python"),
    ["-m", "uvicorn", "server:app", "--port", "8000"],
    { cwd: root, stdio: "inherit" },
  );
}

function createWindow() {
  const iconPath = path.join(root, "assets", "auto-clip.png");

  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    backgroundColor: "#101010",
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.UI_DEV) {
    win.loadURL("http://localhost:5173");
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

async function pickOne(options) {
  const result = await dialog.showOpenDialog(options);
  return result.canceled ? null : result.filePaths[0];
}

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
  const result = await dialog.showSaveDialog({
    defaultPath,
    filters: [{ name: "MP4", extensions: ["mp4"] }],
  });
  return result.canceled ? null : result.filePath;
});

app.whenReady().then(() => {
  startServer();
  setTimeout(createWindow, 1500);
});

app.on("window-all-closed", () => {
  if (server) server.kill();
  app.quit();
});
