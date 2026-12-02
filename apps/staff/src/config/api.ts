/**
 * Central API Configuration for Staff Mobile App
 * 
 * Production VPS Default: https://apps.spiritualhomeoclinic.com/api
 * Local Development: Override via apps/staff/.env with EXPO_PUBLIC_API_URL
 */
const configuredUrl =
  process.env.EXPO_PUBLIC_API_URL || "https://apps.spiritualhomeoclinic.com/api";

export const API_BASE_URL = configuredUrl.replace(/\/+$/, "");

export const FALLBACK_API_BASE_URL = "https://apps.spiritualhomeoclinic.com/api";
