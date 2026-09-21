export interface StoredFileMetadata {
  key: string;
  size: number;
  contentType?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SaveFileOptions {
  contentType?: string;
}
