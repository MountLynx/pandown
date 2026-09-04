import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ExportDialog } from "./ExportDialog.tsx";

// Editor mounts ExportDialog unconditionally, so every Editor test runs its
// profiles-fetch effect. Outside Tauri (jsdom) `invoke` rejects; the dialog
// must handle that instead of leaking an unhandled rejection into vitest.
describe("ExportDialog without Tauri IPC", () => {
  afterEach(cleanup);

  it("mounts without an unhandled rejection when the profiles fetch fails", async () => {
    // The rejection surfaces at the Node process level, not as a jsdom
    // window event — listen where vitest itself reports it.
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", onRejection);
    try {
      render(<ExportDialog markdown="" open={false} onClose={() => {}} />);
      // Let the rejected promise travel through the effect's .then chain.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rejections).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });
});
