import { contextBridge, ipcRenderer } from 'electron';
import type { PlannleAPI } from '../shared/types';

const api: PlannleAPI = {
  getRecentProjects: () => ipcRenderer.invoke('plannle:getRecentProjects'),
  createProject: (name) => ipcRenderer.invoke('plannle:createProject', name),
  openProject: (dirPath) => ipcRenderer.invoke('plannle:openProject', dirPath),
  getCurrentProject: () => ipcRenderer.invoke('plannle:getCurrentProject'),
  revealInFinder: (relPath) =>
    ipcRenderer.invoke('plannle:revealInFinder', relPath),

  getLevelTree: () => ipcRenderer.invoke('plannle:getLevelTree'),
  createLevel: (parentRelPath, name) =>
    ipcRenderer.invoke('plannle:createLevel', parentRelPath, name),
  renameLevel: (relPath, newName) =>
    ipcRenderer.invoke('plannle:renameLevel', relPath, newName),
  deleteLevel: (relPath) => ipcRenderer.invoke('plannle:deleteLevel', relPath),

  loadLevel: (relPath) => ipcRenderer.invoke('plannle:loadLevel', relPath),
  saveLevelMeta: (relPath, meta) =>
    ipcRenderer.invoke('plannle:saveLevelMeta', relPath, meta),

  savePoi: (relPath, poi) => ipcRenderer.invoke('plannle:savePoi', relPath, poi),
  deletePoi: (relPath, poiId) =>
    ipcRenderer.invoke('plannle:deletePoi', relPath, poiId),
  attachImagesToPoi: (relPath, poiId) =>
    ipcRenderer.invoke('plannle:attachImagesToPoi', relPath, poiId),
  removeImageFromPoi: (relPath, poiId, filename) =>
    ipcRenderer.invoke('plannle:removeImageFromPoi', relPath, poiId, filename),

  saveSticky: (relPath, sticky) =>
    ipcRenderer.invoke('plannle:saveSticky', relPath, sticky),
  deleteSticky: (relPath, stickyId) =>
    ipcRenderer.invoke('plannle:deleteSticky', relPath, stickyId),
  attachImagesToSticky: (relPath, stickyId) =>
    ipcRenderer.invoke('plannle:attachImagesToSticky', relPath, stickyId),
  removeImageFromSticky: (relPath, stickyId, filename) =>
    ipcRenderer.invoke(
      'plannle:removeImageFromSticky',
      relPath,
      stickyId,
      filename,
    ),

  listLightArtifacts: () => ipcRenderer.invoke('plannle:listLightArtifacts'),
  createLightArtifact: (name) =>
    ipcRenderer.invoke('plannle:createLightArtifact', name),
  saveLightArtifact: (artifact) =>
    ipcRenderer.invoke('plannle:saveLightArtifact', artifact),
  deleteLightArtifact: (artifactId) =>
    ipcRenderer.invoke('plannle:deleteLightArtifact', artifactId),

  listSoundArtifacts: () => ipcRenderer.invoke('plannle:listSoundArtifacts'),
  createSoundArtifact: (name) =>
    ipcRenderer.invoke('plannle:createSoundArtifact', name),
  saveSoundArtifact: (artifact) =>
    ipcRenderer.invoke('plannle:saveSoundArtifact', artifact),
  deleteSoundArtifact: (artifactId) =>
    ipcRenderer.invoke('plannle:deleteSoundArtifact', artifactId),

  listSampleLibrary: () => ipcRenderer.invoke('plannle:listSampleLibrary'),
  uploadSamplesToLibrary: () =>
    ipcRenderer.invoke('plannle:uploadSamplesToLibrary'),
  deleteSampleFromLibrary: (instrumentId) =>
    ipcRenderer.invoke('plannle:deleteSampleFromLibrary', instrumentId),
};

contextBridge.exposeInMainWorld('plannle', api);
