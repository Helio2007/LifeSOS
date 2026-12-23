import type { RfidVerifyRequest, RfidVerifyResponse } from "@lifesos/contracts";
import { ApiError } from "../mock/inProcessApi";

export const API_BASE = (
  (import.meta.env.VITE_API_BASE as string | undefined) || "http://127.0.0.1:8080"
).replace(/\/$/, "");

export function backendConfigured(): boolean {
  return API_BASE.length > 0;
}

export interface RfidErrorBody {
  error?: string;
  uid?: string;
  message?: string;
}

export interface DemoCard {
  uid: string;
  username: string;
  name: string;
  role: string;
}

export interface BindTarget {
  username: string;
  name: string;
  role: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, `Cannot reach Spring Boot at ${API_BASE}`);
  }
  const body = await readJson<T & RfidErrorBody>(response);
  if (!response.ok) {
    const message = body.message || `HTTP ${response.status}`;
    throw new ApiError(response.status, message, body);
  }
  return body;
}

export const httpApi = {
  async verifyRfid(body: RfidVerifyRequest): Promise<RfidVerifyResponse> {
    return request<RfidVerifyResponse>("/api/rfid/verify", {
      method: "POST",
      body: JSON.stringify({ uid: body.uid }),
    });
  },

  async bindRfid(uid: string, username: string): Promise<RfidVerifyResponse> {
    return request<RfidVerifyResponse>("/api/rfid/bind", {
      method: "POST",
      body: JSON.stringify({ uid, username }),
    });
  },

  async demoCards(): Promise<DemoCard[]> {
    return request<DemoCard[]>("/api/rfid/demo-cards");
  },

  async bindTargets(): Promise<BindTarget[]> {
    return request<BindTarget[]>("/api/rfid/bind-targets");
  },
};
