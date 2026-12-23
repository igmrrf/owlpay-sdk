/**
 * File contents to upload. A Node `Buffer` is a `Uint8Array`, and a `File` is a `Blob`.
 * OwlPay checks the file extension, so a `Blob` that is not a `File`, a `Uint8Array` or an `ArrayBuffer` needs a
 * file name next to it.
 */
export type FileInput = Blob | Uint8Array | ArrayBuffer;

/**
 * Append a file to a multipart form as `fileName`, or as `File.name` when no `fileName` is given.
 * Throws when neither gives a name. Internal: not exported from the package.
 */
export function appendFile(form: FormData, field: string, file: FileInput, fileName?: string): void {
  const name = fileName || (file instanceof File ? file.name : '');
  if (!name) {
    throw new Error(`fileName is required for "${field}": the file has no name of its own`);
  }
  // The cast drops only the SharedArrayBuffer case, which Blob copies like any other buffer.
  const blob = file instanceof Blob ? file : new Blob([file as Uint8Array<ArrayBuffer> | ArrayBuffer]);
  form.append(field, blob, name);
}
