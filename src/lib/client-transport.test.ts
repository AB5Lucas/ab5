import { describe, expect, it } from "vitest";
import { NEW_CLIENT_TRANSPORT } from "./client-transport";

describe("transporte de um cliente novo", () => {
  it("começa sem transporte da empresa e com VT ligado", () => {
    expect(NEW_CLIENT_TRANSPORT).toEqual({
      needs_company_transport: false,
      needs_transport_voucher: true,
    });
  });
});