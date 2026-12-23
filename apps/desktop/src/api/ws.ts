import { Client, type IMessage, type StompSubscription } from "@stomp/stompjs";

export function wsUrl(httpBase: string): string {
  return httpBase.replace(/^http/, "ws") + "/ws";
}

export function connectStomp(options: {
  httpBase: string;
  token: string;
  destinations: string[];
  onEvent: (body: { type?: string; payload?: unknown }) => void;
  onStatus: (reconnecting: boolean) => void;
  onReconnect: () => void;
}): () => void {
  options.onStatus(true);
  const client = new Client({
    brokerURL: wsUrl(options.httpBase),
    connectHeaders: { Authorization: `Bearer ${options.token}` },
    reconnectDelay: 2000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
  });
  const subs: StompSubscription[] = [];
  client.onConnect = () => {
    options.onStatus(false);
    options.onReconnect();
    for (const destination of options.destinations) {
      subs.push(
        client.subscribe(destination, (message: IMessage) => {
          try {
            options.onEvent(JSON.parse(message.body) as { type?: string; payload?: unknown });
          } catch {
            // ignore malformed frames
          }
        }),
      );
    }
  };
  client.onWebSocketClose = () => {
    options.onStatus(true);
  };
  client.onStompError = () => {
    options.onStatus(true);
  };
  client.activate();
  return () => {
    for (const sub of subs) {
      try {
        sub.unsubscribe();
      } catch {
        // already closed
      }
    }
    void client.deactivate();
  };
}
