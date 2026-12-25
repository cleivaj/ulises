/** Acorda o worker de thumbnails (chamado após criar um blob de imagem). */
export interface IThumbnailNotifier {
  notify(): void;
}

/** Worker de thumbnails (corre dentro da API ou em processo dedicado). */
export interface IThumbnailWorker extends IThumbnailNotifier {
  start(): void;
  stop(): void;
}
