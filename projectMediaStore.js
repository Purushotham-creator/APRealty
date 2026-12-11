const DB_NAME = 'ap-realty-project-media';
const STORE_NAME = 'media';

function createId() {
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function openMediaDatabase() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Persistent browser storage is unavailable.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open project media storage.'));
  });
}

function runMediaTransaction(mode, callback) {
  return openMediaDatabase().then(database => new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let result;
    try {
      result = callback(store);
    } catch (error) {
      database.close();
      reject(error);
      return;
    }
    transaction.oncomplete = () => {
      database.close();
      resolve(result && result.result);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error('Could not update project media storage.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error('Project media storage update was cancelled.'));
    };
  }));
}

async function saveProjectMedia(asset, kind) {
  const id = createId();
  const name = String(asset.fileName || asset.name || `${kind}-${id}`).replace(/[\\/:*?"<>|]/g, '_');
  const mimeType = asset.mimeType || asset.file?.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');

  if (typeof window !== 'undefined' && window.indexedDB) {
    let blob = asset.file;
    if (!blob) {
      const response = await fetch(asset.uri);
      if (!response.ok) throw new Error('Could not read the selected project media.');
      blob = await response.blob();
    }
    const formData = new FormData();
    formData.append('file', blob, name);
    const { crmUpload } = require('./crmApi');
    const result = await crmUpload('/api/media', formData);
    return result.media;
  }

  if (!asset.uri) throw new Error('The selected project media has no local file path.');
  const { Directory, File, Paths } = require('expo-file-system');
  const directory = new Directory(Paths.document, 'ap-realty-project-media');
  directory.create({ idempotent: true, intermediates: true });
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : (kind === 'video' ? '.mp4' : '.jpg');
  const file = new File(directory, `${id}${extension}`);
  new File(asset.uri).copy(file);
  return { id, kind, name, mimeType, storage: 'filesystem', uri: file.uri };
}

async function loadProjectMedia(reference) {
  if (reference.storage === 'server') {
    const { API_BASE_URL } = require('./crmApi');
    return `${API_BASE_URL}/api/media/${encodeURIComponent(reference.id)}`;
  }
  if (reference.storage === 'filesystem') return reference.uri;
  const record = await runMediaTransaction('readonly', store => store.get(reference.id));
  if (!record || !record.blob) throw new Error(`Project media "${reference.name}" could not be found in local storage.`);
  return URL.createObjectURL(record.blob);
}

async function deleteProjectMedia(reference) {
  if (reference.storage === 'server') {
    const { crmRequest } = require('./crmApi');
    await crmRequest(`/api/media/${encodeURIComponent(reference.id)}`, {method:'DELETE'});
    return;
  }
  if (reference.storage === 'filesystem') {
    const { File } = require('expo-file-system');
    const file = new File(reference.uri);
    if (file.exists) file.delete();
    return;
  }
  if (reference.storage === 'indexeddb') {
    await runMediaTransaction('readwrite', store => store.delete(reference.id));
  }
}

module.exports = { saveProjectMedia, loadProjectMedia, deleteProjectMedia };
