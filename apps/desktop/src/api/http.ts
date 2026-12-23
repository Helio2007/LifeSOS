import type { Emergency, RfidVerifyRequest, RfidVerifyResponse } from "@lifesos/contracts";
import { ApiError } from "../mock/inProcessApi";
import type { ErRoomView } from "./rooms";

function runtimeApiBase(): string {
  const fromApp = typeof window !== "undefined" ? window.lifesos?.apiBase : undefined;
  const fromEnv = import.meta.env.VITE_API_BASE as string | undefined;
  return String(fromApp || fromEnv || "http://127.0.0.1:8080").replace(/\/$/, "");
}

export const API_BASE = runtimeApiBase();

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

interface BackendCase {
  id: string;
  status: Emergency["status"];
  createdAt: string;
  updatedAt: string;
  eta?: string | null;
  zoneCode?: string | null;
  bedNumber?: string | null;
  assignedDoctor?: string | null;
  assignedDoctorId?: string | null;
  ambulanceId?: string;
  critical?: boolean;
  priority?: Emergency["priority"];
  bedStatus?: string | null;
  etaMinutes?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  noBedAssigned?: boolean;
  origin?: string | null;
  incidentType?: string | null;
  patient?: Emergency["patient"] | null;
  symptoms: string[];
  vitals: Emergency["vitals"];
  notes: Emergency["notes"];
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

function auth(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

function toEmergency(row: BackendCase): Emergency {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    patient: row.patient ?? { id: "", fullName: "Unknown patient", age: 0, sex: "X" },
    symptoms: row.symptoms ?? [],
    vitals: row.vitals,
    notes: row.notes ?? [],
    ambulanceId: row.ambulanceId,
    critical: row.critical,
    priority: row.priority,
    eta: row.eta,
    zoneCode: row.zoneCode,
    bedNumber: row.bedNumber,
    assignedDoctor: row.assignedDoctor,
    assignedDoctorId: row.assignedDoctorId,
    bedStatus: row.bedStatus,
    etaMinutes: row.etaMinutes,
    latitude: row.latitude,
    longitude: row.longitude,
    noBedAssigned: row.noBedAssigned,
    origin: row.origin,
    incidentType: row.incidentType,
  };
}

export const httpApi = {
  async verifyRfid(body: RfidVerifyRequest): Promise<RfidVerifyResponse> {
    return request<RfidVerifyResponse>("/api/rfid/verify", {
      method: "POST",
      body: JSON.stringify({ uid: body.uid, client: body.client ?? "DESKTOP" }),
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

  async listRooms(token: string): Promise<ErRoomView[]> {
    return request<ErRoomView[]>("/api/er/rooms", { headers: auth(token) });
  },

  async listEmergencies(token: string): Promise<Emergency[]> {
    const rows = await request<BackendCase[]>("/api/er/emergencies", { headers: auth(token) });
    return rows.map(toEmergency);
  },

  async sessionMe(token: string): Promise<RfidVerifyResponse> {
    return request<RfidVerifyResponse>("/api/er/me", { headers: auth(token) });
  },

  async updateStatus(token: string, id: string, status: Emergency["status"]): Promise<Emergency> {
    const row = await request<BackendCase>(`/api/er/emergencies/${id}/status`, {
      method: "PATCH",
      headers: auth(token),
      body: JSON.stringify({ status }),
    });
    return toEmergency(row);
  },

  async addNote(token: string, id: string, text: string, category?: string): Promise<Emergency> {
    const row = await request<BackendCase>(`/api/er/emergencies/${id}/notes`, {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify({ text, category }),
    });
    return toEmergency(row);
  },

  async movePatient(token: string, emergencyId: string, toBedId: string): Promise<Emergency> {
    const row = await request<BackendCase>("/api/er/moves", {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify({ emergencyId, toBedId }),
    });
    return toEmergency(row);
  },

  async setBedStatus(token: string, bedId: string, status: string): Promise<void> {
    await request(`/api/er/beds/${bedId}`, {
      method: "PATCH",
      headers: auth(token),
      body: JSON.stringify({ status }),
    });
  },

  async setRoomStatus(token: string, code: string, status: string): Promise<void> {
    await request(`/api/er/rooms/${code}`, {
      method: "PATCH",
      headers: auth(token),
      body: JSON.stringify({ status }),
    });
  },

  async listAmbulances(token: string): Promise<Record<string, unknown>[]> {
    return request(`/api/er/ambulances`, { headers: auth(token) });
  },

  async reserve(token: string, emergencyId: string, toBedId: string): Promise<Emergency> {
    const row = await request<BackendCase>("/api/er/reserves", {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify({ emergencyId, toBedId }),
    });
    return toEmergency(row);
  },

  async arrive(token: string, emergencyId: string): Promise<Emergency> {
    const row = await request<BackendCase>(`/api/er/emergencies/${emergencyId}/arrived`, {
      method: "POST",
      headers: auth(token),
    });
    return toEmergency(row);
  },

  async intake(token: string, payload: unknown): Promise<Emergency> {
    const row = await request<BackendCase>("/api/er/intake", {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify(payload),
    });
    return toEmergency(row);
  },

  async patchIntake(token: string, id: string, payload: unknown): Promise<Emergency> {
    const row = await request<BackendCase>(`/api/er/intake/${id}`, {
      method: "PATCH",
      headers: auth(token),
      body: JSON.stringify(payload),
    });
    return toEmergency(row);
  },

  async directory(token: string): Promise<{ staff: Array<Record<string, unknown>>; patients: BackendCase[] }> {
    return request("/api/er/directory", { headers: auth(token) });
  },

  async listChat(token: string): Promise<Array<Record<string, unknown>>> {
    return request("/api/er/chat", { headers: auth(token) });
  },

  async postChat(token: string, body: string, target: string): Promise<Record<string, unknown>> {
    return request("/api/er/chat", {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify({ body, target }),
    });
  },
};
