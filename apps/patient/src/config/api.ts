/**
 * Central API Configuration for Patient Mobile App
 *
 * Production VPS Default: http://129.121.170.129/api
 * Local Development: Override via apps/patient/.env with EXPO_PUBLIC_API_URL
 */
const configuredUrl =
  process.env.EXPO_PUBLIC_API_URL || "http://129.121.170.129/api";

export const API_BASE_URL = configuredUrl.replace(/\/+$/, "");
