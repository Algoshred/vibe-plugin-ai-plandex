import { describe, expect, it } from "bun:test";
import type { HostServices } from "@vibecontrols/plugin-sdk";
import { createPlugin } from "../index.js";

function makeHostServices(apiKey: string): HostServices {
  return {
    logger: {
      info() {},
      warn() {},
      error() {},
      debug() {},
    },
    getConfig(key: string) {
      if (
        key === "ANTHROPIC_API_KEY" ||
        key === "GEMINI_API_KEY" ||
        key === "GOOGLE_API_KEY" ||
        key === "OPENAI_COMPAT_API_KEY"
      ) {
        return Promise.resolve(apiKey);
      }
      if (key === "OPENAI_COMPAT_BASE_URL") {
        return Promise.resolve(`https://${apiKey}.invalid/v1`);
      }
      return Promise.resolve(undefined);
    },
  } as unknown as HostServices;
}

describe("vibe-plugin-ai-plandex per-profile isolation (BOFF-17650)", () => {
  it("returns isolated provider instances, credentials, and sessions per createPlugin call", async () => {
    const pluginA = createPlugin({ name: "profile-a", dataDir: "/tmp/vc-a" });
    const pluginB = createPlugin({ name: "profile-b", dataDir: "/tmp/vc-b" });

    expect(pluginA.providers?.ai).toBeDefined();
    expect(pluginB.providers?.ai).toBeDefined();
    expect(pluginA.providers?.ai).not.toBe(pluginB.providers?.ai);
    expect(pluginA.onServerStart).not.toBe(pluginB.onServerStart);
    expect(pluginA.onServerStop).not.toBe(pluginB.onServerStop);

    const hsA = makeHostServices("synth-key-profile-a");
    const hsB = makeHostServices("synth-key-profile-b");
    await pluginA.onServerStart?.({}, hsA);
    await pluginB.onServerStart?.({}, hsB);

    const sessionA = await pluginA.providers!.ai!.createSession({
      name: "session-a",
      agentType: "plandex",
      workingDirectory: "/tmp/vc-a",
    });
    const sessionB = await pluginB.providers!.ai!.createSession({
      name: "session-b",
      agentType: "plandex",
      workingDirectory: "/tmp/vc-b",
    });

    const listA = await pluginA.providers!.ai!.listSessions();
    const listB = await pluginB.providers!.ai!.listSessions();
    expect(listA.map((s) => s.id)).toEqual([sessionA.id]);
    expect(listB.map((s) => s.id)).toEqual([sessionB.id]);

    await pluginA.onServerStop?.(hsA);

    const listAAfter = await pluginA.providers!.ai!.listSessions();
    const listBAfter = await pluginB.providers!.ai!.listSessions();
    expect(listAAfter).toHaveLength(0);
    expect(listBAfter.map((s) => s.id)).toEqual([sessionB.id]);

    await pluginB.onServerStop?.(hsB);
    expect(await pluginB.providers!.ai!.listSessions()).toHaveLength(0);
  });
});
