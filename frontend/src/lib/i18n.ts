import { LanguageSchema, type Language } from "@kawan-lrs/shared";

export const LANGUAGE_STORAGE_KEY = "kawan_lrs_lang" as const;
export const DEFAULT_LANGUAGE: Language = "id";

export function parseLanguage(value: string | null | undefined): Language {
  const parsed = LanguageSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_LANGUAGE;
}

export function getOppositeLanguage(current: Language): Language {
  return current === "id" ? "en" : "id";
}
