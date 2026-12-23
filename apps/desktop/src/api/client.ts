import type { Emergency, RfidVerifyRequest, RfidVerifyResponse } from "@lifesos/contracts";
import { mockApi } from "../mock/inProcessApi";
import { backendConfigured, httpApi } from "./http";
import type { ErRoomView } from "./rooms";

/** RFID and ER rooms talk to Spring Boot when it is reachable. */
export const USE_MOCK = !backendConfigured();

export const api = {
  async updateStatus(
    id: string,
    status: Emergency["status"],
    actor: { staffId: string; name: string; token?: string },
  ) {
    if (actor.token && backendConfigured()) {
      return httpApi.updateStatus(actor.token, id, status);
    }
    return mockApi.updateStatus(id, status, actor);
  },
  async addNote(
    id: string,
    text: string,
    actor: { staffId: string; name: string; token?: string },
    category?: string,
  ) {
    if (actor.token && backendConfigured()) {
      return httpApi.addNote(actor.token, id, text, category);
    }
    return mockApi.addNote(id, text, actor);
  },
  async movePatient(token: string, emergencyId: string, toBedId: string) {
    return httpApi.movePatient(token, emergencyId, toBedId);
  },
  async setBedStatus(token: string, bedId: string, status: string) {
    return httpApi.setBedStatus(token, bedId, status);
  },
  async setRoomStatus(token: string, code: string, status: string) {
    return httpApi.setRoomStatus(token, code, status);
  },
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
        return [];
      }
    }
    return [];
  },
  async listRooms(token: string): Promise<ErRoomView[]> {
    return httpApi.listRooms(token);
  },
  bindRfid: httpApi.bindRfid,
  demoCards: httpApi.demoCards,
  bindTargets: httpApi.bindTargets,
  async sessionMe(token: string): Promise<RfidVerifyResponse> {
    if (!backendConfigured()) {
      throw new Error("No backend");
    }
    return httpApi.sessionMe(token);
  },
  listAmbulances: httpApi.listAmbulances,
  reserve: httpApi.reserve,
  arrive: httpApi.arrive,
  intake: httpApi.intake,
  patchIntake: httpApi.patchIntake,
  directory: httpApi.directory,
  listChat: httpApi.listChat,
  postChat: httpApi.postChat,
};
