import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  session,
  shell,
} from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ProjectStore } from './projectStore';
import type {
  LevelMeta,
  LightArtifact,
  PoiData,
  SoundArtifact,
  StickyNoteData,
} from '../shared/types';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'plannle-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let store: ProjectStore;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#09090b',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173';
  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerAssetProtocol(): void {
  protocol.handle('plannle-asset', (request) => {
    try {
      const url = new URL(request.url);
      const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const absPath =
        url.hostname === 'library'
          ? store.resolveSampleLibraryPath(relPath)
          : store.resolveProjectPath(relPath);
      return net.fetch(pathToFileURL(absPath).toString());
    } catch {
      return new Response('Asset not found', { status: 404 });
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('plannle:getRecentProjects', () => store.getRecentProjects());

  ipcMain.handle('plannle:createProject', async (_e, name: string) => {
    const res = await dialog.showOpenDialog({
      title: 'Choose Parent Folder for New Plannle Project',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return store.createProject(res.filePaths[0], name);
  });

  ipcMain.handle('plannle:openProject', async (_e, dirPath?: string) => {
    let target = dirPath;
    if (!target) {
      const res = await dialog.showOpenDialog({
        title: 'Open Plannle Project Folder',
        properties: ['openDirectory'],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      target = res.filePaths[0];
    }
    return store.openProject(target);
  });

  ipcMain.handle('plannle:getCurrentProject', () => store.getCurrentProject());

  ipcMain.handle('plannle:revealInFinder', async (_e, relPath?: string) => {
    const absPath = relPath
      ? store.resolveProjectPath(relPath)
      : store.getRootPath();
    if (absPath) {
      await shell.openPath(absPath);
    }
  });

  ipcMain.handle('plannle:getLevelTree', () => store.getLevelTree());
  ipcMain.handle(
    'plannle:createLevel',
    (_e, parentRelPath: string, name: string) =>
      store.createLevel(parentRelPath, name),
  );
  ipcMain.handle(
    'plannle:renameLevel',
    (_e, relPath: string, newName: string) => store.renameLevel(relPath, newName),
  );
  ipcMain.handle('plannle:deleteLevel', (_e, relPath: string) =>
    store.deleteLevel(relPath),
  );

  ipcMain.handle('plannle:loadLevel', (_e, relPath: string) =>
    store.loadLevel(relPath),
  );
  ipcMain.handle('plannle:saveLevelMeta', (_e, relPath: string, meta: LevelMeta) =>
    store.saveLevelMeta(relPath, meta),
  );

  ipcMain.handle(
    'plannle:savePoi',
    (_e, relPath: string, poi: Omit<PoiData, 'imageUrls'>) =>
      store.savePoi(relPath, poi),
  );
  ipcMain.handle('plannle:deletePoi', (_e, relPath: string, poiId: string) =>
    store.deletePoi(relPath, poiId),
  );
  ipcMain.handle(
    'plannle:attachImagesToPoi',
    async (_e, relPath: string, poiId: string) => {
      const res = await dialog.showOpenDialog({
        title: 'Attach Reference Images to POI',
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
          },
        ],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      return store.copyImagesToPoi(relPath, poiId, res.filePaths);
    },
  );
  ipcMain.handle(
    'plannle:removeImageFromPoi',
    (_e, relPath: string, poiId: string, filename: string) =>
      store.removeImageFromPoi(relPath, poiId, filename),
  );

  ipcMain.handle(
    'plannle:saveSticky',
    (_e, relPath: string, sticky: Omit<StickyNoteData, 'imageUrls'>) =>
      store.saveSticky(relPath, sticky),
  );
  ipcMain.handle(
    'plannle:deleteSticky',
    (_e, relPath: string, stickyId: string) =>
      store.deleteSticky(relPath, stickyId),
  );
  ipcMain.handle(
    'plannle:attachImagesToSticky',
    async (_e, relPath: string, stickyId: string) => {
      const res = await dialog.showOpenDialog({
        title: 'Attach Reference Images to Sticky Note',
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
          },
        ],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      return store.copyImagesToSticky(relPath, stickyId, res.filePaths);
    },
  );
  ipcMain.handle(
    'plannle:removeImageFromSticky',
    (_e, relPath: string, stickyId: string, filename: string) =>
      store.removeImageFromSticky(relPath, stickyId, filename),
  );

  ipcMain.handle('plannle:listLightArtifacts', () =>
    store.listLightArtifacts(),
  );
  ipcMain.handle('plannle:createLightArtifact', (_e, name: string) =>
    store.createLightArtifact(name),
  );
  ipcMain.handle('plannle:saveLightArtifact', (_e, artifact: LightArtifact) =>
    store.saveLightArtifact(artifact),
  );
  ipcMain.handle('plannle:deleteLightArtifact', (_e, artifactId: string) =>
    store.deleteLightArtifact(artifactId),
  );

  ipcMain.handle('plannle:listSoundArtifacts', () =>
    store.listSoundArtifacts(),
  );
  ipcMain.handle('plannle:createSoundArtifact', (_e, name: string) =>
    store.createSoundArtifact(name),
  );
  ipcMain.handle('plannle:saveSoundArtifact', (_e, artifact: SoundArtifact) =>
    store.saveSoundArtifact(artifact),
  );
  ipcMain.handle('plannle:deleteSoundArtifact', (_e, artifactId: string) =>
    store.deleteSoundArtifact(artifactId),
  );
  ipcMain.handle('plannle:listSampleLibrary', () =>
    store.listSampleLibrary(),
  );
  ipcMain.handle('plannle:uploadSamplesToLibrary', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Upload Audio Samples or SFZ Instruments to Library',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Audio & SFZ Instruments',
          extensions: [
            'sfz',
            'wav',
            'mp3',
            'ogg',
            'flac',
            'm4a',
            'webm',
            'aif',
            'aiff',
          ],
        },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const added = [];
    for (const filePath of res.filePaths) {
      added.push(await store.uploadSampleToLibrary(filePath));
    }
    return added;
  });
  ipcMain.handle(
    'plannle:deleteSampleFromLibrary',
    (_e, instrumentId: string) => store.deleteSampleFromLibrary(instrumentId),
  );
}

app.whenReady().then(() => {
  const allowedPermissions = new Set([
    'midi',
    'midiSysex',
    'pointerLock',
    'fullscreen',
  ]);
  session.defaultSession.setPermissionCheckHandler((_wc, permission) =>
    allowedPermissions.has(permission),
  );
  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, callback) => {
      callback(allowedPermissions.has(permission));
    },
  );
  store = new ProjectStore(app.getPath('userData'));
  registerAssetProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
