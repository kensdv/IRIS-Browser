import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const template = fs.readFileSync(
  path.resolve(__dirname, "../../src/main/fingerprint/inject.template.js"),
  "utf8"
);

describe("fingerprint injection template", () => {
  it("gates WebGL renderer spoofing behind the debug renderer extension", () => {
    expect(template).toContain("debugRendererEnabled");
    expect(template).toContain("webgl_debug_renderer_info");
    expect(template).toContain("originalGetParameter.call(this, param)");
  });

  it("keeps native Intl/Date and navigator identity behavior", () => {
    expect(template).not.toContain("Intl.DateTimeFormat =");
    expect(template).not.toContain("Date.prototype.toString =");
    expect(template).not.toContain("defineGetter(Navigator.prototype, 'userAgent'");
    expect(template).not.toContain("defineGetter(Navigator.prototype, 'languages'");
  });

  it("masks patched native functions", () => {
    expect(template).toContain("Function.prototype, 'toString'");
    expect(template).toContain("fakeNative");
  });
});
