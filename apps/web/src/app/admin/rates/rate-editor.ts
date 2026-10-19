import 'server-only';
import { userCan } from '@/lib/session';

/** Rates are commercially sensitive: changing them needs rates:EDIT (docs/PLAN.md 9b). */
export async function canEditRates(): Promise<boolean> {
  return userCan('rates', 'EDIT');
}

/** Importing a whole rate chart needs full access to rates. */
export async function canImportRates(): Promise<boolean> {
  return userCan('rates', 'FULL');
}
