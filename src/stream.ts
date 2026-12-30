import { fetch } from "expo/fetch"; // React Native's own fetch only hands over a finished answer.
import { CoachReply, request, Server } from "./data";

/** Asks the coach, handing over the answer's words as they are written. Resolves with the whole reply. */
export async function streamChat(config: Server, body: object, onWords: (words: string) => void): Promise<CoachReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(config.url + "/api/v1/chat/stream", {
      method: "POST",
      headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    // An older server, or a refusal that the usual request already explains.
    if (!response.ok || !response.body) return await request<CoachReply>(config, "chat", body);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let waiting = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const events = (waiting + decoder.decode(value, { stream: true })).split("\n\n");
      waiting = events.pop()!;
      for (const event of events) {
        const { delta, reply, error } = JSON.parse(event.slice("data: ".length));
        if (error) throw new Error(error);
        if (reply) return reply;
        if (delta) onWords(delta);
      }
    }
    throw new Error("The answer was cut off. Check Past chats, or ask again.");
  } catch (err) {
    if (err instanceof TypeError || err instanceof SyntaxError || (err instanceof Error && err.name === "AbortError"))
      throw new Error("Could not reach FitnessBridge. Check your server URL and Wi-Fi.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
