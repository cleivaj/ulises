import { MAX_NAME_LENGTH } from "@ulises/shared";
import { InvalidNameError } from "../errors/Filesystem.errors";

const FORBIDDEN_CHARS = /[/\\\0]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * Valida e normaliza o nome de um ficheiro/pasta.
 * Regras: trim, não vazio, <= MAX_NAME_LENGTH, não "."/"..", sem separadores
 * de path nem caracteres de controlo.
 */
export function validateEntryName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new InvalidNameError("Name cannot be empty");
  if (name.length > MAX_NAME_LENGTH) {
    throw new InvalidNameError(`Name cannot exceed ${MAX_NAME_LENGTH} characters`);
  }
  if (name === "." || name === "..") {
    throw new InvalidNameError('Name cannot be "." or ".."');
  }
  if (FORBIDDEN_CHARS.test(name)) {
    throw new InvalidNameError('Name cannot contain "/" or "\\"');
  }
  if (CONTROL_CHARS.test(name)) {
    throw new InvalidNameError("Name contains invalid characters");
  }
  return name;
}

export function isSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}
