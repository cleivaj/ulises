/**
 * Registo público de contas. Em produção fica desligado por omissão
 * (REGISTRATION_ENABLED=false no .env de produção): só é possível criar conta
 * com um convite válido de um workspace (ou em dev, onde o default é true).
 */
export function isRegistrationEnabled(): boolean {
  return process.env.REGISTRATION_ENABLED !== "false";
}
