export interface StoredObject {
  contentType: string;
  data: Buffer;
}

export interface MediaStorageAdapter {
  getDocument(storageKey: string): Promise<StoredObject>;
  getAudio(mediaKey: string): Promise<StoredObject>;
}
