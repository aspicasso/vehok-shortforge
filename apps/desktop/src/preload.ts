/** สะพานระหว่างหน้าจอกับเครื่องตัดต่อ: เปิดให้เฉพาะคำสั่งที่กำหนด ไม่เปิด Node ให้หน้าเว็บ */
import { contextBridge, ipcRenderer, webUtils } from 'electron';

const call = (ch: string) => (...args: unknown[]) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('shortforge', {
  getSettings: call('settings:get'),
  setSettings: call('settings:set'),
  setSecret: call('secret:set'),
  pickFolder: call('dialog:folder'),
  pickFile: call('dialog:file'),
  openPath: call('shell:open'),
  showInFolder: call('shell:show'),
  cancel: call('job:cancel'),
  scanEpisode: call('episode:scan'),
  indexEpisode: call('episode:index'),
  setTopic: call('episode:topic'),
  findIdeas: call('ideas:run'),
  removeIdeas: call('ideas:remove'),
  writeShorts: call('writer:run'),
  setChannel: call('channel:set'),
  addChannel: call('channel:add'),
  removeChannel: call('channel:remove'),
  systemInfo: call('system:info'),
  netSpeed: call('system:net'),
  readImage: call('image:read'),
  saveImage: call('image:save'),
  previewVoice: call('tts:preview'),
  listVoices: call('tts:voices'),
  generateVoices: call('tts:run'),
  renderShorts: call('render:run'),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  onJob: (fn: (e: unknown) => void) => {
    const h = (_: unknown, e: unknown) => fn(e);
    ipcRenderer.on('job', h);
    return () => ipcRenderer.removeListener('job', h);
  },
});
