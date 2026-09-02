import { describe, expect, it } from "vitest";
import { chooseNewerSave, createEnvelope, decodeSave, encodeSave, parseEnvelope } from "./save-envelope";
import { createInitialState } from "./state";

describe("versioned save envelopes", () => {
  it("round trips unicode game state through a portable code", () => {
    const state = createInitialState(1000); state.activeEvent = "磁暴前兆"; state.dirt = 1234;
    const envelope = createEnvelope(state, null, 2000), decoded = decodeSave(encodeSave(envelope), 2000);
    expect(decoded?.state.activeEvent).toBe("磁暴前兆");
    expect(decoded?.state.dirt).toBe(1234);
    expect(decoded?.playerId).toBe(envelope.playerId);
  });

  it("rejects modified or malformed migration codes", () => {
    const code = encodeSave(createEnvelope(createInitialState()));
    expect(decodeSave(`${code}x`)).toBeNull();
    expect(parseEnvelope({ nope: true })).toBeNull();
  });

  it("chooses by revision and then update time", () => {
    const local = createEnvelope(createInitialState(), null, 1000), remote = { ...local, revision: local.revision + 1, updatedAt: 900 };
    expect(chooseNewerSave(local, remote)).toBe("remote");
    expect(chooseNewerSave({ ...local, updatedAt: 1200 }, { ...local, updatedAt: 1100 })).toBe("local");
  });
});
