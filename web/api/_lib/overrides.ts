import type { Category } from "./classify";

export type TokenOverride = {
  tokenKey: string;
  tokenName: string;
  symbol?: string | null;
  category?: Category;
};

export const TOKEN_OVERRIDES: Record<string, TokenOverride> = {};

export const CATEGORY_OVERRIDES: Record<string, Category> = {};
