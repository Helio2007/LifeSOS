import type { RfidVerifyRequest, RfidVerifyResponse } from "@lifesos/contracts";
import { mockApi } from "../mock/inProcessApi";
import { backendConfigured, httpApi } from "./http";

/**
 * RFID verify/bind talk to Spring Boot when VITE_API_BASE is set.
 * Emergencies stay on the in-process mock until those REST routes exist.
 */
export const USE_MOCK = !backendConfigured();

export const api = {
  subscribe: mockApi.subscribe.bind(mockApi),
  listEmergencies: mockApi.listEmergencies.bind(mockApi),
  updateStatus: mockApi.updateStatus.bind(mockApi),
  addNote: mockApi.addNote.bind(mockApi),
  simulateAmbulanceReport: mockApi.simulateAmbulanceReport.bind(mockApi),
  async verifyRfid(body: RfidVerifyRequest): Promise<RfidVerifyResponse> {
    if (!backendConfigured()) {
      return mockApi.verifyRfid(body);
    }
    try {
      return await httpApi.verifyRfid(body);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Cannot reach Spring Boot")) {
        return mockApi.verifyRfid(body);
      }
      throw error;
    }
  },
  bindRfid: httpApi.bindRfid,
  demoCards: httpApi.demoCards,
  bindTargets: httpApi.bindTargets,
};
