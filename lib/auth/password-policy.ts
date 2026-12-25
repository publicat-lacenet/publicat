// Cal mantenir aquest valor alineat amb Auth a Supabase.
export const MIN_PASSWORD_LENGTH = 12;

export function isLongEnough(password: string): boolean {
  return Array.from(password).length >= MIN_PASSWORD_LENGTH;
}
