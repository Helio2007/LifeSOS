import { Client, type IMessage, type StompSubscription } from "@stomp/stompjs";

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
    brokerURL: options.httpBase.replace(/^http/, "ws") + "/ws",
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
            // ignore
          }
        }),
      );
    }
  };
  client.onWebSocketClose = () => options.onStatus(true);
  client.onStompError = () => options.onStatus(true);
  client.activate();
  return () => {
    for (const sub of subs) {
      try {
        sub.unsubscribe();
      } catch {
        // closed
      }
    }
    void client.deactivate();
  };
}
