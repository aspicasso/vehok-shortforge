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
  writeShorts: call('writer:run'),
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
