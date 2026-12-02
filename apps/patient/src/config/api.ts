/**
 * Central API Configuration for Patient Mobile App
 *
 * Production VPS Default: https://apps.spiritualhomeoclinic.com/api
 * Local Development: Override via apps/patient/.env with EXPO_PUBLIC_API_URL
 */
const configuredUrl =
  process.env.EXPO_PUBLIC_API_URL || "https://apps.spiritualhomeoclinic.com/api";

export const API_BASE_URL = configuredUrl.replace(/\/+$/, "");
