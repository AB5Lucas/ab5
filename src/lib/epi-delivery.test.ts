import { describe, expect, it } from "vitest";
import { canonicalJson, caExpired, catalogRowFromSheet, faceDistance, maskCpf, meanDescriptor, nextReplacement, replacementState, sessionSpread, shortName } from "./epi-delivery";

describe("epi-delivery", () => {
  it("canonicalJson ordena chaves e ignora undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: null }], c: "x" }, u: undefined })).toBe('{"a":{"c":"x","d":[2,{"y":null,"z":1}]},"b":1}');
  });
  it("distâncias faciais", () => {
    const a = new Array(128).fill(0), b = new Array(128).fill(0); b[0] = 3; b[1] = 4;
    expect(faceDistance(a, b)).toBe(5);
    expect(faceDistance(a, [1])).toBe(Infinity);
    expect(meanDescriptor([a, b])[0]).toBe(1.5);
    expect(sessionSpread([a, b, a])).toBe(5);
  });
  it("próxima troca e situação", () => {
    expect(nextReplacement("2026-12-05T10:00:00Z", 30)).toBe("2027-01-04");
    expect(nextReplacement("2026-12-05", null)).toBeNull();
    expect(replacementState("2026-12-01", "2026-12-05")).toBe("Vencida");
    expect(replacementState("2026-12-20", "2026-12-05")).toBe("Vence em 15 dias");
    expect(replacementState("2027-02-01", "2026-12-05")).toBe("Em dia");
    expect(caExpired("2026-12-04", "2026-12-05T08:00:00Z")).toBe(true);
    expect(caExpired(null, "2026-12-05")).toBe(false);
  });
  it("dados públicos mascarados", () => {
    expect(maskCpf("123.456.789-01")).toBe("***.456.789-**");
    expect(shortName("maria da silva")).toBe("maria D. S.");
  });
  it("linha da planilha de catálogo", () => {
    const r = catalogRowFromSheet({ "Código": 101, "Descrição": "Luva nitrílica", "Unidade": "par", "CA": "12345", "Validade CA": "31/12/2027", "Troca (dias)": 30 });
    expect(r).toMatchObject({ code: "101", name: "Luva nitrílica", unit: "PAR", is_epi: true, ca_number: "12345", ca_valid_until: "2027-12-31", replace_days: "30" });
    expect(catalogRowFromSheet({ Nome: "Parafuso", EPI: "não" }).is_epi).toBe(false);
    expect(catalogRowFromSheet({ Nome: "Avental", Tipo: "EPI", Unidade: "UNIDADE", CA: "16553,38316" })).toMatchObject({ kind: "epi", unit: "UN", ca_number: "16553, 38316" });
    expect(catalogRowFromSheet({ Nome: "Talabarte", Tipo: "EPI", CA: "-" })).toMatchObject({ kind: "epi", is_epi: true, ca_number: "" });
    expect(catalogRowFromSheet({ Nome: "Calça", Tipo: "UNIFORME", CA: "-" })).toMatchObject({ is_epi: false, category: "Uniforme", ca_number: "" });
  });
});

import { buildTsReq, parseTsResp } from "./tsa";
describe("tsa", () => {
  it("monta o TimeStampReq DER de 69 bytes com o hash", () => {
    const h = "ab".repeat(32);
    const req = buildTsReq(h, new Uint8Array(8));
    expect(req.length).toBe(69);
    expect([...req.slice(0, 5)]).toEqual([0x30, 0x43, 0x02, 0x01, 0x01]);
    expect(req[req.length - 1]).toBe(0xff);
  });
  it("lê status e genTime", () => {
    const h = "cd".repeat(32);
    const gt = [...new TextEncoder().encode("20261205120249Z")];
    const body = [0x30, 0x03, 0x02, 0x01, 0x00, 0x18, gt.length, ...gt, 0x04, 0x20, ...Array(32).fill(0xcd)];
    const r = parseTsResp(Uint8Array.from([0x30, body.length, ...body]), h);
    expect(r).toEqual({ status: 0, genTime: "2026-12-05T12:02:49Z", hashMatches: true });
  });
});
