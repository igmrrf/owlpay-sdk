import type { AnswerRfiRequest } from './types.ts';
import { appendFile } from './file-input.ts';

/** Whether there is at least one file to send. Internal, like {@link rfiForm}. */
export function hasRfiFiles({ files = {} }: AnswerRfiRequest): boolean {
  return Object.values(files).some((file) => !Array.isArray(file) || file.length > 0);
}

/**
 * Build the multipart form of an RFI answer: `answers[key]` and `files[key]` for one value, `answers[key][]` and
 * `files[key][]` for each item of an array. Throws when a file has no name. Internal: not exported from the package.
 */
export function rfiForm({ answers = {}, files = {} }: AnswerRfiRequest): FormData {
  const form = new FormData();
  for (const [key, answer] of Object.entries(answers)) {
    const field = Array.isArray(answer) ? `answers[${key}][]` : `answers[${key}]`;
    for (const value of Array.isArray(answer) ? answer : [answer]) {
      // An RFI can be answered only once, and FormData would send the text "undefined" or "null".
      if (value !== undefined && value !== null) form.append(field, value);
    }
  }
  for (const [key, value] of Object.entries(files)) {
    const field = Array.isArray(value) ? `files[${key}][]` : `files[${key}]`;
    for (const item of Array.isArray(value) ? value : [value]) {
      // Without the object check, the TypeError of `in` quotes the whole value on Node: a base64 file or an ID number.
      if (typeof item === 'object' && item !== null && 'file' in item) appendFile(form, field, item.file, item.fileName);
      else appendFile(form, field, item);
    }
  }
  return form;
}
