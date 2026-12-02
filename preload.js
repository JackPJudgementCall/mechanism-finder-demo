// THROWAWAY DEMO — written by Claude, not student work.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadMechanisms: () => ipcRenderer.invoke('data:load'),
  teamSeason: (team, year) => ipcRenderer.invoke('tba:team', team, year),
  searchChiefDelphi: (q) => ipcRenderer.invoke('cd:search', q),
  cdHighlights: (q) => ipcRenderer.invoke('cd:highlights', q),
  aiSummarize: (q, question) => ipcRenderer.invoke('ai:summarize', q, question),
  aiAdvanced: (text, catalog, criteria, category) => ipcRenderer.invoke('ai:advanced', text, catalog, criteria, category),
  aiFailures: (name, query) => ipcRenderer.invoke('ai:failures', name, query),
  aiKickoff: (text, catalog) => ipcRenderer.invoke('ai:kickoff', text, catalog),
  aiMentor: (question) => ipcRenderer.invoke('ai:mentor', question),
  aiCritique: (imageBase64, name, guides) => ipcRenderer.invoke('ai:critique', imageBase64, name, guides),
  teamLoad: () => ipcRenderer.invoke('team:load'),
  teamSave: (data) => ipcRenderer.invoke('team:save', data),
  exportBinder: (html) => ipcRenderer.invoke('export:binder', html),
  statbotics: (team, year) => ipcRenderer.invoke('sb:teamYear', team, year),
  onshapeInfo: (url) => ipcRenderer.invoke('onshape:info', url),
  onshapeModel: (url) => ipcRenderer.invoke('onshape:model', url),
  onshapeMass: (url) => ipcRenderer.invoke('onshape:mass', url),
  frcdesignExamples: (path) => ipcRenderer.invoke('fd:examples', path),
  frcdesignGuide: (page) => ipcRenderer.invoke('fd:guide', page),
  cdMedia: (q, category) => ipcRenderer.invoke('cd:media', q, category),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
