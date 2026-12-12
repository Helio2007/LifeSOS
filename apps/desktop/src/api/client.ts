import type { Emergency, RfidVerifyRequest, RfidVerifyResponse } from "@lifesos/contracts";
import { mockApi } from "../mock/inProcessApi";
import { backendConfigured, httpApi } from "./http";
import type { ErRoomView } from "./rooms";

/**
 * RFID and ER rooms talk to Spring Boot when it is reachable.
 * Simulate-ambulance stays on the in-process mock for the live demo button.
 */
export const USE_MOCK = !backendConfigured();

export const api = {
  subscribe: mockApi.subscribe.bind(mockApi),
  updateStatus: mockApi.updateStatus.bind(mockApi),
  addNote: mockApi.addNote.bind(mockApi),
  simulateAmbulanceReport: mockApi.simulateAmbulanceReport.bind(mockApi),
  async verifyRfid(body: RfidVerifyRequest): Promise<RfidVerifyResponse> {
    if (!backendConfigured()) {
      return mockApi.verifyRfid({ ...body, client: "DESKTOP" });
    }
    try {
      return await httpApi.verifyRfid({ ...body, client: "DESKTOP" });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Cannot reach Spring Boot")) {
        return mockApi.verifyRfid({ ...body, client: "DESKTOP" });
      }
      throw error;
    }
  },
  async listEmergencies(token?: string): Promise<Emergency[]> {
    if (token && backendConfigured()) {
      try {
        return await httpApi.listEmergencies(token);
      } catch {
        return mockApi.listEmergencies();
      }
    }
    return mockApi.listEmergencies();
  },
  async listRooms(token: string): Promise<ErRoomView[]> {
    return httpApi.listRooms(token);
  },
  bindRfid: httpApi.bindRfid,
  demoCards: httpApi.demoCards,
  bindTargets: httpApi.bindTargets,
};
